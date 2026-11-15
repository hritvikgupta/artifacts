/**
 * The server, through its MCP tools as an outside agent uses them, and its database as it is stored:
 * - a Response Format of any shape is stored as JSON (given as an object or as its text) and read back the same;
 * - every JSON field (Response data, a webhook's reply, a Condition's branches, a Router's routes) is stored as JSON,
 *   text that is not JSON is refused, and a run fills a string that is one tag with that value, typed;
 * - its fields, a group's own fields any depth, are outputs later blocks read (<agent.lead.address.city>),
 *   listed by read_workflow and get_block_upstream_references;
 * - a tag down a path the schema does not declare is refused when saved, with the fields that exist there;
 * - workflow variables of every type are stored as given and read typed in a run, a path into an object one too;
 * - a run (no model) carries nested values between blocks: a Response block reading nested fields and variables.
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { outputPaths, outputsOf, undeclaredPath } from '../../../shared/workflow-blocks/index.ts'
import { account, removeItem, stored, storedValue, storedVariables, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'
import { SCHEMAS } from '../lib/schemas.ts'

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

const agentBlock = (format: unknown) => ({ type: 'agent', subBlocks: { responseFormat: { id: 'responseFormat', type: 'code', value: typeof format === 'string' ? format : JSON.stringify(format, null, 2) } } }) as never

describe('outputs of an Agent with a Response Format (shared/workflow-blocks)', () => {
  test('every field, and every field inside a group, any depth, is an output path', () => {
    const paths = outputPaths(outputsOf(agentBlock(SCHEMAS.deep))).map((p) => `${p.path}:${p.output.type}`)
    for (const want of ['lead:json', 'lead.name:string', 'lead.address:json', 'lead.address.city:string', 'lead.address.geo:json', 'lead.address.geo.lat:number', 'lead.address.geo.zone:json', 'lead.address.geo.zone.code:string', 'lead.address.geo.zone.tier:number', 'ok:boolean', 'artifacts:array'])
      assert.ok(paths.includes(want), `${want} in ${paths.join(', ')}`)
  })
  test('a field that may be null has its own type; a field of its own JSON (anyOf, $ref) is json', () => {
    const o = outputsOf(agentBlock(SCHEMAS.nullsAndExtras))
    assert.equal(o.age.type, 'number')
    assert.equal(o.phone.type, 'string')
    const s = outputsOf(agentBlock(SCHEMAS.shaping))
    assert.equal(s.status.type, 'json')
    assert.equal(s.total.type, 'json')
  })
  test('the wrapper { name, schema, strict } gives the same outputs as the schema alone', () => {
    assert.deepEqual(Object.keys(outputsOf(agentBlock(SCHEMAS.wrapped))), Object.keys(outputsOf(agentBlock((SCHEMAS.wrapped as { schema: unknown }).schema))))
  })
  test('a path is checked name by name, as deep as the schema declares', () => {
    const o = outputsOf(agentBlock(SCHEMAS.deep))
    assert.equal(undeclaredPath(o, 'lead.address.geo.zone.code'), null)
    assert.deepEqual(undeclaredPath(o, 'lead.address.zip'), { at: 'lead.address.zip', known: ['city', 'geo'] })
    assert.deepEqual(undeclaredPath(o, 'lead.adress.city'), { at: 'lead.adress', known: ['name', 'address'] })
    // Inside a list, or a group with no fields of its own, any path reads.
    const l = outputsOf(agentBlock(SCHEMAS.lists))
    assert.equal(undeclaredPath(l, 'contacts[0].name'), null)
    assert.equal(undeclaredPath(outputsOf(agentBlock(SCHEMAS.openAndBare)), 'meta.anything.at.all'), null)
  })
})

describe('stored through MCP as given', () => {
  test('every schema: create_workflow and edit_workflow store it as given, and read_workflow reads it back the same', async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: formats stored as given',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'agent' } } },
        { operation_type: 'add', block_id: 'agent', params: { type: 'agent', name: 'Agent', inputs: { task: 'Answer.', responseFormat: SCHEMAS.flat } } },
      ],
    })
    made.push(w.item_id)
    for (const [name, schema] of Object.entries(SCHEMAS)) {
      // Given as an object, and as its text: stored as JSON either way, key for key in the order written.
      await mcp.call('edit_workflow', { item_id: w.item_id, operations: [{ operation_type: 'edit', block_id: 'agent', params: { inputs: { responseFormat: schema } } }] })
      assert.equal(JSON.stringify(storedValue(w.item_id, 'agent', 'responseFormat')), JSON.stringify(schema), `${name} as an object`)
      await mcp.call('edit_workflow', { item_id: w.item_id, operations: [{ operation_type: 'edit', block_id: 'agent', params: { inputs: { responseFormat: JSON.stringify(schema, null, 2) } } }] })
      assert.equal(JSON.stringify(storedValue(w.item_id, 'agent', 'responseFormat')), JSON.stringify(schema), `${name} as text`)
      const read = await mcp.call('read_workflow', { item_id: w.item_id })
      const agent = read.blocks.find((b: { id: string }) => b.id === 'agent')
      assert.deepEqual(agent.inputs.responseFormat, schema, `${name} read back`)
    }
  })
})

describe('every JSON field is stored as JSON', () => {
  let id = ''
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: JSON fields',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { inputs: { inputFormat: [{ name: 'count', type: 'number', value: 7 }, { name: 'who', type: 'string', value: 'Asha' }] }, connections: { source: 'check' } } },
        { operation_type: 'add', block_id: 'check', params: { type: 'condition', name: 'Check', inputs: { conditions: JSON.stringify([{ title: 'if', value: '<start.count> > 5' }, { title: 'else', value: '' }]) }, connections: { if: 'answer' } } },
        // As it was written before: a tag where a value goes (typed), a tag that is the whole string, and one inside text.
        { operation_type: 'add', block_id: 'answer', params: { type: 'response', name: 'Answer', inputs: { dataMode: 'json', data: '{"n": <start.count>, "who": "<start.who>", "line": "Hello <start.who>", "missing": "<nothere.x>"}' } } },
        { operation_type: 'add', block_id: 'hook', params: { type: 'generic_webhook', name: 'Hook', inputs: { responseMode: 'custom', responseBody: '{"ok": true}' } } },
      ],
    })
    id = w.item_id
    made.push(id)
  })
  test('stored as JSON values, not as text of JSON', () => {
    const branches = storedValue(id, 'check', 'conditions') as Array<{ id: string; title: string; value: string }>
    assert.ok(Array.isArray(branches), 'conditions are a list')
    assert.deepEqual(branches.map((b) => [b.id, b.title, b.value]), [['check-if', 'if', '<start.count> > 5'], ['check-else', 'else', '']])
    assert.deepEqual(storedValue(id, 'answer', 'data'), { n: '<start.count>', who: '<start.who>', line: 'Hello <start.who>', missing: '<nothere.x>' })
    assert.deepEqual(storedValue(id, 'hook', 'responseBody'), { ok: true })
  })
  test('a new Router starts with its routes as a list', async () => {
    await mcp.call('edit_workflow', { item_id: id, operations: [{ operation_type: 'add', block_id: 'pick', params: { type: 'router_v2', name: 'Pick' } }] })
    assert.ok(Array.isArray(storedValue(id, 'pick', 'routes')))
  })
  test('text that is not JSON is refused, naming the field; nothing is saved', async () => {
    await assert.rejects(
      mcp.call('edit_workflow', { item_id: id, operations: [{ operation_type: 'edit', block_id: 'answer', params: { inputs: { data: '{"n": 1,' } } }] }),
      (e: Error) => e.message.includes('"Response Data" of "Answer" is not JSON'),
    )
    assert.deepEqual((storedValue(id, 'answer', 'data') as { n: string }).n, '<start.count>')
  })
  test('a run fills a string that is one tag with the value as it is (a number stays a number), a tag inside text as text', async () => {
    const run = await mcp.runToEnd(id)
    assert.equal(run.status, 'done', run.error)
    assert.deepEqual(run.blocks.find((b) => b.id === 'answer')!.output!.data, { n: 7, who: 'Asha', line: 'Hello Asha', missing: '<nothere.x>' })
  })
})

describe('nested fields between blocks', () => {
  let id = ''
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: nested fields',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'finder' } } },
        { operation_type: 'add', block_id: 'finder', params: { type: 'agent', name: 'Lead finder', inputs: { task: 'Find the lead.', responseFormat: SCHEMAS.deep }, connections: { source: 'answer' } } },
        { operation_type: 'add', block_id: 'answer', params: { type: 'response', name: 'Answer', inputs: { dataMode: 'structured', builderData: [{ id: 'f1', name: 'city', type: 'string', value: '<leadfinder.lead.address.city>' }, { id: 'f2', name: 'code', type: 'string', value: '<leadfinder.lead.address.geo.zone.code>' }] } } },
      ],
    })
    id = w.item_id
    made.push(id)
  })
  test('read_workflow lists each nested field as its tag', async () => {
    const read = await mcp.call('read_workflow', { item_id: id })
    const outputs: string[] = read.blocks.find((b: { id: string }) => b.id === 'finder').outputs
    for (const tag of ['<leadfinder.lead.address.city>: string', '<leadfinder.lead.address.geo.zone.tier>: number', '<leadfinder.ok>: boolean']) assert.ok(outputs.includes(tag), `${tag} in ${outputs.join(', ')}`)
  })
  test('get_block_upstream_references offers the nested fields to the block after', async () => {
    const r = await mcp.call('get_block_upstream_references', { item_id: id, block_ids: ['answer'] })
    const tags = JSON.stringify(r)
    assert.ok(tags.includes('<leadfinder.lead.address.geo.zone.code>'), tags.slice(0, 400))
  })
  test('the tags were saved as written', () => {
    const rows = storedValue(id, 'answer', 'builderData') as Array<{ value: string }>
    assert.deepEqual(rows.map((r) => r.value), ['<leadfinder.lead.address.city>', '<leadfinder.lead.address.geo.zone.code>'])
  })
  test('a tag down a path the schema does not declare is refused, naming the fields that are there', async () => {
    await assert.rejects(
      mcp.call('edit_workflow', { item_id: id, operations: [{ operation_type: 'edit', block_id: 'answer', params: { inputs: { builderData: [{ id: 'f1', name: 'zip', type: 'string', value: '<leadfinder.lead.address.zip>' }] } } }] }),
      (e: Error) => e.message.includes('has no output "lead.address.zip"') && e.message.includes('city, geo'),
    )
    // Nothing was saved.
    assert.equal((storedValue(id, 'answer', 'builderData') as Array<{ value: string }>)[0].value, '<leadfinder.lead.address.city>')
  })
})

describe('workflow variables', () => {
  test('every type stored as given; a run reads each typed, and a path into an object variable', async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: variables',
      variables: [
        { operation: 'add', name: 'min score', type: 'number', value: '4' },
        { operation: 'add', name: 'region', type: 'plain', value: 'North' },
        { operation: 'add', name: 'active', type: 'boolean', value: 'true' },
        { operation: 'add', name: 'profile', type: 'object', value: { city: 'Pune', team: { lead: 'Asha' } } },
        { operation: 'add', name: 'tiers', type: 'array', value: [1, 2, 3] },
      ],
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'answer' } } },
        {
          operation_type: 'add',
          block_id: 'answer',
          params: {
            type: 'response',
            name: 'Answer',
            inputs: {
              dataMode: 'structured',
              builderData: [
                { id: 'a', name: 'min', type: 'number', value: '<variable.minscore>' },
                { id: 'b', name: 'region', type: 'string', value: '<variable.region>' },
                { id: 'c', name: 'active', type: 'boolean', value: '<variable.active>' },
                { id: 'd', name: 'city', type: 'string', value: '<variable.profile.city>' },
                { id: 'e', name: 'lead', type: 'string', value: '<variable.profile.team.lead>' },
                { id: 'f', name: 'tiers', type: 'array', value: '<variable.tiers>' },
              ],
            },
          },
        },
      ],
    })
    made.push(w.item_id)
    const vars = storedVariables(w.item_id)
    assert.deepEqual(Object.keys(vars).sort(), ['active', 'min score', 'profile', 'region', 'tiers'])
    assert.equal(vars['min score'].type, 'number')
    assert.equal(vars.profile.type, 'object')
    const run = await mcp.runToEnd(w.item_id)
    assert.equal(run.status, 'done', run.error)
    assert.deepEqual(run.blocks.find((b) => b.id === 'answer')!.output!.data, { min: 4, region: 'North', active: true, city: 'Pune', lead: 'Asha', tiers: [1, 2, 3] })
  })
  test('a variable edited over MCP keeps its name and takes the new type and value', async () => {
    const w = await mcp.call('create_workflow', { space_id: a.spaceId, title: 'Test: variable edit', variables: [{ operation: 'add', name: 'limit', type: 'plain', value: '10' }], operations: [] })
    made.push(w.item_id)
    await mcp.call('edit_workflow', { item_id: w.item_id, variables: [{ operation: 'edit', name: 'limit', type: 'number', value: 25 }], operations: [] })
    const v = storedVariables(w.item_id).limit
    assert.equal(v.type, 'number')
    assert.equal(Number(v.value), 25)
    assert.ok(stored(w.item_id))
  })
})
