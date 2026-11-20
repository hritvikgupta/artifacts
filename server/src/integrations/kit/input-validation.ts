/**
 * Checks on what a person's connection names (Sim's apps/sim/lib/core/security/input-validation.server.ts, commit
 * 50dd74c0, Apache-2.0): a database host must resolve to a public address, never to this server or its network (a
 * connection naming 127.0.0.1 or 169.254.169.254 would reach Artifacts' own services or the cloud's metadata), and the
 * client then connects to the address checked (pinned), so the name cannot be resolved again to another one.
 *
 * maskSqlStringLiterals, validateSqlWhereClause, createPinnedLookup and the checks at the end (an AWS region, an S3 bucket,
 * a Supabase project, a Databricks host, a table name; from apps/sim/lib/core/security/input-validation.ts) are Sim's, as
 * written. validateDatabaseHost, validateUrlWithDNS, validateExternalUrl and secureFetchWithPinnedIP are Artifacts' own,
 * with Sim's signatures: Sim's egress profiles are replaced by one rule
 * (no private, loopback, link-local, shared or reserved address), and ARTIFACTS_ALLOW_PRIVATE_HOSTS=1 lifts it for a
 * developer's machine (a database in local Docker).
 */
import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { createLogger } from './logger.ts'

const logger = createLogger('InputValidation')

export type ValidationResult = { isValid: boolean; error?: string; sanitized?: string }
export type AsyncValidationResult = { isValid: true; resolvedIP: string; originalHostname: string; error?: undefined } | { isValid: false; error: string; resolvedIP?: undefined; originalHostname?: undefined }

/** Addresses no connection may reach: this machine, private networks, link-local (cloud metadata), shared, reserved. */
const BLOCKED = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const)
  BLOCKED.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2001:db8::', 32]] as const) BLOCKED.addSubnet(net, bits, 'ipv6')

const allowPrivate = () => process.env.ARTIFACTS_ALLOW_PRIVATE_HOSTS === '1'

/** Whether an address is one no connection may reach (an IPv4 address written as IPv6, ::ffff:a.b.c.d, as its IPv4). */
function blockedAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1]
  if (mapped) return BLOCKED.check(mapped, 'ipv4')
  const family = isIP(address)
  return family === 4 ? BLOCKED.check(address, 'ipv4') : family === 6 ? BLOCKED.check(address, 'ipv6') : true
}

const unwrapIpv6Brackets = (host: string) => (host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host)

/**
 * A database host checked: it resolves, and every address it resolves to is public. The answer carries the address
 * the client connects to (IPv4 first).
 */
export async function validateDatabaseHost(host: string | null | undefined, paramName = 'host', _options: { logDetails?: boolean } = {}): Promise<AsyncValidationResult> {
  if (!host) return { isValid: false, error: `${paramName} is required` }
  const clean = unwrapIpv6Brackets(host.trim().toLowerCase())
  if (!clean || /[\s/?#@]/.test(clean)) return { isValid: false, error: `${paramName} is not a valid host` }
  if (isIP(clean)) {
    if (blockedAddress(clean) && !allowPrivate()) return { isValid: false, error: `${paramName} is a private or reserved address, which a connection may not reach` }
    return { isValid: true, resolvedIP: clean, originalHostname: host }
  }
  let addresses: string[]
  try {
    addresses = (await dns.lookup(clean, { all: true, verbatim: false })).map((a) => a.address)
  } catch {
    return { isValid: false, error: `${paramName} hostname could not be resolved` }
  }
  if (!addresses.length) return { isValid: false, error: `${paramName} hostname could not be resolved` }
  if (addresses.some(blockedAddress) && !allowPrivate()) return { isValid: false, error: `${paramName} resolves to a private or reserved address, which a connection may not reach` }
  return { isValid: true, resolvedIP: addresses.find((a) => isIP(a) === 4) ?? addresses[0], originalHostname: host }
}

/**
 * Patterns run against the WHERE clause with string/identifier literals masked out (so an attacker cannot smuggle
 * `OR 1` or `; DROP` inside a quoted value). The connector-literal rules are `OR`-only: only an `OR <truthy>` term
 * broadens a mutation to every row.
 */
const SQL_WHERE_MASKED_PATTERNS: readonly RegExp[] = [
  /;\s*\w/, // stacked statement
  /\bunion\s+(?:all\s+)?select\b/i,
  /\binto\s+(?:out|dump)file\b/i,
  /--/,
  /\/\*/,
  /\*\//,
  /\b(?:sleep|pg_sleep|benchmark)\s*\(/i,
  /\b(\w+)\s*=\s*\1\b/i, // same (unquoted) operand both sides: x=x, 1=1
  /\b\d+(?:\.\d+)?\s*(?:=|==|<>|!=|<=|>=|<|>)\s*\d+(?:\.\d+)?\b/, // constant vs constant: 1=1, 1<2, 2>1
  /\bor\s+(?:true|false)\b/i, // OR TRUE / OR FALSE
  /\bor\s+\d+(?:\.\d+)?\b(?!\s*[=<>!+\-*/%])/i, // standalone truthy literal after OR: OR 1, OR 42
  /^\s*(?:\d+(?:\.\d+)?|true|false)\s*$/i, // bare constant: "1" / "true" / "false"
]

/** Patterns run against the raw WHERE clause (need the literal contents intact). */
const SQL_WHERE_RAW_PATTERNS: readonly RegExp[] = [
  /(['"])([^'"]*)\1\s*(?:=|==|<>|!=)\s*\1\2\1/, // 'a'='a' / "x"="x"
]

/**
 * Replaces the contents of string literals ('...'), double-quoted and backtick-quoted identifiers with spaces
 * (preserving length) so structural scans do not treat data inside quotes as SQL. Comments are left intact.
 */
export function maskSqlStringLiterals(sql: string): string {
  let out = ''
  let i = 0
  while (i < sql.length) {
    const ch = sql[i]
    if (ch === "'" || ch === '"' || ch === '`') {
      out += ' '
      i++
      while (i < sql.length && sql[i] !== ch) {
        if (ch !== '`' && sql[i] === '\\') {
          out += '  '
          i += 2
          continue
        }
        out += ' '
        i++
      }
      if (i < sql.length) {
        out += ' '
        i++
      }
      continue
    }
    out += ch
    i++
  }
  return out
}

/**
 * Validates a free-form SQL `WHERE` condition for injection and always-true tautology patterns. Defense in depth, not
 * a security boundary: the caller supplies their own database credentials and could run equivalent SQL directly.
 */
export function validateSqlWhereClause(where: string | null | undefined, paramName = 'WHERE clause'): ValidationResult {
  if (typeof where !== 'string' || where.trim().length === 0) return { isValid: false, error: `${paramName} is required` }
  const masked = maskSqlStringLiterals(where)
  const matched = SQL_WHERE_MASKED_PATTERNS.some((pattern) => pattern.test(masked)) || SQL_WHERE_RAW_PATTERNS.some((pattern) => pattern.test(where))
  if (matched) return { isValid: false, error: `${paramName} contains a disallowed or always-true expression` }
  return { isValid: true }
}

/** A DNS lookup that answers with the address checked, whatever the name (a client connects there and nowhere else). */
export function createPinnedLookup(resolvedIP: string): LookupFunction {
  const isIPv6 = resolvedIP.includes(':')
  const family = isIPv6 ? 6 : 4
  return (_hostname, options, callback) => {
    if (options.all) callback(null, [{ address: resolvedIP, family }])
    else callback(null, resolvedIP, family)
  }
}

export const DEFAULT_MAX_RESPONSE_BYTES = 100 * 1024 * 1024
export const MAX_JSON_API_RESPONSE_BYTES = 10 * 1024 * 1024

export interface SecureFetchOptions {
  /** Sim's redirect cap: no redirect is followed here, whatever it is. */
  maxRedirects?: number
  method?: string
  headers?: Record<string, string>
  body?: string | Buffer | Uint8Array
  timeout?: number
  maxResponseBytes?: number
  signal?: AbortSignal
  /** Sim's redirect and egress settings: no redirect is followed here, and the address was checked by the caller. */
  redirectPolicy?: unknown
  profile?: string
}

/** An answer's headers, as Sim's SecureFetchHeaders reads them. */
export class SecureFetchHeaders {
  private headers: Map<string, string>
  constructor(headers: Record<string, string>) {
    this.headers = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
  }
  get(name: string): string | null {
    return this.headers.get(name.toLowerCase()) ?? null
  }
  toRecord(): Record<string, string> {
    return Object.fromEntries(this.headers)
  }
  [Symbol.iterator]() {
    return this.headers.entries()
  }
}

export interface SecureFetchResponse {
  ok: boolean
  status: number
  statusText: string
  headers: SecureFetchHeaders
  /** The whole answer read (Sim gives a stream; bytes are a valid Response body too). */
  body: Uint8Array<ArrayBuffer>
  text: () => Promise<string>
  json: () => Promise<unknown>
  arrayBuffer: () => Promise<ArrayBuffer>
}

/** One HTTP request to `url` connected to `resolvedIP` (checked by the caller); its answer read whole, at most maxResponseBytes. No redirect is followed. */
export function secureFetchWithPinnedIP(url: string, resolvedIP: string, options: SecureFetchOptions = {}): Promise<SecureFetchResponse> {
  const target = new URL(url)
  const lib = target.protocol === 'https:' ? https : http
  const limit = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES
  return new Promise((resolve, reject) => {
    const req = lib.request(
      target,
      { method: options.method ?? 'GET', headers: options.headers, lookup: createPinnedLookup(resolvedIP), timeout: options.timeout, signal: options.signal, ...(target.protocol === 'https:' ? { servername: target.hostname } : {}) },
      (res) => {
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > limit) {
            req.destroy(new Error(`The response is over ${limit} bytes`))
            return
          }
          chunks.push(chunk)
        })
        res.on('error', reject)
        res.on('end', () => {
          const body = Buffer.concat(chunks)
          const status = res.statusCode ?? 0
          resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage ?? '',
            headers: new SecureFetchHeaders(Object.fromEntries(Object.entries(res.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(', ') : v]])))),
            body: new Uint8Array(body),
            text: async () => body.toString('utf8'),
            json: async () => JSON.parse(body.toString('utf8')) as unknown,
            arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
          })
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error(`The request had no answer within ${options.timeout} ms`)))
    req.on('error', reject)
    if (options.body !== undefined) req.write(options.body)
    req.end()
  })
}

/**
 * A URL a tool fetches or sends to, checked as validateDatabaseHost checks a host: http or https, no credentials in it,
 * and a host that resolves to public addresses only. The answer carries the address to connect to (pinned).
 */
export async function validateUrlWithDNS(url: string | null | undefined, paramName = 'url', _profile?: string, _options: unknown = {}): Promise<AsyncValidationResult> {
  if (!url) return { isValid: false, error: `${paramName} is required` }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { isValid: false, error: `${paramName} is not a valid URL` }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { isValid: false, error: `${paramName} must use http:// or https://` }
  if (parsed.username || parsed.password) return { isValid: false, error: `${paramName} must not carry credentials` }
  return validateDatabaseHost(parsed.hostname, paramName)
}

/**
 * A URL checked without resolving it (Sim's validateExternalUrl, as vendor-hosted URLs use it): http or https, no
 * credentials, and not an address on this machine or its network written as a number or as localhost.
 */
export function validateExternalUrl(url: string | null | undefined, paramName = 'url', _profile?: string): ValidationResult {
  if (!url) return { isValid: false, error: `${paramName} is required` }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { isValid: false, error: `${paramName} must be a valid URL` }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { isValid: false, error: `${paramName} must use http:// or https://` }
  if (parsed.username || parsed.password) return { isValid: false, error: `${paramName} must not carry credentials` }
  const host = unwrapIpv6Brackets(parsed.hostname.toLowerCase())
  if ((host === 'localhost' || host.endsWith('.localhost') || (isIP(host) && blockedAddress(host))) && !allowPrivate())
    return { isValid: false, error: `${paramName} points at a private or reserved address` }
  return { isValid: true, sanitized: url }
}

// --- Sim's checks, as written (apps/sim/lib/core/security/input-validation.ts, commit 50dd74c0, Apache-2.0) ---

/**
 * Validates an AWS region identifier
 *
 * Supported region formats:
 * - Standard: us-east-1, eu-west-2, ap-southeast-1, sa-east-1, af-south-1
 * - GovCloud: us-gov-east-1, us-gov-west-1
 * - China: cn-north-1, cn-northwest-1
 * - Israel: il-central-1
 * - ISO partitions: us-iso-east-1, us-iso-west-1, us-isob-east-1
 * - Mexico: mx-central-1
 * - EU Sovereign Cloud: eu-isoe-west-1
 * - European Sovereign Cloud: eusc-de-east-1
 *
 * @param value - The AWS region to validate
 * @param paramName - Name of the parameter for error messages
 * @returns ValidationResult
 *
 * @example
 * ```typescript
 * const result = validateAwsRegion(region, 'region')
 * if (!result.isValid) {
 *   return NextResponse.json({ error: result.error }, { status: 400 })
 * }
 * ```
 */
export function validateAwsRegion(
  value: string | null | undefined,
  paramName = 'region'
): ValidationResult {
  if (value === null || value === undefined || value === '') {
    return {
      isValid: false,
      error: `${paramName} is required`,
    }
  }

  /**
   * Partition prefixes are matched longest-first: `us-isob` and `us-isof` must precede
   * `us-iso`, or the shorter alternative wins and the trailing partition letter fails to
   * match the following `-`.
   */
  const awsRegionPattern =
    /^(eu-isoe|eusc-[a-z]{2}|us-isob|us-isof|us-iso|us-gov|af|ap|ca|cn|eu|il|me|mx|sa|us)-(central|north|northeast|northwest|south|southeast|southwest|east|west)-\d{1,2}$/

  if (!awsRegionPattern.test(value)) {
    logger.warn('Invalid AWS region format', {
      paramName,
      value: value.substring(0, 50),
    })
    return {
      isValid: false,
      error: `${paramName} must be a valid AWS region (e.g., us-east-1, eu-west-2, us-gov-west-1)`,
    }
  }

  return { isValid: true, sanitized: value }
}


/**
 * Validates an S3 bucket name according to AWS naming rules
 *
 * S3 bucket names must:
 * - Be 3-63 characters long
 * - Start and end with a letter or number
 * - Contain only lowercase letters, numbers, and hyphens
 * - Not contain consecutive periods
 * - Not be formatted as an IP address
 *
 * @param value - The S3 bucket name to validate
 * @param paramName - Name of the parameter for error messages
 * @returns ValidationResult
 *
 * @example
 * ```typescript
 * const result = validateS3BucketName(bucket, 'bucket')
 * if (!result.isValid) {
 *   return NextResponse.json({ error: result.error }, { status: 400 })
 * }
 * ```
 */
export function validateS3BucketName(
  value: string | null | undefined,
  paramName = 'bucket'
): ValidationResult {
  if (value === null || value === undefined || value === '') {
    return {
      isValid: false,
      error: `${paramName} is required`,
    }
  }

  if (value.length < 3 || value.length > 63) {
    logger.warn('S3 bucket name length invalid', {
      paramName,
      length: value.length,
    })
    return {
      isValid: false,
      error: `${paramName} must be between 3 and 63 characters`,
    }
  }

  const bucketNamePattern = /^[a-z0-9][a-z0-9.-]*[a-z0-9]$|^[a-z0-9]$/

  if (!bucketNamePattern.test(value)) {
    logger.warn('Invalid S3 bucket name format', {
      paramName,
      value: value.substring(0, 63),
    })
    return {
      isValid: false,
      error: `${paramName} must start and end with a letter or number, and contain only lowercase letters, numbers, hyphens, and periods`,
    }
  }

  if (value.includes('..')) {
    logger.warn('S3 bucket name contains consecutive periods', { paramName })
    return {
      isValid: false,
      error: `${paramName} cannot contain consecutive periods`,
    }
  }

  const ipPattern = /^(\d{1,3}\.){3}\d{1,3}$/
  if (ipPattern.test(value)) {
    logger.warn('S3 bucket name formatted as IP address', { paramName })
    return {
      isValid: false,
      error: `${paramName} cannot be formatted as an IP address`,
    }
  }

  return { isValid: true, sanitized: value }
}


/**
 * Validates a Supabase project ID.
 *
 * Supabase project IDs are 20-character lowercase alphanumeric strings
 * (e.g. "jdrkgepadsdopsntdlom"). This validator ensures the value cannot
 * contain URL-fragment (`#`), path-separator, or other characters that
 * would let an attacker break out of the `*.supabase.co` domain when the
 * ID is interpolated into a URL template.
 *
 * @param value - The project ID to validate
 * @param paramName - Name of the parameter for error messages
 * @returns ValidationResult
 */
export function validateSupabaseProjectId(
  value: string | null | undefined,
  paramName = 'projectId'
): ValidationResult {
  if (value === null || value === undefined || value === '') {
    return {
      isValid: false,
      error: `${paramName} is required`,
    }
  }

  if (!/^[a-z0-9]+$/.test(value)) {
    logger.warn('Invalid Supabase project ID format', {
      paramName,
      value: value.substring(0, 50),
    })
    return {
      isValid: false,
      error: `${paramName} must contain only lowercase alphanumeric characters`,
    }
  }

  if (value.length < 10 || value.length > 40) {
    logger.warn('Supabase project ID length invalid', {
      paramName,
      length: value.length,
    })
    return {
      isValid: false,
      error: `${paramName} must be between 10 and 40 characters`,
    }
  }

  return { isValid: true, sanitized: value }
}


/**
 * Validates a vendor-hosted URL: an ordinary egress check, then a hostname
 * allowlist that pins it to the vendor's own domains.
 *
 * The allowlist is what makes these connectors safe to point at a
 * customer-supplied tenant: egress validation alone would accept any public
 * host, so a tenant field would otherwise be an open redirect for credentials
 * scoped to that vendor.
 *
 * @param url - The URL or bare host to validate
 * @param options.suffixes - Permitted host suffixes, each written with a leading dot
 * @param options.vendor - Vendor name, used in the error message
 * @param options.paramName - Name of the parameter for error messages
 * @param options.assumeHttps - Accept a bare host by prepending `https://`
 * @param options.sanitize - What to return as `sanitized`: the input, or the parsed origin
 * @param options.allowBareSuffix - Also accept the suffix itself as a hostname
 */
function validateVendorHostedUrl(
  url: string | null | undefined,
  options: {
    suffixes: readonly string[]
    vendor: string
    paramName: string
    assumeHttps?: boolean
    sanitize?: 'input' | 'origin'
    allowBareSuffix?: boolean
  }
): ValidationResult {
  const {
    suffixes,
    vendor,
    paramName,
    assumeHttps = false,
    sanitize = 'input',
    allowBareSuffix = true,
  } = options

  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw) {
    return { isValid: false, error: `${paramName} is required` }
  }

  const candidate = assumeHttps && !/^https?:\/\//i.test(raw) ? `https://${raw}` : raw

  // These vendors are public SaaS reached over TLS. Enforced here rather than
  // left to the egress policy, which would permit plain HTTP to a host an
  // operator happened to put in their allowlist. Checked on the parsed URL:
  // the parser also reads `http:\\host`, `http:host`, and a scheme split by a
  // tab or newline as `http://host`.
  let scheme: string | undefined
  try {
    scheme = new URL(candidate).protocol
  } catch {}
  if (scheme === 'http:') {
    return { isValid: false, error: `${paramName} must use https://` }
  }

  const urlResult = validateExternalUrl(candidate, paramName, 'configuredEndpoint')
  if (!urlResult.isValid) return urlResult

  const parsed = new URL(candidate)
  // A trailing FQDN dot names the same host, but TLS hostname verification rejects it.
  const fullyQualified = parsed.hostname.endsWith('.')
  if (fullyQualified) parsed.hostname = parsed.hostname.slice(0, -1)
  const hostname = parsed.hostname.toLowerCase()
  const allowed = suffixes.some(
    (suffix) => (allowBareSuffix && hostname === suffix.slice(1)) || hostname.endsWith(suffix)
  )

  if (!allowed) {
    logger.warn(`${vendor} host not on allowlist`, {
      paramName,
      hostname: hostname.substring(0, 100),
    })
    return {
      isValid: false,
      error: `${paramName} must be a ${vendor}-hosted domain (e.g., ${suffixes
        .map((suffix) => `*${suffix}`)
        .join(', ')})`,
    }
  }

  if (sanitize === 'origin') return { isValid: true, sanitized: parsed.origin }
  return { isValid: true, sanitized: fullyQualified ? parsed.href : candidate }
}


/**
 * Every production Databricks control-plane DNS zone. All but `.cloud.databricks.mil` mirror
 * `ALL_ENVS` in the Databricks SDK (`databricks/sdk/environments.py`); the DoD zone comes from the
 * Databricks AWS GovCloud docs. The SDK's `.dev.*`/`.staging.*` zones are internal and
 * deliberately omitted; the ones that are subdomains of a zone listed here (e.g.
 * `.staging.cloud.databricks.com`) match by suffix anyway. `.databricks.com` admits workspace
 * custom URLs (`acme.databricks.com`) and subsumes the AWS and GCP zones, which stay listed so
 * the rejection message names them.
 */
const DATABRICKS_ALLOWED_HOST_SUFFIXES = [
  '.cloud.databricks.com',
  '.cloud.databricks.us',
  '.cloud.databricks.mil',
  '.gcp.databricks.com',
  '.databricks.com',
  '.azuredatabricks.net',
  '.databricks.azure.us',
  '.databricks.azure.cn',
] as const


/**
 * Validates a Databricks workspace host to prevent SSRF attacks.
 *
 * Databricks is host-scoped: every workspace has its own per-workspace URL, and
 * every REST call is made against it. Example valid hosts:
 * - dbc-1234abcd-5678.cloud.databricks.com (AWS)
 * - dbc-1234abcd-5678.cloud.databricks.us (AWS GovCloud)
 * - dbc-1234abcd-5678.cloud.databricks.mil (AWS GovCloud DoD)
 * - acme.databricks.com (workspace custom URL)
 * - adb-1234567890123456.7.azuredatabricks.net (Azure)
 * - adb-1234567890123456.7.databricks.azure.us (Azure US Government)
 * - adb-1234567890123456.7.databricks.azure.cn (Azure China)
 * - 1234567890123456.7.gcp.databricks.com (GCP)
 *
 * The value is user-supplied and fetched server-side, so it is normalized to an
 * https origin and then checked against a Databricks-owned domain allowlist.
 * Users routinely paste a full console URL (a `#notebook/123` deep link, a
 * trailing slash, a `?o=<workspace-id>` query); every API path is built by
 * appending `/api/2.0/...`, so any surviving path, query or fragment would
 * produce a 404. `URL.origin` also lower-cases the host and drops the default
 * port.
 *
 * Note: legacy regional URLs (`https://oregon.cloud.databricks.com`) match the
 * allowlist but are not recommended by Databricks — point the connector at the
 * per-workspace URL instead.
 *
 * @param host - The workspace host or URL to validate, with or without a scheme
 * @param paramName - Name of the parameter for error messages
 * @returns ValidationResult whose `sanitized` value is the https origin
 *
 * @example
 * ```typescript
 * const result = validateDatabricksWorkspaceHost(workspaceHost)
 * if (!result.isValid) {
 *   throw new Error(result.error)
 * }
 * ```
 */
export function validateDatabricksWorkspaceHost(
  host: string | null | undefined,
  paramName = 'workspaceHost'
): ValidationResult {
  return validateVendorHostedUrl(host, {
    suffixes: DATABRICKS_ALLOWED_HOST_SUFFIXES,
    vendor: 'Databricks',
    paramName,
    assumeHttps: true,
    sanitize: 'origin',
    allowBareSuffix: false,
  })
}


/**
 * Validates a database identifier (table or column name) to prevent SQL injection.
 *
 * Accepts only identifiers that start with a letter or underscore and contain
 * only letters, digits, and underscores — the safe subset of SQL identifiers.
 *
 * @param value - The identifier to validate
 * @param paramName - Name of the parameter for error messages (e.g. 'table', 'column')
 * @returns ValidationResult with isValid flag and optional error message
 */
export function validateDatabaseIdentifier(
  value: unknown,
  paramName = 'identifier'
): ValidationResult {
  if (typeof value !== 'string' || value.length === 0) {
    return { isValid: false, error: `${paramName} is required` }
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    logger.warn('Invalid database identifier', { paramName, value: value.substring(0, 100) })
    return {
      isValid: false,
      error: `Invalid ${paramName}: must start with a letter or underscore and contain only letters, digits, and underscores`,
    }
  }
  return { isValid: true, sanitized: value }
}

