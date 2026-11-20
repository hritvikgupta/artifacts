// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/redis/schema.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { z } from 'zod'

export const redisExecuteInputSchema = z.object({
  url: z.string().min(1, 'Redis connection URL is required'),
  command: z.string().min(1, 'Redis command is required'),
  args: z.array(z.union([z.string(), z.number()])).default([]),
})

export type RedisExecuteInput = z.output<typeof redisExecuteInputSchema>
