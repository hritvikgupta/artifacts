/**
 * The workflow Model block's models: OpenRouter, through the AI SDK's OpenAI-compatible provider. The key is read on each
 * request (OPENROUTER_API_KEY in server/.env.local), not when this file loads. The models take a JSON Schema for their
 * answer (OpenRouter lists structured_outputs for them): a block's typed output comes back through that.
 */
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'

export const openrouter = createOpenAICompatible({
  name: 'openrouter',
  supportsStructuredOutputs: true,
  baseURL: 'https://openrouter.ai/api/v1',
  includeUsage: true,
  fetch: (url, init) => {
    const key = process.env.OPENROUTER_API_KEY
    if (!key) throw new Error('OPENROUTER_API_KEY is not set in server/.env.local')
    const headers = new Headers(init?.headers)
    headers.set('authorization', `Bearer ${key}`)
    return fetch(url, { ...init, headers })
  },
})
