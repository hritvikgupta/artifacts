/**
 * The workflow page's VM panel in a real browser (the test Chrome), as a person uses it: the VM tab beside JSON opens
 * the panel's VM page, and each change made there is stored with the workflow exactly: the size, the internet switch,
 * files uploaded (into the person's Data, then given to the workflow), files added from Data, and files removed. With
 * no run going on, it says no run has a computer. On a server with no VM service, files cannot be added there.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, describe, test } from 'node:test'
import { account, CHROME, removeItem, stored, WEB, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core') as typeof import('playwright-core')
type Page = import('playwright-core').Page

const { dataFile, deleteData, listData, storeData } = await import('../../../server/src/assets/data.ts')

let a: Account
let id = ''
/** The Data files there were before this test: the ones it adds are deleted at the end. */
let before0 = new Set<string>()
let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>
let page: Page
const errors: string[] = []

/** The workflow's VM settings as stored. */
const storedComputer = () => (stored(id)?.data as { computer?: { size: string; internet: boolean; files: Array<{ id: string; name: string; size: number }> } }).computer
/** Waits until what is stored is what it should be (a save takes a moment), then checks it. */
async function storedIs(read: () => unknown, expected: unknown, what: string) {
  const end = Date.now() + 10_000
  while (Date.now() < end) {
    try {
      assert.deepEqual(read(), expected)
      return
    } catch {
      await page.waitForTimeout(200)
    }
  }
  assert.deepEqual(read(), expected, what)
}
const vmPage = () => page.locator('fieldset', { hasText: 'Each run of this workflow gets its own computer' })

before(async () => {
  a = await account()
  before0 = new Set(listData(a.userId).map((f) => f.id))
  const w = await mcpClient(a).call('create_workflow', {
    space_id: a.spaceId,
    title: 'Test: VM panel',
    operations: [
      { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'worker' } } },
      { operation_type: 'add', block_id: 'worker', params: { type: 'agent', name: 'Worker', inputs: { task: 'Read the files in your computer.' } } },
    ],
  })
  id = w.item_id
  browser = await chromium.connectOverCDP(CHROME)
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } })
  await ctx.addCookies([{ name: 'folio_session', value: a.session, url: WEB }])
  page = await ctx.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${WEB}/s/${a.spaceId}/${id}`, { waitUntil: 'load' })
  await page.locator('.react-flow__node[data-id="worker"]').waitFor({ timeout: 20_000 })
})
after(async () => {
  await page?.context().close()
  await browser?.close()
  if (id) removeItem(id)
  if (a) for (const f of listData(a.userId)) if (!before0.has(f.id)) deleteData(f.id)
})

describe('the VM panel', () => {
  test('the VM tab beside JSON opens it: small, internet on, no files, no run with a computer', async () => {
    await page.getByRole('button', { name: 'VM', exact: true }).click()
    await vmPage().waitFor()
    assert.match(await vmPage().locator('[data-slot="select-trigger"]').innerText(), /Small · 2 CPU · 4 GB memory/)
    assert.equal(await vmPage().getByRole('switch', { name: 'Internet' }).getAttribute('aria-checked'), 'true')
    assert.ok((await vmPage().innerText()).includes('No run has a computer now.'))
    assert.equal(storedComputer(), undefined, 'nothing stored before a change')
  })

  test('a size picked is stored', async () => {
    await vmPage().locator('[data-slot="select-trigger"]').click()
    await page.locator('[data-slot="select-item"]:visible', { hasText: 'Medium' }).first().click()
    await storedIs(() => storedComputer()?.size, 'medium', 'size')
    assert.deepEqual(storedComputer(), { size: 'medium', internet: true, files: [] })
  })

  test('internet switched off is stored', async () => {
    await vmPage().getByRole('switch', { name: 'Internet' }).click()
    await storedIs(() => storedComputer()?.internet, false, 'internet')
  })

  test("files uploaded go into the person's Data and are kept with the workflow; one removed is gone from it", async () => {
    await vmPage().locator('input[type=file]').setInputFiles([
      { name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from('order_id,total\nA1,10\n') },
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('read me') },
    ])
    await storedIs(() => storedComputer()?.files.map((f) => f.name), ['orders.csv', 'notes.txt'], 'files')
    for (const f of storedComputer()!.files) assert.equal(dataFile(f.id)?.userId, a.userId, `${f.name} is in the person's Data`)
    assert.deepEqual(await vmPage().locator('.truncate.text-sm').allInnerTexts(), ['orders.csv', 'notes.txt'])
    await vmPage().getByRole('button', { name: 'Remove notes.txt' }).click()
    await storedIs(() => storedComputer()?.files.map((f) => f.name), ['orders.csv'], 'one removed')
    assert.deepEqual(storedComputer(), { size: 'medium', internet: false, files: [{ id: storedComputer()!.files[0].id, name: 'orders.csv', size: Buffer.byteLength('order_id,total\nA1,10\n'), type: 'text/csv', url: `/api/data/${storedComputer()!.files[0].id}` }] })
    // The one removed from the workflow stays in Data.
    assert.ok(listData(a.userId).some((f) => f.name === 'notes.txt'), 'notes.txt is still in Data')
  })

  test('a file already in Data is added from Data; one already given is not offered again', async () => {
    const kept = storeData(a.userId, 'regions.csv', 'text/csv', Buffer.from('region\nWest\n'))
    await page.getByRole('button', { name: 'Add from Data' }).click()
    const offered = page.locator('[data-slot="command-item"]')
    await offered.filter({ hasText: 'regions.csv' }).waitFor()
    assert.equal(await offered.filter({ hasText: 'orders.csv' }).count(), 0, 'orders.csv is given already: not offered')
    await offered.filter({ hasText: 'regions.csv' }).click()
    await storedIs(() => storedComputer()?.files.map((f) => f.name), ['orders.csv', 'regions.csv'], 'added from Data')
    assert.deepEqual(storedComputer()!.files[1], { id: kept.id, name: 'regions.csv', size: kept.size, type: 'text/csv', url: `/api/data/${kept.id}` })
    await page.keyboard.press('Escape')
  })

  test('after a reload the panel shows what is stored', async () => {
    await page.reload({ waitUntil: 'load' })
    await page.locator('.react-flow__node[data-id="worker"]').waitFor({ timeout: 20_000 })
    await page.getByRole('button', { name: 'VM', exact: true }).click()
    await vmPage().waitFor()
    assert.match(await vmPage().locator('[data-slot="select-trigger"]').innerText(), /Medium · 4 CPU · 8 GB memory/)
    assert.equal(await vmPage().getByRole('switch', { name: 'Internet' }).getAttribute('aria-checked'), 'false')
    assert.deepEqual(await vmPage().locator('.truncate.text-sm').allInnerTexts(), ['orders.csv', 'regions.csv'])
  })

  test('with no VM service on the server, files are not added: no Add from Data, no Upload files; the ones given stay listed', async () => {
    // The server as one with no VM service answers the page: its workflow's vm.provider null.
    await page.route(`**/api/items/${id}/workflow`, async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      await route.fulfill({ response: res, json: { ...body, vm: { provider: null, running: [] } } })
    })
    await page.reload({ waitUntil: 'load' })
    await page.locator('.react-flow__node[data-id="worker"]').waitFor({ timeout: 20_000 })
    await page.getByRole('button', { name: 'VM', exact: true }).click()
    await vmPage().waitFor()
    assert.ok((await vmPage().innerText()).includes('This server has no VM service now, so runs get no computer.'))
    assert.ok((await vmPage().innerText()).includes('Files can be added once this server has a VM service.'))
    assert.equal(await vmPage().getByRole('button', { name: 'Add from Data' }).count(), 0)
    assert.equal(await vmPage().locator('input[type=file]').count(), 0)
    assert.deepEqual(await vmPage().locator('.truncate.text-sm').allInnerTexts(), ['orders.csv', 'regions.csv'])
    await page.unroute(`**/api/items/${id}/workflow`)
  })

  test('no error on the page', () => {
    assert.deepEqual(errors, [])
  })
})
