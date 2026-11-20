// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/server/validation.ts, commit 50dd74c0, Apache-2.0): the one
// function its copied tools use.
import type { z } from 'zod'

export function getValidationErrorMessage(error: z.ZodError, fallback = 'Invalid request data'): string {
  return error.issues[0]?.message || fallback
}
