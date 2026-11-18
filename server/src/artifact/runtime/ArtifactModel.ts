/**
 * artifact's model on pi: Inkling 2 Small through OpenRouter, as a pi-ai model reached with pi-ai's OpenAI-compatible
 * client and OPENROUTER_API_KEY (server/.env.local), which is read when each request leaves.
 *
 * pi-ai's OpenRouter catalog lists this model's free route (`<id>:free`); artifact runs on the paid id with that entry's
 * settings, and with OpenRouter's own window, output limit and price for the paid id when its public model list
 * (GET /models, no key) answers. The output limit is never more than the catalog's (131,072): a request asks at most
 * that much room for its answer.
 */
import { type Api, createModels, createProvider, envApiKeyAuth, type Model, type MutableModels } from '@earendil-works/pi-ai'
import type { CompactionSettings, ModelRef } from '@earendil-works/pi-durable'
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy'
import { getBuiltinModels } from '@earendil-works/pi-ai/providers/all'
import { openRouterCost } from '@earendil-works/pi-ai/providers/openrouter-api'

const PROVIDER = 'openrouter'
const BASE_URL = 'https://openrouter.ai/api/v1'

/** A model as OpenRouter's list (GET /models) gives it. */
type Listed = { id: string; context_length?: number | null; pricing?: Record<string, string>; top_provider?: { context_length?: number | null; max_completion_tokens?: number | null } }

/**
 * When pi compacts a session on this model (window 1,048,576): in the background from about 800,000 tokens, and before
 * the next request once it passes about 900,000; the newest ~100,000 stay word for word.
 */
const COMPACTION: CompactionSettings = { enabled: true, reserveTokens: 148_576, backgroundTokens: 100_000, keepRecentTokens: 100_000 }

/** A test's models: scripted ones (pi-ai's faux provider), the model sessions run on, and when they are compacted. */
type Given = { models: MutableModels; ref: ModelRef; compaction: CompactionSettings }

export class ArtifactModel {
  static readonly id = 'thinkingmachines/inkling-2-small'
  private static given: Given | undefined

  /** For a test: scripted models in place of OpenRouter's; none: OpenRouter's again. */
  static use(given: Given | undefined): void {
    ArtifactModel.given = given
  }

  /** The model a new session runs on, as a conversation names it. */
  static ref(): ModelRef {
    return ArtifactModel.given?.ref ?? { provider: PROVIDER, modelId: ArtifactModel.id }
  }

  /** When pi compacts a session. */
  static compaction(): CompactionSettings {
    return ArtifactModel.given?.compaction ?? COMPACTION
  }

  /** pi-ai's models, with OpenRouter holding this one. */
  static async models(): Promise<MutableModels> {
    if (ArtifactModel.given) return ArtifactModel.given.models
    const models = createModels()
    models.setProvider(
      createProvider({
        id: PROVIDER,
        name: 'OpenRouter',
        baseUrl: BASE_URL,
        auth: { apiKey: envApiKeyAuth('OpenRouter API key', ['OPENROUTER_API_KEY']) },
        models: [await ArtifactModel.model()],
        api: openAICompletionsApi(),
      }),
    )
    return models
  }

  private static async model(): Promise<Model<Api>> {
    const catalog = getBuiltinModels(PROVIDER) as unknown as Model<Api>[]
    const free = catalog.find((m) => m.id === `${ArtifactModel.id}:free`) ?? catalog.find((m) => m.id === ArtifactModel.id)
    if (!free) throw new Error(`pi-ai's OpenRouter catalog has no ${ArtifactModel.id}`)
    const model: Model<Api> = { ...free, id: ArtifactModel.id, name: free.name.replace(/\s*\(free\)\s*$/i, '') }
    const listed = await ArtifactModel.listed().catch((err) => {
      console.error(`[artifact] OpenRouter's model list: ${(err as Error).message}; using pi-ai's catalog entry`)
      return undefined
    })
    if (!listed) return model
    const window = listed.top_provider?.context_length || listed.context_length
    const output = listed.top_provider?.max_completion_tokens
    return {
      ...model,
      contextWindow: window || model.contextWindow,
      maxTokens: output ? Math.min(output, model.maxTokens) : model.maxTokens,
      cost: listed.pricing ? openRouterCost(listed.pricing as never) : model.cost,
    }
  }

  private static async listed(): Promise<Listed | undefined> {
    const res = await fetch(`${BASE_URL}/models`, { signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new Error(`answered ${res.status}`)
    const body = (await res.json()) as { data?: Listed[] }
    return body.data?.find((m) => m.id === ArtifactModel.id)
  }
}
