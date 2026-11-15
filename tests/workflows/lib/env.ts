/**
 * What every workflow test runs against: the local app (API on 4710, web on 5710, the test Chrome on 9222)
 * and a scratch account of its own, with its own space, made once and kept in .account.json (not in git).
 * Nothing here touches a person's own spaces.
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../..')
process.loadEnvFile(path.join(ROOT, 'server/.env.local'))

export const API = process.env.TEST_API ?? 'http://127.0.0.1:4710'
export const WEB = process.env.TEST_WEB ?? 'http://127.0.0.1:5710'
export const CHROME = process.env.TEST_CHROME ?? 'http://127.0.0.1:9222'

const { createUser, createApiKey, createSession, getUser, userFromSession } = await import('../../../server/src/auth.ts')
const { createSpace, getSpace, getItem, deleteItem } = await import('../../../server/src/spaces.ts')

export type Account = { userId: string; keyId: string; key: string; session: string; spaceId: string }
const FILE = path.join(import.meta.dirname, '..', '.account.json')

/** The scratch account: the one kept in .account.json while it still works, else a new one. */
export async function account(): Promise<Account> {
  if (fs.existsSync(FILE)) {
    const a = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Account
    if (getUser(a.userId) && userFromSession(a.session) && getSpace(a.spaceId)) return a
  }
  const stamp = Date.now().toString(36)
  const user = await createUser(`workflow-tests-${stamp}@test.local`, 'Workflow tests', `pw-${stamp}-${Math.random().toString(36).slice(2)}`)
  const { id: keyId, key } = createApiKey(user.id, 'Workflow tests', 'other')
  const space = createSpace({ user, agent: 'Workflow tests', agentId: keyId } as never, 'Workflow tests (scratch)')
  const a: Account = { userId: user.id, keyId, key, session: createSession(user.id), spaceId: space.id }
  fs.writeFileSync(FILE, JSON.stringify(a, null, 2))
  return a
}

/** An item as the server stores it (its data), read straight from the database. */
export const stored = (itemId: string) => getItem(itemId)
export const removeItem = (itemId: string) => deleteItem(itemId)

/** One block's stored value of one field (its sub-block), exactly as saved. */
export function storedValue(itemId: string, blockId: string, field: string): unknown {
  const item = getItem(itemId)
  if (!item) throw new Error(`No item ${itemId}`)
  return (item.data as { blocks: Record<string, { subBlocks: Record<string, { value: unknown }> }> }).blocks[blockId]?.subBlocks[field]?.value
}

/** The workflow's stored variables, by name. */
export function storedVariables(itemId: string): Record<string, { name: string; type: string; value: unknown }> {
  const item = getItem(itemId)
  const vars = ((item?.data as { variables?: Record<string, { name: string; type: string; value: unknown }> })?.variables ?? {})
  return Object.fromEntries(Object.values(vars).map((v) => [v.name, v]))
}
