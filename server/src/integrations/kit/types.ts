/**
 * The shape of a tool, as Sim writes one (apps/sim/tools/types.ts, commit 50dd74c0, Apache-2.0): its params (each with
 * who fills it: `user-only` from the person's saved connection, `user-or-llm` or `llm-only` from the agent), and either
 * an HTTP `request` or an in-process `operation`, then `transformResponse` into its output. Only the fields the copied
 * tools (integrations/tools/) use and the runner (integrations/run.ts) reads are kept.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD'

export type OutputType = 'string' | 'number' | 'boolean' | 'json' | 'file' | 'file[]' | 'array' | 'object'

export interface OutputProperty {
  type: OutputType
  description?: string
  optional?: boolean
  nullable?: boolean
  properties?: Record<string, OutputProperty>
  items?: { type: OutputType; description?: string; nullable?: boolean; properties?: Record<string, OutputProperty> }
}

export interface ToolOutputProperty extends OutputProperty {
  fileConfig?: { mimeType?: string; extension?: string }
}

/** Who fills a param: the person (their saved connection), the person or the agent, the agent only, or nobody. */
export type ParameterVisibility = 'user-or-llm' | 'user-only' | 'llm-only' | 'hidden'

export interface ToolResponseContext {
  signal?: AbortSignal
}

export interface ToolResponse {
  success: boolean
  output: Record<string, any>
  error?: string
  retryable?: boolean
  statusCode?: number
}

/** Sim's saved-credential link on a tool; Artifacts fills those params from the person's connection instead. */
export interface OAuthConfig {
  required: boolean
  provider: string
  credentialKind?: 'oauth' | 'service-account'
  credentialSuppliedParams?: readonly string[]
  credentialParams?: Readonly<Record<string, string>>
  /** Token-response fields that replace a caller's param of the same name (Sim's; Artifacts' runner sets them). */
  authoritativeParams?: readonly string[]
  enabled?: boolean
}

/** A table param's row, as Sim's block tables send it (apps/sim/tools/types.ts). */
export interface TableRow {
  id: string
  cells: {
    Key: string
    Value: any
  }
}

/** File data that tools can return for file-typed outputs (apps/sim/tools/types.ts). */
export interface ToolFileData {
  name: string
  mimeType: string
  data?: Buffer | string // Buffer or base64 string
  url?: string // URL to download file from
  size?: number
}

/** JSON Schema subset for array item definitions in tool parameters. */
export interface ToolParameterItemSchema {
  readonly type?: string
  readonly description?: string
  readonly const?: string | number | boolean
  readonly minimum?: number
  readonly maximum?: number
  readonly minItems?: number
  readonly maxItems?: number
  readonly minLength?: number
  readonly maxLength?: number
  readonly format?: string
  readonly pattern?: string
  readonly additionalProperties?: boolean
  readonly required?: readonly string[]
  readonly properties?: Readonly<Record<string, ToolParameterItemSchema>>
  readonly items?: ToolParameterItemSchema
  readonly anyOf?: readonly ToolParameterItemSchema[]
}

export type ToolParam = {
  type: string
  required?: boolean
  visibility?: ParameterVisibility
  default?: any
  description?: string
  items?: ToolParameterItemSchema
  minItems?: number
  maxItems?: number
}

export interface ToolConfig<P = any, R = any> {
  id: string
  name: string
  description: string
  version: string
  params: Record<string, ToolParam>
  outputs?: Record<string, ToolOutputProperty>
  oauth?: OAuthConfig
  errorExtractor?: string
  request: {
    url: string | ((params: P) => string)
    method: HttpMethod | ((params: P) => HttpMethod)
    headers: (params: P) => Record<string, string>
    body?: (params: P) => Record<string, any> | string | FormData | undefined
    responseType?: 'binary'
    allowSameOrigin?: true
    /** Sim's redirect rule: whether credential-bearing headers follow a redirect to another origin. */
    redirectPolicy?: (params: P) => { mode?: string; sendCredentialsOnCrossOriginRedirect?: boolean; sensitiveHeaders?: readonly string[] }
    stripAuthOnRedirect?: boolean
    retry?: { enabled?: boolean; maxRetries?: number; initialDelayMs?: number; maxDelayMs?: number; retryIdempotentOnly?: boolean }
    /** Which request fields may reach the model (Sim's model-input provenance; Artifacts does not read it). */
    modelInput?: ModelInputConfig<P>
  }
  operation?: never
  postProcess?: (
    result: R extends ToolResponse ? R : ToolResponse,
    params: P,
    executeTool: (toolId: string, params: Record<string, any>) => Promise<ToolResponse>,
    context?: { signal?: AbortSignal },
  ) => Promise<R extends ToolResponse ? R : ToolResponse>
  transformResponse?: (response: Response, params?: P, context?: ToolResponseContext) => Promise<R>
  hosting?: unknown
  timeoutParamIsDeadline?: true
}

/** Sim's model-input projection of a tool's params (methods, so a tool's config may be spread into a wider one's). */
export type ModelInputConfig<P> =
  | {
      mode: 'project'
      select(params: P): Record<string, unknown>
      applyProjected?(selectedParams: Partial<P>, projectedSelection: Record<string, unknown>): Record<string, unknown>
      privateInputPaths?(params: P): readonly unknown[]
    }
  | { mode: 'private-provenance'; inputPaths(params: P): readonly unknown[] }

export interface InternalToolOperationConfig<P> {
  /** The typed input the server-side operation takes. */
  input: (params: P) => unknown
  modelInput?: ModelInputConfig<P>
  secretProvenance?: unknown
}

/** Tool metadata shared by network-backed and in-process tools. */
export type ToolDefinition<P = any, R = any> = Omit<ToolConfig<P, R>, 'request' | 'operation'>

/** An in-process tool: an operation (integrations/operations/) instead of an HTTP request. */
export type InternalToolConfig<P = any, R = any> = ToolDefinition<P, R> & {
  operation: InternalToolOperationConfig<P>
  request?: never
}

export type ExecutableToolConfig<P = any, R = any> = ToolConfig<P, R> | InternalToolConfig<P, R>

export function isInternalToolConfig(tool: ExecutableToolConfig): tool is InternalToolConfig {
  return tool.operation !== undefined
}
