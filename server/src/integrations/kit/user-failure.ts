// From Sim (github.com/simstudioai/sim, apps/sim/lib/core/errors/user-failure.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
/**
 * A failure the workflow author caused and can fix: a missing required field, a block that is not
 * deployed, a call chain nested too deep. `classifyFailure` attributes any subclass to the author,
 * so it logs at info wherever it surfaces. Dependency-free so client-reachable code can throw it.
 */
export class UserFailure extends Error {}
