/**
 * The workflow page in a real browser (the test Chrome), as a person uses it: a workflow made over MCP
 * with Response Formats of every kind opens as fields (never raw JSON for a group of fields), and each
 * edit made in the panel is stored in the backend exactly: renamed, added, removed fields any depth,
 * choices, kinds, null, required, descriptions, a field of its own JSON. A rename the server refuses
 * (a later block reads that field) goes back. Later blocks pick nested fields from the value list,
 * and what is stored is the tag. Variables added in the Variables tab are stored by name and type.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, describe, test } from 'node:test'
import { account, CHROME, removeItem, storedValue, storedVariables, WEB, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'
import { NOT_A_GROUP, SCHEMAS } from '../lib/schemas.ts'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core') as typeof import('playwright-core')
type Page = import('playwright-core').Page
type Locator = import('playwright-core').Locator

/** The finder's Response Format: choices, a group in a group, a list of groups, a field of its own JSON, a number. */
const FORMAT = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['Sales', 'Support'] },
    lead: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        address: { type: 'object', properties: { city: { type: 'string' }, zip: { type: 'string', pattern: '^[0-9]{6}$' } }, required: ['city', 'zip'], additionalProperties: false },
      },
      required: ['name', 'address'],
      additionalProperties: false,
    },
    contacts: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, phone: { type: 'string' } }, required: ['name', 'phone'], additionalProperties: false } },
    status: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    notes: { type: 'string' },
    score: { type: 'number', description: '1 to 5' },
  },
  required: ['kind', 'lead', 'contacts', 'status', 'notes', 'score'],
  additionalProperties: false,
}

let a: Account
let id = ''
let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>
let page: Page
const errors: string[] = []
const want = JSON.parse(JSON.stringify(FORMAT))

/** The finder's stored Response Format, parsed. */
/** The finder's Response Format as stored: JSON (an object), never its text. */
const storedFormat = () => {
  const v = storedValue(id, 'finder', 'responseFormat')
  assert.equal(typeof v, 'object', 'stored as JSON, not as text')
  return v
}
/** Waits until the stored value is what it should be (a save takes a moment), then checks it. */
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
/** A field's row by its path of names ("lead address city"; "[entry]" for a list's entries). */
const row = (...path: string[]): Locator => {
  let l = page.locator('[data-format="fields"]')
  for (const p of path) l = l.locator(`[data-field="${p}"]`).first()
  return l
}
/** The row's own line: its name, its kind, its remove button (not those of the fields inside it). */
const head = (r: Locator) => r.locator('xpath=./div[1]')
async function rename(r: Locator, name: string) {
  const input = head(r).locator('input').first()
  await input.fill(name)
  await input.press('Enter')
}
async function kind(r: Locator, label: string) {
  await head(r).locator('[data-slot="select-trigger"]').click()
  await page.locator('[data-slot="select-item"]:visible', { hasText: label }).first().click()
}
async function openBlock(blockId: string) {
  await page.locator(`.react-flow__node[data-id="${blockId}"]`).click()
  await page.waitForTimeout(600)
}

before(async () => {
  a = await account()
  const mcp = mcpClient(a)
  const w = await mcp.call('create_workflow', {
    space_id: a.spaceId,
    title: 'Test: Response Format panel',
    operations: [
      { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'finder' } } },
      { operation_type: 'add', block_id: 'finder', params: { type: 'agent', name: 'Lead finder', inputs: { task: 'Find the lead.', responseFormat: FORMAT }, connections: { source: 'answer' } } },
      { operation_type: 'add', block_id: 'answer', params: { type: 'response', name: 'Answer', inputs: { dataMode: 'structured', builderData: [{ id: 'f1', name: 'who', type: 'string', value: '<leadfinder.lead.name>' }] } } },
      { operation_type: 'add', block_id: 'shaped', params: { type: 'agent', name: 'Shaped', inputs: { task: 'Answer.', responseFormat: SCHEMAS.shaping } } },
      { operation_type: 'add', block_id: 'listy', params: { type: 'agent', name: 'Listy', inputs: { task: 'Answer.', responseFormat: SCHEMAS.lists } } },
      { operation_type: 'add', block_id: 'notgroup', params: { type: 'agent', name: 'Not a group', inputs: { task: 'Answer.', responseFormat: NOT_A_GROUP } } },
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
  await page.locator('.react-flow__node[data-id="finder"]').waitFor({ timeout: 20_000 })
})
after(async () => {
  await page?.context().close()
  await browser?.close()
  if (id) removeItem(id)
})

describe('a Response Format opens as fields', () => {
  test('the card names its fields', async () => {
    const card = await page.locator('.react-flow__node[data-id="finder"]').innerText()
    assert.ok(card.includes('kind, lead, contacts, status, notes, score'), card)
  })
  test('choices, a group in a group, a list of groups and a field of its own JSON: all as fields, nothing raw', async () => {
    await openBlock('finder')
    assert.equal(await page.locator('[data-format="json"]').count(), 0)
    for (const p of [['kind'], ['lead'], ['lead', 'name'], ['lead', 'address'], ['lead', 'address', 'city'], ['lead', 'address', 'zip'], ['contacts'], ['contacts', '[entry]'], ['contacts', '[entry]', 'phone'], ['status'], ['notes'], ['score']])
      assert.equal(await row(...p).count(), 1, `row ${p.join(' › ')}`)
    assert.deepEqual(await row('kind').locator('[data-choices] > span').allInnerTexts(), ['Sales', 'Support'])
    assert.ok((await row('lead', 'address', 'zip').innerText()).includes('pattern ^[0-9]{6}$'), 'the extra keyword is shown')
    assert.ok((await row('status').locator('textarea').inputValue()).includes('"anyOf"'))
  })
  test('opening it changes nothing that is stored', async () => {
    await page.waitForTimeout(800)
    assert.deepEqual(storedFormat(), FORMAT)
  })
  test("$ref, anyOf, const are fields of their own JSON among fields; lists of lists are fields too", async () => {
    await openBlock('shaped')
    assert.equal(await page.locator('[data-format="fields"]').count(), 1)
    assert.equal(await row('total').locator('textarea').count(), 1)
    assert.equal(await row('label').locator('textarea').count(), 0)
    await openBlock('listy')
    assert.equal(await row('matrix', '[entry]', '[entry]').count(), 1)
    assert.equal(await page.locator('[data-format="json"]').count(), 0)
  })
  test('a top that is not a group of fields shows its JSON and says why', async () => {
    await openBlock('notgroup')
    assert.equal(await page.locator('[data-format="json"]').count(), 1)
    assert.ok((await page.locator('[data-format="json"]').innerText()).includes('group of fields'))
    assert.deepEqual(storedValue(id, 'notgroup', 'responseFormat'), NOT_A_GROUP)
  })
})

describe('each edit in the panel is stored exactly', () => {
  before(async () => openBlock('finder'))
  test('rename a field two groups down', async () => {
    await rename(row('lead', 'address', 'city'), 'town')
    const addr = want.properties.lead.properties.address
    addr.properties = { town: addr.properties.city, zip: addr.properties.zip }
    addr.required = ['town', 'zip']
    await storedIs(storedFormat, want, 'renamed')
  })
  test('add a choice and remove one', async () => {
    const input = page.getByLabel('Choices of kind')
    await input.fill('Partner')
    await input.press('Enter')
    want.properties.kind.enum = ['Sales', 'Support', 'Partner']
    await storedIs(storedFormat, want, 'choice added')
    await page.getByRole('button', { name: 'Remove choice Support' }).click()
    want.properties.kind.enum = ['Sales', 'Partner']
    await storedIs(storedFormat, want, 'choice removed')
  })
  test('a description on a field inside a group', async () => {
    const d = row('lead', 'name').locator('xpath=./input[1]')
    await d.fill('Full name')
    await d.press('Enter')
    want.properties.lead.properties.name.description = 'Full name'
    await storedIs(storedFormat, want, 'description')
  })
  test('may be empty, then not required', async () => {
    await page.getByRole('checkbox', { name: 'notes can be empty' }).click()
    want.properties.notes.type = ['string', 'null']
    await storedIs(storedFormat, want, 'nullable')
    await page.getByRole('checkbox', { name: 'notes is required' }).click()
    want.required = want.required.filter((n: string) => n !== 'notes')
    await storedIs(storedFormat, want, 'not required')
  })
  test('a number becomes a whole number', async () => {
    await kind(row('score'), 'Whole number')
    want.properties.score = { type: 'integer', description: '1 to 5' }
    await storedIs(storedFormat, want, 'kind')
  })
  test("a field added inside a list's entries", async () => {
    await row('contacts', '[entry]').getByRole('button', { name: 'Add a field inside' }).last().click()
    await rename(row('contacts', '[entry]', '[new]'), 'email')
    want.properties.contacts.items.properties.email = { type: 'string' }
    want.properties.contacts.items.required = ['name', 'phone', 'email']
    await storedIs(storedFormat, want, 'entry field')
  })
  test('text becomes a group of fields with a field inside', async () => {
    await kind(row('notes'), 'Group of fields')
    want.properties.notes = { type: ['object', 'null'], properties: {}, required: [], additionalProperties: false }
    await storedIs(storedFormat, want, 'group')
    await row('notes').getByRole('button', { name: 'Add a field inside' }).click()
    await rename(row('notes', '[new]'), 'summary')
    want.properties.notes = { type: ['object', 'null'], properties: { summary: { type: 'string' } }, required: ['summary'], additionalProperties: false }
    await storedIs(storedFormat, want, 'group field')
  })
  test('a field of its own JSON edited as JSON', async () => {
    const t = row('status').locator('textarea')
    await t.fill('{ "anyOf": [{ "type": "string", "enum": ["open", "closed"] }, { "type": "null" }] }')
    await t.blur()
    want.properties.status = { anyOf: [{ type: 'string', enum: ['open', 'closed'] }, { type: 'null' }] }
    await storedIs(storedFormat, want, 'json field')
  })
  test('a new field at the top with choices, then a field removed', async () => {
    await page.locator('[data-format="fields"] > div > button', { hasText: 'Add field' }).last().click()
    await rename(row('[new]'), 'priority')
    await kind(row('priority'), 'Whole number')
    for (const n of ['1', '2', '3']) {
      await page.getByLabel('Choices of priority').fill(n)
      await page.getByLabel('Choices of priority').press('Enter')
    }
    want.properties.priority = { type: 'integer', enum: [1, 2, 3] }
    want.required = [...want.required, 'priority']
    await storedIs(storedFormat, want, 'new field')
    await page.getByRole('button', { name: 'Remove zip' }).click()
    delete want.properties.lead.properties.address.properties.zip
    want.properties.lead.properties.address.required = ['town']
    await storedIs(storedFormat, want, 'removed')
  })
  test('a rename the server refuses (a later block reads the field) is not stored and goes back', async () => {
    await rename(row('lead', 'name'), 'fullname')
    await page.waitForTimeout(2500)
    assert.deepEqual(storedFormat(), want)
    assert.equal(await head(row('lead', 'name')).locator('input').first().inputValue(), 'name')
  })
  test('the card shows the fields as stored', async () => {
    const card = await page.locator('.react-flow__node[data-id="finder"]').innerText()
    assert.ok(card.includes('kind, lead, contacts, status, notes, score, priority'), card)
  })
})

describe('later blocks pick nested fields', () => {
  test('the value list offers fields inside groups; the one picked is stored as its tag', async () => {
    await openBlock('answer')
    await page.getByRole('button', { name: 'Add field' }).last().click()
    await page.waitForTimeout(500)
    await page.getByRole('button', { name: 'Insert a value from an earlier block' }).last().click()
    const list = page.locator('[data-slot="command-list"]')
    await list.waitFor()
    const shown = await list.innerText()
    for (const f of ['lead › address › town', 'lead › name', 'contacts', 'notes › summary', 'priority']) assert.ok(shown.includes(f), `${f} in the list:\n${shown}`)
    await list.getByText('lead › address › town', { exact: true }).click()
    await page.keyboard.press('Tab')
    await storedIs(() => (storedValue(id, 'answer', 'builderData') as Array<{ value: string }>).at(-1)?.value, '<leadfinder.lead.address.town>', 'picked')
    const chips = await page.locator('.wf-value').allInnerTexts()
    assert.ok(chips.some((c) => c.includes('Lead finder › lead › address › town')), chips.join(' | '))
  })
})

describe('what a run gave an Agent', () => {
  test("its Response Format reads as the editor's fields, not as the schema's parts", async () => {
    const mcp = mcpClient(a)
    const format = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        score: { type: 'integer', enum: [1, 2, 3], description: '1 to 3' },
        address: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'score', 'address', 'tags'],
      additionalProperties: false,
    }
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: a run input',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'tiny' } } },
        { operation_type: 'add', block_id: 'tiny', params: { type: 'agent', name: 'Tiny', inputs: { task: 'Use no tools. Answer: name Ana, score 2, city Pune, tags a and b.', responseFormat: format } } },
      ],
    })
    try {
      const run = await mcp.runToEnd(w.item_id)
      assert.equal(run.status, 'done', run.error)
      await page.goto(`${WEB}/s/${a.spaceId}/${w.item_id}`, { waitUntil: 'load' })
      await page.locator('.react-flow__node[data-id="tiny"]').waitFor({ timeout: 20_000 })
      await openBlock('tiny')
      const given = page.locator('[data-field-view="score"]')
      await given.waitFor()
      const text = await given.innerText()
      assert.ok(text.includes('Whole number') && text.includes('1 to 3') && text.includes('1') && text.includes('3'), text)
      assert.equal(await page.locator('[data-field-view="address"] [data-field-view="city"]').count(), 1)
      assert.ok((await page.locator('[data-field-view="tags"]').innerText()).includes('Each entry'))
      const panel = await page.locator('aside').last().innerText()
      for (const raw of ['Additional Proper', 'Properties', '1 fields']) assert.ok(!panel.includes(raw), `"${raw}" shown:\n${panel}`)
    } finally {
      removeItem(w.item_id)
      // Back to the workflow the other tests use.
      await page.goto(`${WEB}/s/${a.spaceId}/${id}`, { waitUntil: 'load' })
      await page.locator('.react-flow__node[data-id="finder"]').waitFor({ timeout: 20_000 })
    }
  })
})

describe('variables from the Variables tab', () => {
  test('added, named and typed in the panel: stored by that name and type', async () => {
    await page.getByRole('button', { name: /^variables$/i }).first().click()
    await page.getByRole('button', { name: 'Add variable' }).click()
    const name = page.locator('input[placeholder="Name"]').last()
    await name.fill('min score')
    await name.press('Enter')
    await storedIs(() => Object.keys(storedVariables(id)), ['min score'], 'variable name')
    await page.locator('fieldset [data-slot="select-trigger"]').last().click()
    await page.locator('[data-slot="select-item"]:visible', { hasText: 'Number' }).first().click()
    const value = page.locator('input[placeholder="Value"]').last()
    await value.fill('4')
    await value.press('Enter')
    await storedIs(() => { const v = storedVariables(id)['min score']; return v && { type: v.type, value: v.value } }, { type: 'number', value: '4' }, 'variable typed')
  })
  test('no page errors', () => {
    assert.deepEqual(errors, [])
  })
})
