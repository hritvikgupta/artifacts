/** A model block's settings as a run reads them: its model, its fallback models, its numbers. */
import { FALLBACK_MODELS, MAX_FALLBACK_MODELS, WORKFLOW_MODEL } from '../../../../shared/workflow-blocks/index.ts'
import type { BlockContext } from '../engine.ts'

/** The model a block names; Artifacts runs only its own (shared/workflow-blocks/models.ts). */
export const modelOf = (v: unknown) => (v === WORKFLOW_MODEL ? v : WORKFLOW_MODEL)
/** A number field (Temperature, Max Output Tokens): empty is no value. */
export const numberOr = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v))

/**
 * Sim's fallback models for a block: the ones Artifacts offers, at most five. With Retry on fail they join
 * only on the last try (Sim's areFallbacksHeld). Without `ctx`, all of them, whatever the try.
 */
export function fallbacksOf(v: unknown, ctx?: BlockContext): string[] {
  if (ctx?.retry && ctx.retry.attempt < ctx.retry.maxTries) return []
  const list = Array.isArray(v) ? v : typeof v === 'string' && v.trim().startsWith('[') ? (JSON.parse(v) as unknown[]) : []
  return list.map((m) => (typeof m === 'string' ? m : (m as { model?: string })?.model)).filter((m): m is string => !!m && FALLBACK_MODELS.some((f) => f.id === m)).slice(0, MAX_FALLBACK_MODELS)
}
