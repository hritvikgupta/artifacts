/**
 * Data in a real browser (the test Chrome) and over the API, as a person uses it:
 * - The left side bar's Data (below Tool kit) opens the Data page.
 * - Files uploaded there are the person's Data (not a space's), their bytes as sent; the search finds them by name.
 * - A workflow in a space (here, two spaces) puts a Data file in its runs' computer; the page says which workflows use it.
 * - Rules: a workflow takes only its editor's own Data files; a person downloads only their own.
 * - Deleting a file on the page takes it out of every workflow that used it, its bytes too.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, describe, test } from 'node:test'
import { account, API, CHROME, removeItem, stored, WEB, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core') as typeof import('playwright-core')
type Page = import('playwright-core').Page

const { dataFile, dataPath, deleteData, listData, storeData } = await import('../../../server/src/assets/data.ts')
const { db } = await import('../../../server/src/db.ts')
const { createSpace } = await import('../../../server/src/spaces.ts')
const { getUser } = await import('../../../server/src/auth.ts')

let a: Account
let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>
let page: Page
const errors: string[] = []
const made: string[] = []
let otherSpace = ''
let before0 = new Set<string>()
/** Someone else, with a file in their own Data. */
const OTHER = 'u_data_other'

const ORDERS = 'order_id,region,total\nA1,West,10\nA2,East,20\n'
const NOTES = 'Read the orders.'
const mine = () => listData(a.userId).filter((f) => !before0.has(f.id))
const vmFiles = (id: string) => ((stored(id)?.data as { computer?: { files: Array<{ id: string; name: string }> } }).computer?.files ?? []).map((f) => f.name)
const workflow = async (spaceId: string, title: string) => {
  const w = await mcpClient(a).call('create_workflow', { space_id: spaceId, title, operations: [{ operation_type: 'edit', block_id: 'start', params: { connections: { source: 'worker' } } }, { operation_type: 'add', block_id: 'worker', params: { type: 'agent', name: 'Worker', inputs: { task: 'Read the files in your computer.' } } }] })
  made.push(w.item_id)
  return w.item_id as string
}
/** Sets a workflow's VM files over the API, as the VM tab does, as the test account. */
const setFiles = (id: string, files: Array<{ id: string; name: string; size: number }>) =>
  fetch(`${API}/api/items/${id}/workflow/ops`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${a.key}` }, body: JSON.stringify({ ops: [{ op: 'set_computer', computer: { size: 'medium', internet: true, files } }] }) })
const row = (name: string) => page.locator('tbody tr', { hasText: name })

before(async () => {
  a = await account()
  before0 = new Set(listData(a.userId).map((f) => f.id))
  otherSpace = createSpace({ user: getUser(a.userId)!, agent: 'Workflow tests', agentId: a.keyId } as never, 'Data test (scratch)').id
  db.prepare("INSERT OR IGNORE INTO users (id, email, name, password_hash, color, created_at) VALUES (?, 'data-other@test.local', 'Data other', 'x', '#000000', 1)").run(OTHER)
  browser = await chromium.connectOverCDP(CHROME)
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })
  await ctx.addCookies([{ name: 'folio_session', value: a.session, url: WEB }])
  page = await ctx.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => void d.accept())
  await page.goto(`${WEB}/home`, { waitUntil: 'load' })
  // The getting-started card a new person sees in the corner: closed, as a person closes it.
  const guide = page.locator('aside[aria-label="Getting started"]')
  if (await guide.waitFor({ timeout: 5000 }).then(() => true, () => false)) await guide.getByRole('button', { name: 'Close' }).click()
})
after(async () => {
  await page?.context().close()
  await browser?.close()
  for (const id of made) removeItem(id)
  if (otherSpace) db.prepare('DELETE FROM spaces WHERE id = ?').run(otherSpace)
  if (a) for (const f of mine()) deleteData(f.id)
  for (const f of listData(OTHER)) deleteData(f.id)
  db.prepare('DELETE FROM users WHERE id = ?').run(OTHER)
})

describe('Data', () => {
  test('the side bar has Data right below Tool kit; it opens the Data page', async () => {
    await page.getByRole('link', { name: 'Tool kit', exact: true }).waitFor()
    const names = await page.locator('[data-sidebar="menu-button"]').allInnerTexts()
    const kit = names.findIndex((n) => n.trim() === 'Tool kit')
    assert.ok(kit >= 0, 'Tool kit is in the side bar')
    assert.equal(names[kit + 1]?.trim(), 'Data')
    await page.getByRole('link', { name: 'Data', exact: true }).click()
    await page.waitForURL(`${WEB}/data`)
    await page.getByRole('heading', { name: 'Data' }).waitFor()
  })

  test("files uploaded on the page are the person's Data, their bytes as sent; the search finds them", async () => {
    await page.locator('input[type=file][aria-label="Upload files"]').setInputFiles([
      { name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from(ORDERS) },
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from(NOTES) },
    ])
    await row('orders.csv').waitFor()
    await row('notes.txt').waitFor()
    const files = mine()
    assert.deepEqual(files.map((f) => f.name).sort(), ['notes.txt', 'orders.csv'])
    for (const f of files) {
      assert.equal(dataFile(f.id)?.userId, a.userId)
      assert.equal(fs.readFileSync(dataPath(f.id), 'utf8'), f.name === 'orders.csv' ? ORDERS : NOTES)
    }
    assert.match(await row('orders.csv').innerText(), /Not used/)
    await page.getByRole('textbox', { name: 'Search files' }).fill('orders')
    assert.equal(await page.locator('tbody tr').count(), 1)
    await page.getByRole('textbox', { name: 'Search files' }).fill('')
  })

  test('workflows in two spaces use one Data file; the page names both', async () => {
    const orders = mine().find((f) => f.name === 'orders.csv')!
    const one = await workflow(a.spaceId, 'Test: Data in space one')
    const two = await workflow(otherSpace, 'Test: Data in space two')
    for (const id of [one, two]) assert.equal((await setFiles(id, [{ id: orders.id, name: orders.name, size: orders.size }])).status, 200)
    assert.deepEqual(vmFiles(one), ['orders.csv'])
    assert.deepEqual(vmFiles(two), ['orders.csv'])
    await page.reload({ waitUntil: 'load' })
    await row('orders.csv').waitFor()
    const used = await row('orders.csv').locator('a[href^="/s/"]').allInnerTexts()
    assert.deepEqual(used.sort(), ['Test: Data in space one', 'Test: Data in space two'])
  })

  test("a workflow takes only its editor's own Data files; a person downloads only their own", async () => {
    const theirs = storeData(OTHER, 'secret.csv', 'text/csv', Buffer.from('x\n1\n'))
    const one = made[0]
    const refused = await setFiles(one, [{ id: theirs.id, name: theirs.name, size: theirs.size }])
    assert.equal(refused.status, 400)
    assert.match(await refused.text(), /not in your Data/)
    assert.deepEqual(vmFiles(one), ['orders.csv'], 'unchanged')
    const unknown = await setFiles(one, [{ id: 'd_doesnotexist', name: 'gone.csv', size: 1 }])
    assert.equal(unknown.status, 400)
    const orders = mine().find((f) => f.name === 'orders.csv')!
    const own = await fetch(`${API}/api/data/${orders.id}`, { headers: { authorization: `Bearer ${a.key}` } })
    assert.equal(own.status, 200)
    assert.equal(await own.text(), ORDERS)
    assert.match(own.headers.get('content-disposition') ?? '', /attachment/)
    assert.equal((await fetch(`${API}/api/data/${theirs.id}`, { headers: { authorization: `Bearer ${a.key}` } })).status, 404)
  })

  test('the download button gives the file, as a download (the page stays)', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), row('notes.txt').getByRole('link', { name: 'Download notes.txt' }).click()])
    assert.equal(download.suggestedFilename(), 'notes.txt')
    assert.equal(fs.readFileSync((await download.path())!, 'utf8'), NOTES)
    assert.equal(page.url(), `${WEB}/data`)
  })

  test('deleting a file on the page takes it out of every workflow that used it, its bytes too', async () => {
    const orders = mine().find((f) => f.name === 'orders.csv')!
    await row('orders.csv').getByRole('button', { name: 'Delete orders.csv' }).click()
    await row('orders.csv').waitFor({ state: 'detached' })
    assert.equal(dataFile(orders.id), undefined)
    assert.equal(fs.existsSync(dataPath(orders.id)), false)
    for (const id of made) assert.deepEqual(vmFiles(id), [], 'gone from the workflow')
    assert.deepEqual(mine().map((f) => f.name), ['notes.txt'])
  })

  test('no error on the page', () => {
    assert.deepEqual(errors, [])
  })
})
