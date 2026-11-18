/**
 * The VM of a workflow over MCP, as an agent (the one beside the page, or one from outside) sets it, against the local
 * server as the scratch account's agent key:
 * - add_data puts a file in the person's Data (as text; one source, a name needed), and list_data lists it.
 * - create_workflow's computer: stored as the VM tab stores it, each file of Data with its place in files/; without
 *   one, nothing is stored and read_workflow gives the default (small, internet on, no files) and the VM service.
 * - edit_workflow's computer: what it leaves out stays; files is the whole list; a file that is not one of the person's
 *   Data files is refused and nothing changes.
 * - The guide and the Agent block say what the VM is.
 * No run, no model call.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { account, API, removeItem, stored, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'

const { dataPath, deleteData, listData, storeData } = await import('../../../server/src/assets/data.ts')
const { db } = await import('../../../server/src/db.ts')

let a: Account
let mcp: ReturnType<typeof mcpClient>
const made: string[] = []
let before0 = new Set<string>()
/** Someone else, with a file in their own Data. */
const OTHER = 'u_mcp_vm_other'
const ORDERS = 'order_id,region,total\nA1,West,10\nA2,East,20\n'

const storedComputer = (id: string) => (stored(id)?.data as { computer?: { size: string; internet: boolean; files: Array<{ id: string; name: string; size: number }> } }).computer
const steps = [
  { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'worker' } } },
  { operation_type: 'add', block_id: 'worker', params: { type: 'agent', name: 'Worker', inputs: { task: 'Total files/orders.csv by region.' } } },
]
/** A tool call's error text. */
const refused = (p: Promise<unknown>) => p.then(() => assert.fail('it was not refused'), (e: Error) => e.message)
/** A raw tools/call, for tools that answer text (guide). */
async function rawText(name: string, args: Record<string, unknown>) {
  const res = await fetch(`${API}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${a.key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
  const j = (await res.json()) as { result?: { content?: Array<{ type: string; text?: string }> } }
  return (j.result?.content ?? []).map((c) => c.text ?? '').join('\n')
}

before(async () => {
  a = await account()
  mcp = mcpClient(a)
  before0 = new Set(listData(a.userId).map((f) => f.id))
  db.prepare("INSERT OR IGNORE INTO users (id, email, name, password_hash, color, created_at) VALUES (?, 'mcp-vm-other@test.local', 'MCP VM other', 'x', '#000000', 1)").run(OTHER)
})
after(() => {
  for (const id of made) removeItem(id)
  if (a) for (const f of listData(a.userId)) if (!before0.has(f.id)) deleteData(f.id)
  for (const f of listData(OTHER)) deleteData(f.id)
  db.prepare('DELETE FROM users WHERE id = ?').run(OTHER)
})

describe("a workflow's VM over MCP", () => {
  let orders = ''
  let notes = ''

  test('add_data puts a file in the person\'s Data, and list_data lists it', async () => {
    const f = await mcp.call('add_data', { text: ORDERS, name: 'orders.csv', mime: 'text/csv' })
    orders = f.id
    assert.match(orders, /^d_/)
    assert.equal(fs.readFileSync(dataPath(orders), 'utf8'), ORDERS, 'its bytes, exactly')
    const listed = (await mcp.call('list_data', {})).files.find((x: { id: string }) => x.id === orders)
    assert.deepEqual({ name: listed.name, type: listed.type, size: listed.size, used_by: listed.used_by }, { name: 'orders.csv', type: 'text/csv', size: Buffer.byteLength(ORDERS), used_by: [] })
    notes = (await mcp.call('add_data', { text: 'Read the orders.', name: 'notes.md' })).id
    assert.equal(listData(a.userId).find((x) => x.id === notes)?.type, 'text/plain')
    assert.match(await refused(mcp.call('add_data', { text: 'x' })), /name/)
    assert.match(await refused(mcp.call('add_data', { text: 'x', base64: 'eA==', name: 'x.txt' })), /one of url, text or base64/)
  })

  test("create_workflow's computer is stored as the VM tab stores it, each file with its place in files/", async () => {
    const w = await mcp.call('create_workflow', { space_id: a.spaceId, title: 'Test: VM over MCP', operations: steps, computer: { size: 'medium', internet: false, files: [orders] } })
    made.push(w.item_id)
    assert.deepEqual(storedComputer(w.item_id), { size: 'medium', internet: false, files: [{ id: orders, name: 'orders.csv', size: Buffer.byteLength(ORDERS), type: 'text/csv', url: `/api/data/${orders}` }] })
    assert.deepEqual(w.computer, { size: 'medium', cpus: 4, memory_gb: 8, internet: false, files: [{ id: orders, name: 'orders.csv', size: Buffer.byteLength(ORDERS), path: 'files/orders.csv' }] })
    const used = (await mcp.call('list_data', {})).files.find((x: { id: string }) => x.id === orders).used_by
    assert.deepEqual(used, [{ item_id: w.item_id, title: 'Test: VM over MCP' }])
  })

  test('without computer nothing is stored, and read_workflow gives the default and the VM service', async () => {
    const w = await mcp.call('create_workflow', { space_id: a.spaceId, title: 'Test: VM default', operations: steps })
    made.push(w.item_id)
    assert.equal(storedComputer(w.item_id), undefined)
    const r = await mcp.call('read_workflow', { item_id: w.item_id })
    assert.deepEqual(r.computer, { size: 'small', cpus: 2, memory_gb: 4, internet: true, files: [] })
    assert.ok(r.vm.service === null || typeof r.vm.service === 'string', `vm.service: ${JSON.stringify(r.vm.service)}`)
    assert.deepEqual(r.vm.running, [])
  })

  test("edit_workflow's computer: what it leaves out stays, files is the whole list, a file not in the person's Data is refused", async () => {
    const id = made[0]
    let r = await mcp.call('edit_workflow', { item_id: id, computer: { size: 'large' } })
    assert.deepEqual(storedComputer(id)?.size, 'large')
    assert.equal(storedComputer(id)?.internet, false, 'internet stays off')
    assert.deepEqual(r.computer.files.map((f: { path: string }) => f.path), ['files/orders.csv'], 'the files stay')
    r = await mcp.call('edit_workflow', { item_id: id, computer: { files: [orders, notes] } })
    assert.deepEqual(storedComputer(id)?.files.map((f) => f.name), ['orders.csv', 'notes.md'])
    const before1 = JSON.stringify(storedComputer(id))
    assert.match(await refused(mcp.call('edit_workflow', { item_id: id, computer: { files: [orders, 'd_not_there'] } })), /"d_not_there" is not one of the person's Data files/)
    const theirs = storeData(OTHER, 'theirs.csv', 'text/csv', Buffer.from('a,b\n'))
    assert.match(await refused(mcp.call('edit_workflow', { item_id: id, computer: { files: [theirs.id] } })), /is not one of the person's Data files/)
    assert.equal(JSON.stringify(storedComputer(id)), before1, 'nothing changed')
    r = await mcp.call('edit_workflow', { item_id: id, computer: { files: [] } })
    assert.deepEqual(storedComputer(id)?.files, [])
    assert.deepEqual(r.computer, { size: 'large', cpus: 4, memory_gb: 16, internet: false, files: [] })
  })

  test('the guide and the Agent block say what the VM is', async () => {
    const guide = await rawText('guide', { topic: 'workflows' })
    assert.ok(guide.includes("## The run's VM"), 'guide topic workflows has "The run\'s VM"')
    assert.ok(guide.includes('list_data') && guide.includes('add_data'), 'and names list_data and add_data')
    const agent = await mcp.call('workflow_blocks', { type: 'agent' })
    assert.match(agent.description, /the run's VM/)
    assert.match(agent.best_practices, /files\//)
  })
})
