/**
 * Real runs of the workflow Agent (on pi, as AgentRun runs an agent node), on the local server, in the scratch space:
 * - it does its task with its tools first (here: adds a record to a database it was given), and only then
 *   gives its final answer, in the Response Format: nested groups, choices, a list of groups, a null;
 * - that answer's fields reach later blocks exactly, nested ones by their path: a Condition branches on one,
 *   a Response returns them.
 * Each run is checked against the facts given in its input and against what is stored.
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { account, removeItem, type Account } from '../lib/env.ts'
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

const FORMAT = {
  type: 'object',
  properties: {
    lead: {
      type: 'object',
      properties: {
        name: { type: 'string', description: "The person's full name" },
        company: { type: 'string' },
        address: { type: 'object', properties: { city: { type: 'string' }, country: { type: 'string' } }, required: ['city', 'country'], additionalProperties: false },
      },
      required: ['name', 'company', 'address'],
      additionalProperties: false,
    },
    kind: { type: 'string', enum: ['Sales', 'Support', 'Other'] },
    score: { type: 'integer', enum: [1, 2, 3, 4, 5], description: 'As the input states it' },
    contacts: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } }, required: ['name', 'email'], additionalProperties: false } },
    phone: { type: ['string', 'null'], description: 'null when the input gives none' },
    record_id: { type: 'string', description: 'The id of the record you added' },
  },
  required: ['lead', 'kind', 'score', 'contacts', 'phone', 'record_id'],
  additionalProperties: false,
}

const EMAIL = `From: Ana Ruiz <ana@northwind.example>
Company: Northwind, based in Pune, India.
We want to buy 50 seats by Friday; budget approved. Score: 5.
Please also copy my colleague Ravi Shah (ravi@northwind.example).
No phone number given.`

describe('an Agent with a nested Response Format, in a run', () => {
  let run: Awaited<ReturnType<ReturnType<typeof mcpClient>['runToEnd']>>
  let dbId = ''
  let reader: Record<string, any> = {}
  before(async () => {
    const db = await mcp.call('create_database', { space_id: a.spaceId, title: 'Leads (test)', tables: [{ name: 'Leads', fields: [{ name: 'Name', type: 'text' }, { name: 'Company', type: 'text' }, { name: 'City', type: 'text' }, { name: 'Score', type: 'number' }] }] })
    dbId = db.item_id
    made.push(dbId)
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: lead intake (nested answer)',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { inputs: { inputFormat: [{ name: 'email', type: 'string' }] }, connections: { source: 'reader' } } },
        {
          operation_type: 'add',
          block_id: 'reader',
          params: {
            type: 'agent',
            name: 'Lead reader',
            inputs: { task: 'Read the email in the input. Add the lead as one record to the Leads table of the Leads (test) database (Name, Company, City, Score). Then answer.', responseFormat: FORMAT, artifacts: [{ action: 'update', itemId: dbId }] },
            connections: { source: 'hot' },
          },
        },
        { operation_type: 'add', block_id: 'hot', params: { type: 'condition', name: 'Hot', inputs: { conditions: [{ title: 'if', value: '<leadreader.score> >= 4' }, { title: 'else', value: '' }] }, connections: { if: 'yes', else: 'no' } } },
        {
          operation_type: 'add',
          block_id: 'yes',
          params: {
            type: 'response',
            name: 'Yes',
            inputs: {
              dataMode: 'structured',
              builderData: [
                { id: 'a', name: 'city', type: 'string', value: '<leadreader.lead.address.city>' },
                { id: 'b', name: 'company', type: 'string', value: '<leadreader.lead.company>' },
                { id: 'c', name: 'kind', type: 'string', value: '<leadreader.kind>' },
                { id: 'd', name: 'contacts', type: 'array', value: '<leadreader.contacts>' },
                { id: 'e', name: 'first_contact', type: 'string', value: '<leadreader.contacts[0].email>' },
              ],
            },
          },
        },
        { operation_type: 'add', block_id: 'no', params: { type: 'response', name: 'No', inputs: { dataMode: 'structured', builderData: [{ id: 'a', name: 'score', type: 'number', value: '<leadreader.score>' }] } } },
      ],
    })
    made.push(w.item_id)
    run = await mcp.runToEnd(w.item_id, { workflow_input: { email: EMAIL } })
    reader = run.blocks.find((b) => b.id === 'reader')?.output ?? {}
  })

  test('the run finishes', () => {
    assert.equal(run.status, 'done', run.error ?? JSON.stringify(run.blocks.map((b) => [b.id, b.status, b.error])))
  })
  test('the answer is in the Response Format, every field filled from the input', () => {
    assert.equal(reader._responseFormatWarning, undefined, `the answer was not JSON: ${reader.content}`)
    assert.equal(reader.lead?.name, 'Ana Ruiz')
    assert.equal(reader.lead?.company, 'Northwind')
    assert.equal(reader.lead?.address?.city, 'Pune')
    assert.equal(reader.lead?.address?.country, 'India')
    assert.equal(reader.kind, 'Sales')
    assert.equal(reader.score, 5)
    assert.equal(reader.phone, null)
    assert.ok(reader.contacts.some((c: { name: string; email: string }) => c.email === 'ravi@northwind.example' && c.name === 'Ravi Shah'), JSON.stringify(reader.contacts))
  })
  test('it did its task with its tools before answering: the record is stored, and its answer names it', async () => {
    const calls: Array<{ name: string; endTime: string; error?: string }> = reader.toolCalls?.list ?? []
    assert.ok(calls.some((c) => c.name === 'add_records' && !c.error), calls.map((c) => c.name).join(', '))
    const answeredAt = Date.parse(reader.providerTiming.endTime)
    assert.ok(calls.every((c) => Date.parse(c.endTime) <= answeredAt), 'every tool call ended before the answer')
    const records = await mcp.call('list_records', { item_id: dbId, table: 'Leads' })
    const rows: Array<Record<string, unknown>> = records.records
    const ana = rows.find((r) => r.Name === 'Ana Ruiz')!
    assert.ok(ana, JSON.stringify(rows))
    assert.equal(ana.Company, 'Northwind')
    assert.equal(ana.City, 'Pune')
    assert.equal(Number(ana.Score), 5)
    assert.equal(reader.record_id, ana.id)
    assert.ok(reader.artifacts.some((x: { id: string; created: boolean }) => x.id === dbId && !x.created), JSON.stringify(reader.artifacts))
  })
  test('later blocks read its fields, nested ones by their path', () => {
    const hot = run.blocks.find((b) => b.id === 'hot')!.output!
    assert.equal(hot.selectedPath.blockId, 'yes')
    const yes = run.blocks.find((b) => b.id === 'yes')!.output!.data
    assert.equal(yes.city, reader.lead.address.city)
    assert.equal(yes.company, reader.lead.company)
    assert.equal(yes.kind, reader.kind)
    assert.deepEqual(yes.contacts, reader.contacts)
    assert.equal(yes.first_contact, reader.contacts[0].email)
    assert.equal(run.blocks.find((b) => b.id === 'no')!.status, 'skipped')
  })
})
