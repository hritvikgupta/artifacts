/** Request helpers shared by the route files. */
import { HTTPException } from 'hono/http-exception'
import type { z } from 'zod'

/** The JSON body checked against a schema; a 400 lists every problem. */
export async function body<T extends z.ZodType>(c: { req: { json(): Promise<unknown> } }, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success) throw new HTTPException(400, { message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
  return parsed.data
}
