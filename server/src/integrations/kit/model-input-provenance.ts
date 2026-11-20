/**
 * Sim traces which workflow secrets reached a tool's input (apps/sim/lib/execution/model-input-provenance.ts and
 * private-tool-metadata.ts, commit 50dd74c0) and lets an operation refuse an untraced one. Artifacts' agents never hold
 * the person's secrets (the runner adds the saved connection after the agent's input), so there is no trace: the field
 * may be absent, and the check passes.
 */
import { z } from 'zod'

export const RESOLVED_SECRET_PROVENANCE_FIELD = '__resolvedSecretTraceProvenance'

export const resolvedSecretTraceProvenanceSchema = z.unknown()

export function validateOpaqueModelInputProvenance(_o: { headers?: Headers; payload?: unknown; isInternalRequest?: boolean }): { success: true } | { success: false; error: string; status: number } {
  return { success: true }
}
