// From Sim (github.com/simstudioai/sim, apps/sim/tools/operation-input.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { omit } from './utils/object.ts'

/** Removes executor-only scope before a tool's semantic input crosses the operation boundary. */
export function createInternalToolOperationInput<Params extends object>(
  params: Params
): Omit<Params, '_context'> {
  return omit(params as Params & { _context?: unknown }, ['_context'])
}
