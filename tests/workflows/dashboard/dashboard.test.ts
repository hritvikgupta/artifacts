/**
 * A real run in which the workflow Agent builds artifacts: a sheet with the figures it is given and a
 * dashboard on that sheet. Its final answer, given after both are made and checked, is a nested Response
 * Format naming them; a later block reads the dashboard's link by its path. Checked against what is stored:
 * both items exist in the space, the dashboard's chart reads the sheet and shows every region, the total is right.
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { account, removeItem, stored, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'

let a: Account
let mcp: ReturnType<typeof mcpClient>
const made: string[] = []
before(async () => {
  a = await account()
  mcp = mcpClient(a)
})
after(() => {
  for (const id of made) removeItem(id)
})

const SALES = [
  ['North', 120],
  ['South', 250],
  ['East', 175],
  ['West', 90],
] as const
const TOTAL = SALES.reduce((n, [, v]) => n + v, 0)

const FORMAT = {
  type: 'object',
  properties: {
    sheet: { type: 'object', properties: { item_id: { type: 'string' }, title: { type: 'string' } }, required: ['item_id', 'title'], additionalProperties: false },
    dashboard: {
      type: 'object',
      properties: { item_id: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' }, charts: { type: 'integer', description: 'How many chart tiles it has' } },
      required: ['item_id', 'title', 'url', 'charts'],
      additionalProperties: false,
    },
    total: { type: 'number', description: 'The sum of all sales' },
    top_region: { type: 'string', enum: ['North', 'South', 'East', 'West'] },
  },
  required: ['sheet', 'dashboard', 'total', 'top_region'],
  additionalProperties: false,
}

describe('an Agent builds a sheet and a dashboard, then answers', () => {
  let run: Awaited<ReturnType<ReturnType<typeof mcpClient>['runToEnd']>>
  let builder: Record<string, any> = {}
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: sheet and dashboard',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'builder' } } },
        {
          operation_type: 'add',
          block_id: 'builder',
          params: {
            type: 'agent',
            name: 'Builder',
            inputs: {
              task: `Make a sheet titled "Sales by region (test)" with a header row Region, Sales and these rows: ${SALES.map(([r, v]) => `${r} ${v}`).join(', ')}. Then make a dashboard titled "Sales dashboard (test)" on that sheet with a bar chart of Sales by Region. Check both, then answer.`,
              responseFormat: FORMAT,
              artifacts: [{ action: 'create', kind: 'sheet' }, { action: 'create', kind: 'dashboard' }],
            },
            connections: { source: 'answer' },
          },
        },
        { operation_type: 'add', block_id: 'answer', params: { type: 'response', name: 'Answer', inputs: { dataMode: 'structured', builderData: [{ id: 'a', name: 'link', type: 'string', value: '<builder.dashboard.url>' }, { id: 'b', name: 'total', type: 'number', value: '<builder.total>' }] } } },
      ],
    })
    made.push(w.item_id)
    run = await mcp.runToEnd(w.item_id)
    builder = run.blocks.find((b) => b.id === 'builder')?.output ?? {}
    for (const x of builder.artifacts ?? []) if (x.created) made.push(x.id)
  })

  test('the run finishes', () => {
    assert.equal(run.status, 'done', run.error ?? JSON.stringify(run.blocks.map((b) => [b.id, b.status, b.error])))
  })
  test('both items were made in the space, and its answer names them', () => {
    assert.equal(builder._responseFormatWarning, undefined, `the answer was not JSON: ${builder.content}`)
    const sheet = stored(builder.sheet.item_id)
    const dash = stored(builder.dashboard.item_id)
    assert.equal(sheet?.type, 'sheet')
    assert.equal(dash?.type, 'dashboard')
    assert.equal(sheet?.space_id, a.spaceId)
    assert.equal(dash?.space_id, a.spaceId)
    assert.equal(builder.sheet.title, sheet?.title)
    assert.equal(builder.dashboard.title, dash?.title)
    assert.ok(String(builder.dashboard.url).includes(builder.dashboard.item_id), builder.dashboard.url)
    const listed = new Set((builder.artifacts ?? []).filter((x: { created: boolean }) => x.created).map((x: { id: string }) => x.id))
    assert.ok(listed.has(builder.sheet.item_id) && listed.has(builder.dashboard.item_id), JSON.stringify(builder.artifacts))
  })
  test("the dashboard's chart reads the sheet and shows every region", async () => {
    const d = await mcp.call('read_dashboard', { item_id: builder.dashboard.item_id })
    const charts = d.tiles.filter((t: { shows?: { points?: number } }) => t.shows?.points !== undefined)
    assert.ok(charts.length >= 1, JSON.stringify(d.tiles))
    assert.equal(builder.dashboard.charts, charts.length)
    assert.ok(charts.some((t: { shows: { points: number } }) => t.shows.points === SALES.length), JSON.stringify(charts.map((t: { shows: unknown }) => t.shows)))
    assert.deepEqual(d.checks ?? [], [])
  })
  test('its figures are right, and a later block reads them by their path', () => {
    assert.equal(builder.total, TOTAL)
    assert.equal(builder.top_region, 'South')
    const answer = run.blocks.find((b) => b.id === 'answer')!.output!.data
    assert.equal(answer.link, builder.dashboard.url)
    assert.equal(answer.total, TOTAL)
  })
  test('it made both before answering', () => {
    const calls: Array<{ name: string; endTime: string; error?: string }> = builder.toolCalls?.list ?? []
    const answeredAt = Date.parse(builder.providerTiming.endTime)
    assert.ok(calls.some((c) => c.name.startsWith('create_sheet') && !c.error), calls.map((c) => c.name).join(', '))
    assert.ok(calls.some((c) => c.name.startsWith('create_dashboard') && !c.error), calls.map((c) => c.name).join(', '))
    assert.ok(calls.every((c) => Date.parse(c.endTime) <= answeredAt))
  })
})
