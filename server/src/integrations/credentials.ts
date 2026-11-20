/**
 * What a saved connection gives a tool beyond its fields, where Sim's executor resolves a saved credential
 * (apps/sim/lib/oauth/credential-service.ts and the tools' credential params, commit 50dd74c0):
 * - Oracle Database: Sim's tools carry only a reference to the saved connection, which the operation reads on the
 *   server (kit/oracledb-credential.ts); the reference is the person's own id.
 * - Snowflake: the account host and programmatic access token are the connection's fields; the credential reference
 *   only has to be present, and the token type is a programmatic access token (Sim's default).
 * - Google BigQuery: an access token minted from the service-account key the person saved (Sim's JWT grant, as
 *   written in getServiceAccountToken), and the key's project when the agent names none.
 * And the check of an AWS sign-in before it is saved: AWS's own "who am I" (STS GetCallerIdentity), which any valid key
 * may call, whatever it is allowed to do.
 */
import { createSign } from 'node:crypto'
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts'
import type { ConnectionValues } from './store.ts'

/** The params each integration's credential fills: never asked of the agent. */
export const CREDENTIAL_PARAMS: Record<string, string[]> = {
  oracledb: ['oauthCredential', 'accessToken'],
  snowflake: ['oauthCredential', 'authStyle'],
  google_bigquery: ['accessToken'],
}

/** The params a saved connection adds for one call. */
export async function credentialParams(integration: string, values: ConnectionValues | undefined, o: { userId: string; params: Record<string, unknown>; signal?: AbortSignal }): Promise<Record<string, unknown>> {
  if (integration === 'oracledb') return { oauthCredential: 'saved', accessToken: o.userId }
  if (integration === 'snowflake') return { oauthCredential: 'saved' }
  if (integration === 'google_bigquery') {
    const key = parseServiceAccountKey(values?.serviceAccountKey)
    const accessToken = await googleServiceAccountToken(key, ['https://www.googleapis.com/auth/bigquery'], o.signal)
    return { accessToken, ...(o.params.projectId ? {} : { projectId: key.project_id }) }
  }
  return {}
}

type ServiceAccountKey = { client_email: string; private_key: string; token_uri?: string; project_id?: string }

/** A saved Google service-account key, as Google gives it (the JSON file of Keys › Add key). */
export function parseServiceAccountKey(raw: unknown): ServiceAccountKey {
  let key: Partial<ServiceAccountKey> & { type?: string }
  try {
    key = JSON.parse(String(raw ?? ''))
  } catch {
    throw new Error('The service account key is not JSON: paste the whole key file Google gives (Keys › Add key › JSON).')
  }
  if (key.type !== 'service_account' || !key.client_email || !key.private_key) throw new Error('This is not a service account key file: it needs "type": "service_account", client_email and private_key.')
  return key as ServiceAccountKey
}

const tokens = new Map<string, { token: string; expires: number }>()

/** An access token for a service account (Sim's getServiceAccountToken JWT grant), kept until a minute before it ends. */
async function googleServiceAccountToken(key: ServiceAccountKey, scopes: string[], signal?: AbortSignal): Promise<string> {
  const cacheKey = `${key.client_email}\n${scopes.join(' ')}\n${key.private_key.length}`
  const cached = tokens.get(cacheKey)
  if (cached && cached.expires > Date.now() + 60_000) return cached.token
  const now = Math.floor(Date.now() / 1000)
  const ALLOWED_TOKEN_URIS = new Set(['https://oauth2.googleapis.com/token'])
  const tokenUri = key.token_uri && ALLOWED_TOKEN_URIS.has(key.token_uri) ? key.token_uri : 'https://oauth2.googleapis.com/token'
  const header = { alg: 'RS256', typ: 'JWT' }
  const payload = { iss: key.client_email, scope: scopes.join(' '), aud: tokenUri, iat: now, exp: now + 3600 }
  const toBase64Url = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const signingInput = `${toBase64Url(header)}.${toBase64Url(payload)}`
  const signer = createSign('RSA-SHA256')
  signer.update(signingInput)
  let signature: string
  try {
    signature = signer.sign(key.private_key, 'base64url')
  } catch {
    throw new Error("The service account key's private_key could not sign: paste the key file as Google gave it.")
  }
  const response = await fetch(tokenUri, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${signingInput}.${signature}` }),
    signal,
  })
  const body = await response.text()
  if (!response.ok) {
    let description = `Token exchange failed: ${response.status}`
    try {
      const parsed = JSON.parse(body) as { error_description?: string }
      if (parsed.error_description) description = /SignatureException|Invalid signature/.test(parsed.error_description) ? 'Invalid account credentials.' : parsed.error_description
    } catch {}
    throw new Error(`Google did not accept the service account key: ${description}`)
  }
  const { access_token, expires_in } = JSON.parse(body) as { access_token: string; expires_in?: number }
  tokens.set(cacheKey, { token: access_token, expires: Date.now() + (expires_in ?? 3600) * 1000 })
  return access_token
}

/** An AWS sign-in checked: AWS answers who the key belongs to, or why it refuses it. */
export async function checkAwsIdentity(values: ConnectionValues, signal?: AbortSignal): Promise<void> {
  const client = new STSClient({ region: String(values.region || 'us-east-1'), credentials: { accessKeyId: String(values.accessKeyId ?? ''), secretAccessKey: String(values.secretAccessKey ?? '') } })
  try {
    await client.send(new GetCallerIdentityCommand({}), { abortSignal: signal })
  } catch (err) {
    throw new Error(`AWS did not accept this key: ${(err as Error).message}`)
  } finally {
    client.destroy()
  }
}
