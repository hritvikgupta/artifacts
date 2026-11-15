/**
 * Sim's Router block, its current version (apps/sim/blocks/blocks/router.ts, RouterV2Block), with its
 * routing prompt (generateRouterV2Prompt). Changed: the model is Artifacts' own; provider keys and
 * fallback models left out.
 */
import { fallbackModelsSubBlock, getModelOptions, WORKFLOW_MODEL } from './models.ts'
import type { BlockConfig } from './types.ts'

export const generateRouterV2Prompt = (context: string, routes: Array<{ id: string; title: string; value: string }>): string => {
  const routesInfo = routes
    .map(
      (route, index) => `
Route ${index + 1}:
ID: ${route.id}
Description: ${route.value || 'No description provided'}
---`,
    )
    .join('\n')

  return `You are a DETERMINISTIC routing agent. You MUST select exactly ONE option.

Available Routes:
${routesInfo}

Context to route:
${context}

ROUTING RULES:
1. ALWAYS prefer selecting a route over NO_MATCH
2. Pick the route whose description BEST matches the context, even if it's not a perfect match
3. If the context is even partially related to a route's description, select that route
4. ONLY output NO_MATCH if the context is completely unrelated to ALL route descriptions

Respond with a JSON object containing:
- route: EXACTLY one route ID (copied exactly as shown above) OR "NO_MATCH"
- reasoning: A brief explanation (1-2 sentences) of why you chose this route`
}

export const RouterV2Block: BlockConfig = {
  type: 'router_v2',
  name: 'Router',
  description: 'Route workflow based on context',
  docsLink: 'https://docs.sim.ai/workflows/blocks/router',
  longDescription:
    'Intelligently route workflow execution to different paths based on context analysis. Define multiple routes with descriptions, and an LLM will determine which route to take based on the provided context.',
  bestPractices: `
  - Write clear, specific descriptions for each route
  - The context field should contain all relevant information for routing decisions
  - Route descriptions should be mutually exclusive when possible
  - Use descriptive route names to make the workflow readable
  `,
  category: 'blocks',
  bgColor: '#28C43F',
  icon: 'ConnectIcon',
  subBlocks: [
    { id: 'context', title: 'Context', type: 'long-input', placeholder: 'Enter the context to analyze for routing...', required: true },
    { id: 'routes', type: 'router-input' },
    { id: 'model', title: 'Model', type: 'combobox', placeholder: 'Type or select a model...', required: true, defaultValue: WORKFLOW_MODEL, options: getModelOptions },
    fallbackModelsSubBlock,
  ],
  outputs: {
    context: { type: 'string', description: 'Context used for routing' },
    model: { type: 'string', description: 'Model used' },
    tokens: { type: 'json', description: 'Token usage' },
    selectedRoute: { type: 'string', description: 'Selected route ID' },
    reasoning: { type: 'string', description: 'Explanation of why this route was chosen' },
    selectedPath: { type: 'json', description: 'Selected routing path' },
  },
}
