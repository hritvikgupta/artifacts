/**
 * The model an agent, router or evaluator block runs on: the one Artifacts' own agent uses
 * (server/src/artifact/runtime/ArtifactModel.ts, through OpenRouter). Sim's blocks list its providers' models here.
 */
export const WORKFLOW_MODEL = 'thinkingmachines/inkling-2-small'
export const getModelOptions = () => [{ label: 'Inkling 2 Small', id: WORKFLOW_MODEL }]

/**
 * The models a block may fall back to when its own model's request fails (Sim's fallback models, at most
 * five, each tried once in order): DeepSeek through OpenRouter, which takes tools and JSON Schemas.
 */
export const FALLBACK_MODELS = [{ label: 'DeepSeek V4.1 Flash', id: 'deepseek/deepseek-v4.1-flash' }]
export const MAX_FALLBACK_MODELS = 5
/** Sim's fallback models field, for blocks that make model requests (Agent, Router, Evaluator). */
export const fallbackModelsSubBlock = {
  id: 'fallbackModels',
  title: 'Fallback models',
  type: 'model-fallback-list' as const,
  mode: 'advanced' as const,
  description: `Ordered models tried once each when the selected model's request fails; with Retry on fail, after its tries run out. Max ${MAX_FALLBACK_MODELS}.`,
  options: () => FALLBACK_MODELS,
}
