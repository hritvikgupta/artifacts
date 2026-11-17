/**
 * The Agent's models on pi: Artifacts' OpenRouter models (shared/workflow-blocks/models.ts) as pi-ai models, reached with
 * pi-ai's OpenAI-compatible client and OPENROUTER_API_KEY, read when each request leaves.
 *
 * A model is pi-ai's own OpenRouter catalog entry when it has one; else the entry of the same model's free route, with
 * the paid id and OpenRouter's limits and price (pi-ai's personalizeOpenRouterCatalog reads them so); else OpenRouter's
 * own listing of it (GET /models, no key), with the settings most of pi-ai's OpenRouter catalog carries. Each model is
 * defined once per process.
 */
import { type Api, createModels, createProvider, envApiKeyAuth, type Model, type Models } from '@earendil-works/pi-ai'
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy'
import { getBuiltinModels } from '@earendil-works/pi-ai/providers/all'
import { openRouterCost } from '@earendil-works/pi-ai/providers/openrouter-api'

const OPENROUTER = 'openrouter'
const OPENROUTER_URL = 'https://openrouter.ai/api/v1'

/** A model as OpenRouter's listing (GET /models) gives it. */
type Listed = { id: string; name?: string; context_length?: number | null; pricing?: Record<string, string>; architecture?: { input_modalities?: string[] }; supported_parameters?: string[]; top_provider?: { context_length?: number | null; max_completion_tokens?: number | null } }

export class AgentModels {
  /** The OpenRouter models defined so far, as one provider. */
  private static readonly openRouterModels = createModels()
  private static readonly defined = new Map<string, Model<Api>>()
  private static listing: Promise<Map<string, Listed>> | undefined
  /** A test's models, in place of OpenRouter's (use). */
  private static given: Models | undefined
  private static resolver: (id: string) => Promise<Model<Api>> = (id) => AgentModels.openRouter(id)

  /** The models every Agent's Harness reads. */
  static all(): Models {
    return AgentModels.given ?? AgentModels.openRouterModels
  }

  /** The pi-ai model a block's model id runs as. */
  static model(id: string): Promise<Model<Api>> {
    return AgentModels.resolver(id)
  }

  /** For a test: the models the Agents run on (pi-ai's faux provider), and the id each model block's name maps to; none: OpenRouter's again. */
  static use(given: Models | undefined, resolve?: (id: string) => Promise<Model<Api>>): void {
    AgentModels.given = given
    AgentModels.resolver = resolve ?? ((id) => AgentModels.openRouter(id))
  }

  /** The pi-ai model for an OpenRouter id, defined once and given to the models' OpenRouter provider. */
  static async openRouter(id: string): Promise<Model<Api>> {
    const known = AgentModels.defined.get(id)
    if (known) return known
    const entries = AgentModels.catalog()
    const exact = entries.find((m) => m.id === id)
    const free = entries.find((m) => m.id === `${id}:free`)
    let model: Model<Api>
    if (exact) model = exact
    else {
      const entry = (await AgentModels.openRouterListing()).get(id)
      if (free) model = AgentModels.withListing({ ...free, id, name: free.name.replace(/\s*\(free\)\s*$/i, '') }, entry)
      else if (entry)
        model = AgentModels.withListing(
          {
            id,
            name: entry.name ?? id,
            api: 'openai-completions',
            provider: OPENROUTER,
            baseUrl: OPENROUTER_URL,
            reasoning: !!entry.supported_parameters?.includes('reasoning'),
            input: entry.architecture?.input_modalities?.includes('image') ? ['text', 'image'] : ['text'],
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: 128_000,
            maxTokens: 32_000,
            compat: AgentModels.usualCompat(),
          } as Model<Api>,
          entry,
        )
      else throw new Error(`OpenRouter has no model "${id}"`)
    }
    AgentModels.defined.set(id, model)
    AgentModels.openRouterModels.setProvider(createProvider({ id: OPENROUTER, name: 'OpenRouter', baseUrl: OPENROUTER_URL, auth: { apiKey: envApiKeyAuth('OpenRouter API key', ['OPENROUTER_API_KEY']) }, models: [...AgentModels.defined.values()], api: openAICompletionsApi() }))
    return model
  }

  /** OpenRouter's listing, once per process (it needs no key). */
  private static openRouterListing(): Promise<Map<string, Listed>> {
    AgentModels.listing ??= fetch(`${OPENROUTER_URL}/models`, { signal: AbortSignal.timeout(15_000) })
      .then(async (res) => {
        if (!res.ok) throw new Error(`OpenRouter's model list answered ${res.status}`)
        const body = (await res.json()) as { data?: Listed[] }
        return new Map((body.data ?? []).map((m) => [m.id, m]))
      })
      .catch((err) => {
        AgentModels.listing = undefined
        throw err
      })
    return AgentModels.listing
  }

  /** pi-ai's OpenRouter chat models. */
  private static catalog(): Model<Api>[] {
    return getBuiltinModels(OPENROUTER) as unknown as Model<Api>[]
  }

  /** The compat settings most of pi-ai's OpenRouter chat models carry. */
  private static usualCompat(): Model<Api>['compat'] {
    const counts = new Map<string, number>()
    for (const m of AgentModels.catalog()) if (m.api === 'openai-completions') counts.set(JSON.stringify(m.compat ?? {}), (counts.get(JSON.stringify(m.compat ?? {})) ?? 0) + 1)
    const [most] = [...counts.entries()].sort((a, b) => b[1] - a[1])
    return most ? JSON.parse(most[0]) : undefined
  }

  /** A listed model's limits and price over a catalog entry (pi-ai's personalizeOpenRouterCatalog, as it reads them). */
  private static withListing(model: Model<Api>, entry: Listed | undefined): Model<Api> {
    return entry
      ? { ...model, contextWindow: entry.top_provider?.context_length || entry.context_length || model.contextWindow, maxTokens: entry.top_provider?.max_completion_tokens || model.maxTokens, cost: entry.pricing ? openRouterCost(entry.pricing as never) : model.cost }
      : model
  }
}
