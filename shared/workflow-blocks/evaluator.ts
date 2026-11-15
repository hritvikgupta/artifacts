/**
 * Sim's Evaluator block (apps/sim/blocks/blocks/evaluator.ts), with its prompt (generateEvaluatorPrompt)
 * and response schema (generateResponseFormat). Changed: the model is Artifacts' own; provider keys and
 * fallback models left out.
 */
import { fallbackModelsSubBlock, getModelOptions, WORKFLOW_MODEL } from './models.ts'
import type { BlockConfig } from './types.ts'

export interface Metric {
  id?: string
  name: string
  description?: string
  range: { min: number; max: number }
}

export const generateEvaluatorPrompt = (metrics: Metric[], content: string): string => {
  const validMetrics = metrics.filter((m) => m?.name && m.range)
  const metricsDescription = validMetrics.map((metric) => `"${metric.name}" (${metric.range.min}-${metric.range.max}): ${metric.description || ''}`).join('\n')
  let formattedContent = content
  try {
    if (typeof content === 'string' && (content.trim().startsWith('{') || content.trim().startsWith('['))) formattedContent = JSON.stringify(JSON.parse(content), null, 2)
  } catch {
    formattedContent = content
  }
  const exampleOutput = validMetrics.reduce(
    (acc, metric) => {
      if (metric?.name) acc[metric.name.toLowerCase()] = Math.floor((metric.range.min + metric.range.max) / 2)
      return acc
    },
    {} as Record<string, number>,
  )
  return `You are an objective evaluation agent. Analyze the content against the provided metrics and provide detailed scoring.

Evaluation Instructions:
- You MUST evaluate the content against each metric
- For each metric, provide a numeric score within the specified range
- Your response MUST be a valid JSON object with each metric name as a key and a numeric score as the value
- IMPORTANT: Use lowercase versions of the metric names as keys in your JSON response
- Follow the exact schema of the response format provided to you
- Do not include explanations in the JSON - only numeric scores
- Do not add any additional fields not specified in the schema
- Do not include ANY text before or after the JSON object

Metrics to evaluate:
${metricsDescription}

Content to evaluate:
${formattedContent}

Example of expected response format (with different scores):
${JSON.stringify(exampleOutput, null, 2)}

Remember: Your response MUST be a valid JSON object containing only the lowercase metric names as keys with their numeric scores as values. No text explanations.`
}

export const generateResponseFormat = (metrics: Metric[]) => {
  const validMetrics = metrics.filter((m) => m?.name)
  const properties: Record<string, { type: 'number'; description: string }> = {}
  for (const metric of validMetrics) properties[metric.name.toLowerCase()] = { type: 'number', description: `${metric.description || ''} (Score between ${metric.range?.min ?? 0}-${metric.range?.max ?? 'N/A'})` }
  return { type: 'object' as const, properties, required: validMetrics.map((metric) => metric.name.toLowerCase()), additionalProperties: false }
}

export const EvaluatorBlock: BlockConfig = {
  type: 'evaluator',
  name: 'Evaluator',
  description: 'Evaluate content',
  longDescription:
    'This is a core workflow block. Assess content quality using customizable evaluation metrics and scoring criteria. Create objective evaluation frameworks with numeric scoring to measure performance across multiple dimensions.',
  docsLink: 'https://docs.sim.ai/workflows/blocks/evaluator',
  category: 'blocks',
  bgColor: '#4D5FFF',
  icon: 'ChartBarIcon',
  canvasPresentation: { defaultTitle: 'Evaluator' },
  subBlocks: [
    { id: 'metrics', title: 'Evaluation Metrics', type: 'eval-input', required: true },
    { id: 'content', title: 'Content', type: 'long-input', placeholder: 'Enter the content to evaluate', required: true },
    { id: 'model', title: 'Model', type: 'combobox', placeholder: 'Type or select a model...', required: true, defaultValue: WORKFLOW_MODEL, options: getModelOptions },
    fallbackModelsSubBlock,
  ],
  outputs: {
    content: { type: 'string', description: 'The content that was scored' },
    model: { type: 'string', description: 'Model used' },
    tokens: { type: 'json', description: 'Token usage' },
  },
}
