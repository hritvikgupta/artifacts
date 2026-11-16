/**
 * A request across the block's models (Sim's walkModelCandidates, executor/utils/model-fallbacks.ts): the block's
 * model, then each fallback model, until one answers. Each model's attempt is logged when it fails, with everything
 * known about why (modelFailure).
 */
import { RecordNotDelivered } from '../agent/record.ts'
import { cut, isRec } from './result.ts'
import type { Attempt, BaseRequest, ModelResult, ToolCallRecord } from './types.ts'

/**
 * Why a model call failed, as OpenRouter says it: the HTTP status, its error message and code, and the
 * provider's own reason (its metadata: provider_name and raw), read from the AI SDK's APICallError (its
 * parsed data, else its response body). For a call that was retried (model/retry.ts), its last attempt and
 * how many attempts it took.
 */
export function modelFailure(err: unknown) {
  const tries = isRec(err) && Array.isArray(err.errors) && isRec(err.lastError) ? err.errors.length : 1
  const e = (isRec(err) && isRec(err.lastError) ? err.lastError : err) as Record<string, unknown>
  const body = typeof e?.responseBody === 'string' ? e.responseBody : undefined
  let parsed: unknown
  try {
    parsed = body ? JSON.parse(body) : undefined
  } catch {
    parsed = undefined
  }
  const data = isRec(e?.data) ? e.data : isRec(parsed) ? parsed : undefined
  const error = data && isRec(data.error) ? data.error : data
  const meta = error && isRec(error.metadata) ? error.metadata : {}
  return {
    message: String(e?.message ?? err),
    status: typeof e?.statusCode === 'number' ? e.statusCode : undefined,
    code: error?.code,
    provider: typeof meta.provider_name === 'string' ? meta.provider_name : undefined,
    reason: meta.raw === undefined ? undefined : typeof meta.raw === 'string' ? meta.raw : JSON.stringify(meta.raw),
    body,
    tries,
  }
}

/**
 * Sim's walkModelCandidates: the request goes to the block's model, then to each fallback model (not repeating the
 * first) until one answers. A stop ends it at once; when every model fails, the last one's error is the block's.
 * `model` in the result is the one that answered.
 */
export async function walkModels<R extends BaseRequest>(req: R, once: Attempt<R>): Promise<ModelResult & { failedModels: string[] }> {
  const candidates = [req.model, ...(req.fallbackModels ?? []).filter((m, i, all) => m && m !== req.model && all.indexOf(m) === i)]
  const failedModels: string[] = []
  let last: unknown
  for (const model of candidates) {
    try {
      return { ...(await logged({ ...req, model }, once)), failedModels }
    } catch (err) {
      // An Agent that did not deliver its record did its task: another model would do it again.
      if (req.signal.aborted || err instanceof RecordNotDelivered) throw err
      failedModels.push(model)
      last = err
      if (model !== candidates.at(-1)) console.error(`[workflows] ${model} failed, trying the next model:`, (err as Error).message)
    }
  }
  throw last
}

/**
 * One model, one request. When it fails, the server log gets everything known about why: the model, where
 * it failed, OpenRouter's status and error with the provider's own reason and the response body, and the
 * tool calls made before it. The error the block shows carries the provider's reason too.
 */
async function logged<R extends BaseRequest>(req: R, once: Attempt<R>): Promise<ModelResult> {
  const calls = new Map<string, ToolCallRecord>()
  const stage = { now: 'start' }
  try {
    return await once(req, calls, stage)
  } catch (err) {
    if (req.signal.aborted || err instanceof RecordNotDelivered) throw err
    const f = modelFailure(err)
    console.error(
      `[workflows] ${req.label ?? 'workflow'} · model call failed: ${req.model}, at the ${stage.now}\n` +
        JSON.stringify(
          {
            message: f.message,
            status: f.status,
            code: f.code,
            provider: f.provider,
            reason: f.reason,
            tries: f.tries,
            body: f.body === undefined ? undefined : cut(f.body, 4000),
            toolCallsBefore: [...calls.values()].map((c) => ({ name: c.name, arguments: cut(c.arguments, 400), ...(c.error ? { error: c.error } : { result: cut(c.result, 300) }), ms: c.duration })),
          },
          null,
          2,
        ),
    )
    const said = [f.status ? `${f.status}` : '', f.provider ? `from ${f.provider}` : '', f.tries > 1 ? `after ${f.tries} tries` : ''].filter(Boolean).join(', ')
    throw new Error(`${f.message}${said ? ` (${said})` : ''}${f.reason ? `: ${cut(f.reason, 600)}` : ''} [at the ${stage.now}]`, { cause: err })
  }
}
