/**
 * A model request that failed in the provider is sent again: AgentRun's MODEL_RETRY (its adapter-loop.ts), which is
 * pi's retry of a model request (pi-ai utils/retry.ts, retryAssistantCall and retryDelayMs): up to 8 more attempts,
 * 2s doubling to at most 30s apart (about two and a half minutes in all), so a provider's outage of a minute or two
 * is waited out instead of failing the block. When the provider says how long to wait (retry-after-ms, retry-after)
 * and it is within 30s, that wait is used (AgentRun's MODEL_STREAM).
 *
 * Only a failed request is retried, never an answer: a request fails when the provider or the way to it fails,
 * that is an HTTP 408, 409, 429 or 5xx, a dropped or refused connection, or a 2xx whose body is not a response
 * (empty, not JSON, or not a completion). A response the provider gave is the model's answer, whatever it holds:
 * an empty text, a tool call, a record with its optional fields left out. That is never retried here.
 *
 * It runs as the AI SDK's model middleware (wrapLanguageModel), around each model call, generated or streamed, so
 * every caller (the Agent's loop, the Router, the Evaluator) gets it; they set the AI SDK's own retries to 0. A
 * streamed call is retried when it fails to start; once the model's answer is streaming, a failure ends it.
 *
 * A request a restart of Artifacts cut is a failed attempt too (pi-durable's interrupted request): an Agent that goes
 * on after it carries the attempts spent (`carry`), so its next request has only the retries left.
 */
import { APICallError, EmptyResponseBodyError, type LanguageModel, type LanguageModelMiddleware, RetryError, wrapLanguageModel } from 'ai'

export type RetryPolicy = { maxRetries: number; baseDelayMs: number; maxDelayMs: number }
/** AgentRun's MODEL_RETRY: { maxRetries: 8, baseDelayMs: 2_000, maxAgentDelayMs: 30_000 }. */
export const MODEL_RETRY: RetryPolicy = { maxRetries: 8, baseDelayMs: 2_000, maxDelayMs: 30_000 }

/** pi's retryDelayMs: the base delay doubled for each attempt after the first, at most the policy's longest wait. */
export const retryDelayMs = (policy: RetryPolicy, attempt: number) => Math.min(policy.baseDelayMs * 2 ** Math.max(0, attempt - 1), policy.maxDelayMs)

/** The wait the provider asked for (retry-after-ms, then retry-after in seconds or as a date), when it is within the policy's longest wait. */
export function askedDelayMs(err: unknown, policy: RetryPolicy): number | undefined {
  const headers = APICallError.isInstance(err) ? err.responseHeaders : undefined
  if (!headers) return undefined
  let ms: number | undefined
  const afterMs = Number.parseFloat(headers['retry-after-ms'] ?? '')
  if (Number.isFinite(afterMs)) ms = afterMs
  else if (headers['retry-after']) {
    const seconds = Number.parseFloat(headers['retry-after'])
    ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(headers['retry-after']) - Date.now()
  }
  return ms !== undefined && Number.isFinite(ms) && ms >= 0 && ms <= policy.maxDelayMs ? ms : undefined
}

/**
 * Whether a model request failed in the provider or on the way to it (and not in what the model answered):
 * - an APICallError the AI SDK marks retryable: HTTP 408, 409, 429 or 5xx, and a connection that failed
 *   (provider-utils handleFetchError: refused, reset, timed out, "fetch failed");
 * - an APICallError with a 2xx status: the provider answered OK with a body that is not a completion (its JSON
 *   handler's "Invalid JSON response": empty, not JSON, or not the completion's shape);
 * - an empty response body (EmptyResponseBodyError).
 * Anything else (a 400, a 401, a 404, an abort) is the request's own fault and fails at once.
 */
export function providerFailed(err: unknown): boolean {
  if (EmptyResponseBodyError.isInstance(err)) return true
  if (!APICallError.isInstance(err)) return false
  if (err.isRetryable) return true
  return typeof err.statusCode === 'number' && err.statusCode >= 200 && err.statusCode < 300
}

/** Waits `ms`, or stops when the request is stopped (with the stop's reason). */
function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const onAbort = () => {
      clearTimeout(t)
      reject(signal!.reason)
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

const reason = (err: unknown) => {
  const e = err as { statusCode?: number; message?: string }
  return `${e?.statusCode ? `${e.statusCode} ` : ''}${e?.message ?? String(err)}`
}

/** Attempts of the next request already spent (cut by restarts); a request that succeeds sets it back to 0. */
export type RetryCarry = { spent: number }

/**
 * pi's retryAssistantCall as model middleware: the call goes out; a provider failure is sent again after its wait,
 * until it succeeds or the retries are spent; anything else, or a stop, ends it at once. When it was retried and still
 * failed, it throws the AI SDK's RetryError with every attempt's error (its lastError is the last one).
 */
export function retryMiddleware(policy: RetryPolicy = MODEL_RETRY, label = 'workflow', carry?: RetryCarry): LanguageModelMiddleware {
  const retrying = async <T>(call: () => PromiseLike<T>, signal?: AbortSignal): Promise<T> => {
    const spent = carry?.spent ?? 0
    const errors: unknown[] = []
    for (;;) {
      try {
        const out = await call()
        if (carry) carry.spent = 0
        return out
      } catch (err) {
        if (signal?.aborted || !providerFailed(err)) throw errors.length ? new RetryError({ message: `Failed after ${errors.length + 1} attempts with non-retryable error: '${reason(err)}'`, reason: 'errorNotRetryable', errors: [...errors, err] }) : err
        errors.push(err)
        const attempt = spent + errors.length
        if (attempt > policy.maxRetries) throw new RetryError({ message: `Failed after ${attempt} attempts. Last error: ${reason(err)}`, reason: 'maxRetriesExceeded', errors })
        const ms = askedDelayMs(err, policy) ?? retryDelayMs(policy, attempt)
        console.error(`[workflows] ${label} · the model request failed (${reason(err)}): retry ${attempt}/${policy.maxRetries} in ${(ms / 1000).toFixed(1)}s`)
        await sleep(ms, signal)
      }
    }
  }
  return {
    wrapGenerate: ({ doGenerate, params }) => retrying(doGenerate, params.abortSignal),
    wrapStream: ({ doStream, params }) => retrying(doStream, params.abortSignal),
  }
}

/** A model with the retry around it. */
export const withRetry = (model: LanguageModel, label?: string, policy: RetryPolicy = MODEL_RETRY, carry?: RetryCarry) =>
  wrapLanguageModel({ model: model as Parameters<typeof wrapLanguageModel>[0]['model'], middleware: retryMiddleware(policy, label, carry) })

/** The workflow's model by its OpenRouter id (Artifacts' AI SDK setup, artifact/agent.ts), with the retry around it. */
export async function workflowModel(id: string, label?: string, carry?: RetryCarry) {
  const { openrouter } = await import('../../artifact/agent.ts')
  return withRetry(openrouter(id), label, MODEL_RETRY, carry)
}
/** pi-durable's sleep before the attempt after one a restart cut. */
export const waitFor = sleep
