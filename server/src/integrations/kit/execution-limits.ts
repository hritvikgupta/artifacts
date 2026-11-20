/**
 * Sim's execution limits as its copied tools read them (apps/sim/lib/core/execution-limits, commit 50dd74c0): the
 * longest a tool waits on a job it polls. Artifacts gives every integration call five minutes (integrations/run.ts),
 * Sim's own default for a run.
 */
export const DEFAULT_EXECUTION_TIMEOUT_MS = 300_000

export function getMaxExecutionTimeout(): number {
  return DEFAULT_EXECUTION_TIMEOUT_MS
}
