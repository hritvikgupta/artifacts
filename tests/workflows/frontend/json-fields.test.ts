/**
 * The panel's JSON fields, in the browser as people edit them: what each editor saves is stored as JSON (an object or
 * a list), never as the text of JSON; text that is not JSON is not saved and the panel says why; a value from an earlier
 * block written where a value goes is stored as its tag in a string, and a run fills it with that value, typed.
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { chromium, type Browser, type Page } from 'playwright-core'
import { account, removeItem, storedValue, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'

const WEB = 'http://localhost:5710'
const CHROME = 'http://127.0.0.1:9222'
let a: Account
let id = ''
let browser: Browser
let page: Page
const errors: string[] = []

/** Waits for the stored value to be `expected`, then checks it once more with `what` named. */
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
async function openBlock(blockId: string) {
  await page.locator(`.react-flow__node[data-id="${blockId}"]`).click()
  await page.waitForTimeout(600)
}
/** Leaves the field being edited (a field saves when it is left). */
async function leave() {
  await page.getByRole('button', { name: /^editor$/i }).first().click()
  await page.waitForTimeout(400)
}
/**
 * Writes over what an editor holds, as a person does: text typed, and a value from an earlier block picked from the
 * list typing "<" opens (a part of `parts` written { pick: 'count' }), then leaves the field.
 */
async function write(label: string, parts: Array<string | { pick: string }>) {
  const editor = page.getByLabel(label, { exact: true }).last()
  await editor.click()
  await page.keyboard.press('Meta+A')
  await page.keyboard.press('Backspace')
  for (const part of parts) {
    if (typeof part === 'string') await page.keyboard.insertText(part)
    else {
      await page.keyboard.type('<')
      await page.getByRole('option', { name: new RegExp(part.pick) }).first().click()
    }
  }
  await leave()
}

before(async () => {
  a = await account()
  const w = await mcpClient(a).call('create_workflow', {
    space_id: a.spaceId,
    title: 'Test: JSON fields panel',
    operations: [
      { operation_type: 'edit', block_id: 'start', params: { inputs: { inputFormat: [{ name: 'count', type: 'number', value: 7 }] }, connections: { source: 'check' } } },
      { operation_type: 'add', block_id: 'check', params: { type: 'condition', name: 'Check', inputs: { conditions: [{ title: 'if', value: '<start.count> > 5' }, { title: 'else', value: '' }] }, connections: { if: 'answer' } } },
      { operation_type: 'add', block_id: 'answer', params: { type: 'response', name: 'Answer', inputs: { dataMode: 'json', data: { n: 1 } } } },
      { operation_type: 'add', block_id: 'pick', params: { type: 'router_v2', name: 'Pick' } },
      { operation_type: 'add', block_id: 'hook', params: { type: 'generic_webhook', name: 'Hook', inputs: { responseMode: 'custom' } } },
    ],
  })
  id = w.item_id
  browser = await chromium.connectOverCDP(CHROME)
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 } })
  await ctx.addCookies([{ name: 'folio_session', value: a.session, url: WEB }])
  page = await ctx.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${WEB}/s/${a.spaceId}/${id}`, { waitUntil: 'load' })
  await page.locator('.react-flow__node[data-id="answer"]').waitFor({ timeout: 20_000 })
})
after(async () => {
  await page?.context().close()
  await browser?.close()
  if (id) removeItem(id)
})

describe("a Response's data, written in the panel", () => {
  test('saved as JSON; a tag where a value goes is stored as its tag in a string', async () => {
    await openBlock('answer')
    await write('Response Data', ['{"n": ', { pick: 'count' }, ', "line": "Count ', { pick: 'count' }, '"}'])
    await storedIs(() => storedValue(id, 'answer', 'data'), { n: '<start.count>', line: 'Count <start.count>' }, 'data')
  })
  test('text that is not JSON is not saved, and the panel says why', async () => {
    await write('Response Data', ['{"n": '])
    await page.getByText(/Not saved: this is not JSON/).waitFor()
    assert.deepEqual(storedValue(id, 'answer', 'data'), { n: '<start.count>', line: 'Count <start.count>' })
  })
  test('a run gives the tag its value, typed: a number stays a number', async () => {
    const run = await mcpClient(a).runToEnd(id)
    assert.equal(run.status, 'done', run.error)
    assert.deepEqual(run.blocks.find((b) => b.id === 'answer')!.output!.data, { n: 7, line: 'Count 7' })
  })
})

describe('a value typed by hand', () => {
  test('a tag typed in full, then the field left with the value list still open: the list closes and the text is saved', async () => {
    await openBlock('answer')
    await write('Response Data', ['{"n": <start.count>, "typed": true}'])
    await storedIs(() => storedValue(id, 'answer', 'data'), { n: '<start.count>', typed: true }, 'typed by hand')
    assert.equal(await page.locator('[role="listbox"]').count(), 0, 'the value list is closed')
  })
})

describe("a Condition's branches and a Router's routes", () => {
  test('a branch added in the panel: the branches are stored as a list', async () => {
    await openBlock('check')
    await page.getByRole('button', { name: 'Add else if' }).click()
    await storedIs(() => (storedValue(id, 'check', 'conditions') as Array<{ title: string }>).map((b) => b.title), ['if', 'else if', 'else'], 'conditions')
  })
  test('a route added in the panel: the routes are stored as a list', async () => {
    await openBlock('pick')
    await page.getByRole('button', { name: 'Add route' }).click()
    await storedIs(() => (storedValue(id, 'pick', 'routes') as Array<{ title: string }>).map((b) => b.title), ['route1', 'route2'], 'routes')
  })
})

describe("a webhook's reply body", () => {
  test('a field added in the panel: the body is stored as a JSON object', async () => {
    await openBlock('hook')
    // The Response Body field (the webhook's Input Format has an Add field of its own): the innermost box holding both.
    const body = page.locator('aside div', { has: page.getByText('Response Body', { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Add field' }) }).last()
    await body.getByRole('button', { name: 'Add field' }).click()
    const name = body.locator('input[placeholder="Name"]').last()
    await name.fill('ok')
    await name.press('Enter')
    const value = body.locator('input[placeholder="Value"]').last()
    await value.fill('yes')
    await value.press('Enter')
    await storedIs(() => storedValue(id, 'hook', 'responseBody'), { ok: 'yes' }, 'body')
  })
  test('no page errors', () => {
    assert.deepEqual(errors, [])
  })
})
