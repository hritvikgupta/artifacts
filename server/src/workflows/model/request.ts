/**
 * The Router's and the Evaluator's model request: one call, no tools, with their response format. For a model
 * OpenRouter lists with structured_outputs it is sent as a JSON Schema; for any other model as a JSON object with
 * Sim's schema instructions (generateSchemaInstructions, word for word). The block's model is tried first, then
 * each fallback model (fallbacks.ts); each call is retried when the provider fails (retry.ts).
 */
import { generateText, type JSONSchema7, type ModelMessage } from 'ai'
import { walkModels } from './fallbacks.ts'
import { addUsage, instructionsApart, modelResult, noTokens } from './result.ts'
import { workflowModel } from './retry.ts'
import type { ModelRequest, ModelResult, ResponseFormat, Stage, ToolCallRecord } from './types.ts'

/** Sim's generateSchemaInstructions (providers/utils.ts), word for word. */
export function generateSchemaInstructions(schema: unknown, schemaName?: string): string {
  const name = schemaName || 'response'
  return `IMPORTANT: You must respond with a valid JSON object that conforms to the following schema.
Do not include any text before or after the JSON object. Only output the JSON.

Schema name: ${name}
JSON Schema:
${JSON.stringify(schema, null, 2)}

Your response must be valid JSON that exactly matches this schema structure.`
}

// ---- Sim's getOpenRouterModelCapabilities: OpenRouter's public model list, kept 5 minutes ----

let capabilities: Map<string, { structuredOutputs: boolean; tools: boolean }> | null = null
let capabilitiesAt = 0
let refreshing: Promise<void> | undefined
async function refreshCapabilities() {
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000) })
    if (!res.ok) return
    const data = (await res.json()) as { data?: Array<{ id: string; supported_parameters?: string[] }> }
    capabilities = new Map((data.data ?? []).map((m) => [m.id, { structuredOutputs: !!m.supported_parameters?.includes('structured_outputs'), tools: !!m.supported_parameters?.includes('tools') }]))
    capabilitiesAt = Date.now()
  } catch (err) {
    console.error('[workflows] OpenRouter model capabilities:', (err as Error).message)
  }
}
async function supportsNativeStructuredOutputs(model: string): Promise<boolean> {
  if (!capabilities || Date.now() - capabilitiesAt > 5 * 60_000) {
    refreshing ??= refreshCapabilities().finally(() => (refreshing = undefined))
    if (!capabilities) await refreshing
  }
  return capabilities?.get(model.replace(/^openrouter\//i, ''))?.structuredOutputs ?? false
}

/**
 * An AI SDK output that asks for JSON and hands the text back unparsed, as Sim's request does: with a
 * schema it is sent as json_schema, without one as json_object. Sim parses the answer itself.
 */
function jsonAnswer(format?: ResponseFormat) {
  return {
    name: 'json',
    responseFormat: Promise.resolve(format?.schema ? { type: 'json' as const, schema: format.schema as JSONSchema7, name: format.name || 'response_schema' } : { type: 'json' as const }),
    parseCompleteOutput: async ({ text }: { text: string }) => text,
    parsePartialOutput: async () => undefined,
    createElementStreamTransform: () => undefined,
  }
}

/** Sim's applyResponseFormat for OpenRouter: what the call sends for a response format. */
async function withFormat(model: string, messages: ModelMessage[], format: ResponseFormat) {
  if (await supportsNativeStructuredOutputs(model))
    return {
      messages,
      output: jsonAnswer({ ...format, schema: format.schema ?? (format as Record<string, unknown>) }),
      // Sim's buildJsonSchemaResponseFormat (strict unless the format says false) and require_parameters.
      providerOptions: { openrouter: { provider: { require_parameters: true }, strictJsonSchema: format.strict !== false } },
    }
  return { messages: [...messages, { role: 'user' as const, content: generateSchemaInstructions(format.schema ?? format, format.name) }], output: jsonAnswer(), providerOptions: undefined }
}

/** The Router's and the Evaluator's model call. */
export function requestModel(req: ModelRequest) {
  return walkModels(req, answerOnce)
}

/** One model's call: its response format with it. */
async function answerOnce(req: ModelRequest, calls: Map<string, ToolCallRecord>, stage: Stage): Promise<ModelResult> {
  const started = Date.now()
  const { instructions, messages } = instructionsApart(req.messages)
  stage.now = req.responseFormat ? 'answer (with its response format)' : 'answer'
  const f = req.responseFormat ? await withFormat(req.model, messages, req.responseFormat) : undefined
  const r = await generateText({
    model: await workflowModel(req.model, req.label),
    messages: f?.messages ?? messages,
    instructions,
    temperature: req.temperature,
    maxOutputTokens: req.maxTokens,
    abortSignal: req.signal,
    // The model's retries are model/retry.ts's.
    maxRetries: 0,
    ...(f ? { output: f.output as never, providerOptions: f.providerOptions } : {}),
  })
  const tokens = noTokens()
  addUsage(tokens, r.totalUsage)
  return modelResult(req, started, { content: r.text, tokens, calls: [...calls.values()], modelTime: Date.now() - started, toolsTime: 0, iterations: 1 })
}
