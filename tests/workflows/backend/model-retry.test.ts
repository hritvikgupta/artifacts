/**
 * A model request that fails in the provider is sent again (server/src/workflows/model/retry.ts, AgentRun's MODEL_RETRY):
 * only a failed request (an HTTP 408/409/429/5xx, a broken connection, a 2xx whose body is not a completion), never an
 * answer, whatever it holds. Run on the AI SDK's own mock model, wrapped by the same middleware the workflows use, with
 * the waits made short; generateText with its own retries off, as the workflows call it.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, test } from 'node:test'
import { askedDelayMs, MODEL_RETRY, providerFailed, retryDelayMs, withRetry } from '../../../server/src/workflows/model/retry.ts'

// The AI SDK as the server has it.
const fromServer = createRequire(new URL('../../../server/package.json', import.meta.url))
const ai = (await import(fromServer.resolve('ai'))) as typeof import('ai')
const { MockLanguageModelV4 } = (await import(fromServer.resolve('ai/test'))) as typeof import('ai/test')
const { APICallError, EmptyResponseBodyError, RetryError, generateText } = ai

const FAST = { maxRetries: 3, baseDelayMs: 5, maxDelayMs: 20 }
const usage = { inputTokens: { total: 3, noCache: 3, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 2, text: 2, reasoning: 0 } }
const answer = (text: string) => ({ content: text ? [{ type: 'text' as const, text }] : [], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] })
const httpError = (statusCode: number, extra: Record<string, unknown> = {}) =>
  new APICallError({ message: statusCode >= 200 && statusCode < 300 ? 'Invalid JSON response' : `HTTP ${statusCode}`, url: 'https://openrouter.ai/api/v1/chat/completions', requestBodyValues: {}, statusCode, responseBody: '', ...extra })

/** A mock model that fails with each of `failures` in turn, then answers `text`. */
function model(failures: unknown[], text = 'the answer') {
  let n = 0
  const m = new MockLanguageModelV4({
    doGenerate: async () => {
      const f = failures[n++]
      if (f) throw f
      return answer(text)
    },
  })
  return m
}
const ask = (m: InstanceType<typeof MockLanguageModelV4>, policy = FAST, abortSignal?: AbortSignal) => generateText({ model: withRetry(m, 'test', policy), prompt: 'hi', maxRetries: 0, abortSignal })

describe('which failures are the provider\'s', () => {
  test('HTTP 408, 409, 429 and 5xx, a broken connection, a 2xx that is not a completion, an empty body', () => {
    for (const s of [408, 409, 429, 500, 502, 503, 504]) assert.equal(providerFailed(httpError(s)), true, String(s))
    assert.equal(providerFailed(new APICallError({ message: 'Cannot connect to API: ECONNRESET', url: 'u', requestBodyValues: {}, isRetryable: true })), true)
    assert.equal(providerFailed(httpError(200)), true)
    assert.equal(providerFailed(new EmptyResponseBodyError({})), true)
  })
  test('not a request the provider refused for what it holds (400, 401, 402, 404), nor any other error', () => {
    for (const s of [400, 401, 402, 403, 404, 422]) assert.equal(providerFailed(httpError(s)), false, String(s))
    assert.equal(providerFailed(new Error('some tool failed')), false)
    assert.equal(providerFailed(new DOMException('aborted', 'AbortError')), false)
  })
})

describe('the waits (pi\'s retryDelayMs)', () => {
  test('2s doubling to at most 30s, 8 retries: two and a half minutes in all', () => {
    const waits = Array.from({ length: MODEL_RETRY.maxRetries }, (_, i) => retryDelayMs(MODEL_RETRY, i + 1))
    assert.deepEqual(waits, [2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000])
    assert.equal(waits.reduce((a, b) => a + b, 0), 150_000)
  })
  test("the provider's retry-after, when it is within 30s", () => {
    assert.equal(askedDelayMs(httpError(429, { responseHeaders: { 'retry-after': '7' } }), MODEL_RETRY), 7000)
    assert.equal(askedDelayMs(httpError(429, { responseHeaders: { 'retry-after-ms': '1500' } }), MODEL_RETRY), 1500)
    assert.equal(askedDelayMs(httpError(429, { responseHeaders: { 'retry-after': '120' } }), MODEL_RETRY), undefined)
    assert.equal(askedDelayMs(httpError(503), MODEL_RETRY), undefined)
  })
})

describe('a request through the retry', () => {
  test('a provider failure is sent again until it answers', async () => {
    const m = model([httpError(503), httpError(429), httpError(200)])
    const r = await ask(m)
    assert.equal(r.text, 'the answer')
    assert.equal(m.doGenerateCalls.length, 4)
  })
  test('a broken connection and an empty body are sent again', async () => {
    const m = model([new APICallError({ message: 'Cannot connect to API: ECONNRESET', url: 'u', requestBodyValues: {}, isRetryable: true }), new EmptyResponseBodyError({})])
    assert.equal((await ask(m)).text, 'the answer')
    assert.equal(m.doGenerateCalls.length, 3)
  })
  test('an empty answer is an answer: it is not sent again', async () => {
    const m = model([], '')
    const r = await ask(m)
    assert.equal(r.text, '')
    assert.equal(m.doGenerateCalls.length, 1)
  })
  test('a request the provider refuses (400) fails at once, with its own error', async () => {
    const m = model([httpError(400)])
    await assert.rejects(ask(m), (err: unknown) => APICallError.isInstance(err) && err.statusCode === 400)
    assert.equal(m.doGenerateCalls.length, 1)
  })
  test('when the retries are spent, it fails with every attempt (the last one is the error the block shows)', async () => {
    const m = model(Array.from({ length: 10 }, () => httpError(503)))
    await assert.rejects(ask(m), (err: unknown) => RetryError.isInstance(err) && err.errors.length === FAST.maxRetries + 1 && APICallError.isInstance(err.lastError) && err.lastError.statusCode === 503)
    assert.equal(m.doGenerateCalls.length, FAST.maxRetries + 1)
  })
  test('a stop during a wait ends it at once', async () => {
    const m = model(Array.from({ length: 10 }, () => httpError(503)))
    const stop = new AbortController()
    const started = Date.now()
    setTimeout(() => stop.abort(), 50)
    await assert.rejects(ask(m, { maxRetries: 8, baseDelayMs: 10_000, maxDelayMs: 30_000 }, stop.signal))
    assert.ok(Date.now() - started < 2000, 'it did not wait out the 10s')
    assert.equal(m.doGenerateCalls.length, 1)
  })
})

describe('attempts a restart cut, carried (an Agent going on after it)', () => {
  test('the next request has only the retries left; once it succeeds the next one has them all again', async () => {
    const carry = { spent: 2 }
    // FAST allows 3 retries: with 2 spent, one more failure is retried, a second is not.
    await assert.rejects(generateText({ model: withRetry(model([httpError(503), httpError(503)]), 'test', FAST, carry), prompt: 'hi', maxRetries: 0 }), (e: unknown) => RetryError.isInstance(e) && e.errors.length === 2)
    const ok = await generateText({ model: withRetry(model([httpError(503)]), 'test', FAST, carry), prompt: 'hi', maxRetries: 0 })
    assert.equal(ok.text, 'the answer')
    assert.equal(carry.spent, 0)
  })
})

describe('a streamed request', () => {
  test('that fails to start is sent again; once streaming it is the answer', async () => {
    let n = 0
    const m = new MockLanguageModelV4({
      doStream: async () => {
        if (n++ < 2) throw httpError(503)
        return {
          stream: ai.simulateReadableStream({
            chunks: [
              { type: 'stream-start' as const, warnings: [] },
              { type: 'text-start' as const, id: 't' },
              { type: 'text-delta' as const, id: 't', delta: 'streamed' },
              { type: 'text-end' as const, id: 't' },
              { type: 'finish' as const, finishReason: { unified: 'stop' as const, raw: 'stop' }, usage },
            ],
          }),
        }
      },
    })
    const r = ai.streamText({ model: withRetry(m, 'test', FAST), prompt: 'hi', maxRetries: 0 })
    assert.equal(await r.text, 'streamed')
    assert.equal(n, 3)
  })
})

