/**
 * Integrations (server/src/integrations/, Sim's tools copied in), against real services, in a database of its own:
 * - every integration has its tools, its guide and its logo, and no tool's schema asks the agent for the connection;
 * - a public source (Wikipedia) runs with no connection;
 * - Call any API: a secret written {{NAME}} goes out in the request and comes back as {{NAME}}; an unknown one, a
 *   private address and a redirect to one are refused;
 * - AWS: one sign-in for all nine services, checked by AWS itself (a made-up key is refused by AWS); a file the person
 *   cannot open is refused before AWS is called, theirs is read and sent;
 * - a file a tool returns is kept in the space named, or given as text, or said not kept;
 * - an Oracle Database in local Docker (gvenzl/oracle-free), when its image is here: its details tried, then queried;
 * - a PostgreSQL in local Docker: its details tried (the check) and saved sealed (no password in folio.db), then its
 *   tools run with them: the schema read, rows written and queried; the agent's schema of a tool has no connection field;
 * - a host on this machine or its network is refused unless ARTIFACTS_ALLOW_PRIVATE_HOSTS lifts it; a tool of an
 *   integration the caller was not given is refused;
 * - in a workflow: an Agent with a PostgreSQL App block gets the integration_ tools over PostgreSQL only and runs them
 *   (on a scripted model); the chat agent's app_events describes an integration, create_workflow attaches its App
 *   block to an Agent, and an event on it or an unknown app is refused.
 * Docker must answer for the PostgreSQL cases, else they are skipped, saying so.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrations-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { db } = await import('../../../server/src/db.ts')
const { checkConnection, keepFiles, runTool, toolSchema } = await import('../../../server/src/integrations/run.ts')
const { IntegrationStore } = await import('../../../server/src/integrations/store.ts')
const { TOOLS_OF } = await import('../../../server/src/integrations/registry.ts')
const { CREDENTIAL_PARAMS } = await import('../../../server/src/integrations/credentials.ts')
const { INTEGRATIONS } = await import('../../../shared/integrations.ts')
const { CONNECT } = await import('../../../shared/toolkits.ts')
const { createSpace } = await import('../../../server/src/spaces.ts')
const { storeFile } = await import('../../../server/src/assets/images.ts')
const { getUser } = await import('../../../server/src/auth.ts')
const { getItem } = await import('../../../server/src/spaces.ts')
const { Toolkit } = await import('../../../server/src/workflows/agent/tools/Toolkit.ts')
const { ArtifactsServer } = await import('../../../server/src/workflows/agent/tools/ArtifactsServer.ts')
const { workflowData } = await import('../../../server/src/workflows/workflow.ts')
const { attachedApps } = await import('../../../server/src/workflows/runs.ts')
// The scripted model the workflow Agent runs on (no network, no key); its journals go in this test's database.
const { call, runAgent, scriptedModels, submit, toolResults } = await import('../lib/pi.ts')
const models = scriptedModels()
db.prepare("INSERT INTO users (id, email, name, password_hash, color, created_at) VALUES ('u_test', 'test@example.com', 'Test', 'x', '#000000', 1)").run()
db.prepare("INSERT INTO users (id, email, name, password_hash, color, created_at) VALUES ('u_other', 'other@example.com', 'Other', 'x', '#000000', 1)").run()
const user = (id: string) => db.prepare('SELECT id, email, name, color FROM users WHERE id = ?').get(id) as never
const mySpace = createSpace({ user: user('u_test'), agent: null } as never, 'Integrations test (scratch)').id
const otherSpace = createSpace({ user: user('u_other'), agent: null } as never, 'Someone else (scratch)').id

const PG_PORT = 55432
const PASSWORD = 'integration-test-pw'
let container = ''
const docker = (() => {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

before(async () => {
  if (!docker) return
  container = execFileSync('docker', ['run', '-d', '--rm', '-e', `POSTGRES_PASSWORD=${PASSWORD}`, '-p', `${PG_PORT}:5432`, 'postgres:16-alpine'], { encoding: 'utf8' }).trim()
  // Ready when it answers a query.
  for (let i = 0; i < 60; i++) {
    try {
      execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-c', 'SELECT 1'], { stdio: 'ignore' })
      return
    } catch {
      await new Promise((ok) => setTimeout(ok, 1000))
    }
  }
  throw new Error('PostgreSQL in Docker did not start')
})
after(() => {
  models.reset()
  if (container) execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('every integration has its tools, guide and logo; no schema asks the agent for the connection', () => {
  for (const i of INTEGRATIONS) {
    assert.ok(TOOLS_OF[i.id]?.length, `${i.id} has tools`)
    assert.ok(fs.existsSync(new URL(`../../../server/src/guides/integrations/${i.id}.md`, import.meta.url)), `${i.id} has a guide`)
    assert.ok(fs.existsSync(new URL(`../../../web/public/apps/${i.id}.svg`, import.meta.url)), `${i.id} has a logo`)
    const own = new Set([...(CREDENTIAL_PARAMS[i.id] ?? []), ...i.fields.flatMap((f) => f.params ?? [f.id])])
    for (const t of TOOLS_OF[i.id]) {
      const props = Object.keys((toolSchema(t.id).inputSchema as { properties: Record<string, unknown> }).properties)
      const leaked = props.filter((p) => own.has(p) && t.params[p].visibility !== 'user-or-llm' && t.params[p].visibility !== 'llm-only')
      assert.deepEqual(leaked, [], `${t.id} asks the agent for ${leaked.join(', ')}`)
    }
  }
  // An App block names an app or an integration by one id: none may be both (Snowflake was, until Composio's went).
  assert.deepEqual(INTEGRATIONS.filter((i) => CONNECT[i.id]).map((i) => i.id), [])
})

test('a public source runs with no connection: Wikipedia search', async () => {
  const out = await runTool('u_test', 'wikipedia_search', { query: 'PostgreSQL', searchLimit: 3 })
  const results = (out.searchResults ?? out.results) as Array<{ title: string }> | undefined
  assert.ok(Array.isArray(results) && results.length > 0, JSON.stringify(out).slice(0, 300))
  assert.ok(results.some((r) => /PostgreSQL/i.test(r.title)))
})

describe('PostgreSQL with a saved connection', { skip: docker ? false : 'no usable Docker on this machine' }, () => {
  const values = { host: '127.0.0.1', port: PG_PORT, database: 'postgres', username: 'postgres', password: PASSWORD, ssl: 'disabled' }

  test('a host on this machine is refused unless private hosts are allowed', async () => {
    delete process.env.ARTIFACTS_ALLOW_PRIVATE_HOSTS
    await assert.rejects(checkConnection('u_test', 'postgresql', values), /private or reserved address/)
    await assert.rejects(checkConnection('u_test', 'postgresql', { ...values, host: '169.254.169.254' }), /private or reserved address/)
  })

  test('its details are tried, then kept sealed: no password in the database', async () => {
    process.env.ARTIFACTS_ALLOW_PRIVATE_HOSTS = '1'
    await assert.rejects(checkConnection('u_test', 'postgresql', { ...values, password: 'wrong' }), /password authentication failed/)
    await checkConnection('u_test', 'postgresql', values)
    IntegrationStore.save('u_test', 'postgresql', values)
    const row = db.prepare("SELECT sealed FROM integration_connections WHERE user_id = 'u_test'").get() as { sealed: string }
    assert.ok(row.sealed.startsWith('v1.'))
    assert.ok(!row.sealed.includes(PASSWORD) && !row.sealed.includes('127.0.0.1'))
    assert.deepEqual(IntegrationStore.get('u_test', 'postgresql')!.values, values)
  })

  test("its tools run with it; the agent's schema has no connection field", async () => {
    const schema = toolSchema('postgresql_query').inputSchema as { properties: Record<string, unknown>; required?: string[] }
    assert.deepEqual(Object.keys(schema.properties), ['query'])
    // Sim's execute takes SELECT, INSERT, UPDATE, DELETE, WITH, EXPLAIN, ANALYZE and SHOW only: the table is made with psql.
    execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-c', 'CREATE TABLE orders (id int primary key, region text, amount numeric)'], { stdio: 'ignore' })
    await assert.rejects(runTool('u_test', 'postgresql_execute', { query: 'DROP TABLE orders' }), /Only SELECT, INSERT, UPDATE, DELETE/)
    await runTool('u_test', 'postgresql_insert', { table: 'orders', data: { id: 1, region: 'EU', amount: 120.5 } })
    await runTool('u_test', 'postgresql_insert', { table: 'orders', data: { id: 2, region: 'US', amount: 80 } })
    const q = await runTool('u_test', 'postgresql_query', { query: 'SELECT region, amount FROM orders ORDER BY id' })
    assert.equal(q.rowCount, 2)
    assert.deepEqual((q.rows as Array<{ region: string }>).map((r) => r.region), ['EU', 'US'])
    const schemaRead = await runTool('u_test', 'postgresql_introspect', {})
    assert.match(JSON.stringify(schemaRead), /orders/)
  })

  test('a tool of an integration the caller was not given is refused', async () => {
    await assert.rejects(runTool('u_test', 'postgresql_query', { query: 'SELECT 1' }, { only: ['mysql'] }), /not one of this Agent's integrations/)
  })

  test('a workflow Agent with a PostgreSQL App block gets the integration_ tools over it only, and runs them', async () => {
    const actor = { user: getUser('u_test')!, agent: 'Workflow “integrations test”', agentId: null }
    const toolkit = await Toolkit.open({ actor, spaceId: mySpace, artifacts: [], apps: [{ name: 'Orders DB', app: 'postgresql' }] })
    try {
      const names = toolkit.tools.map((t) => t.name)
      for (const n of ['integration_list', 'integration_tool_schemas', 'integration_run']) assert.ok(names.includes(n), `${n} missing: ${names.join(', ')}`)
      assert.ok(!names.some((n) => n.startsWith('composio_')), names.join(', '))
      assert.deepEqual(toolkit.appLines, ['Orders DB (integration postgresql): connected. Its guide: topic "integrations/postgresql".'])
      models.script([
        call('integration_list', {}),
        call('integration_run', { tool: 'postgresql_query', arguments: { query: 'SELECT region FROM orders ORDER BY id' } }),
        call('integration_run', { tool: 'mysql_query', arguments: { query: 'SELECT 1' } }),
        submit({ content: 'EU, US' }),
      ])
      await runAgent({ runId: `run_integrations_${Date.now()}`, tools: toolkit.tools, user: '# Task\nList the regions of the orders.' })
      const results = toolResults(models.asked.at(-1)!.messages)
      const [listed, queried, refused] = results
      assert.equal(listed.name, 'integration_list')
      const integrations = JSON.parse(listed.text).integrations as Array<{ integration: string; connected: unknown }>
      assert.deepEqual(integrations.map((i) => [i.integration, i.connected]), [['postgresql', true]])
      assert.equal(queried.isError, false, queried.text)
      assert.deepEqual((JSON.parse(queried.text).rows as Array<{ region: string }>).map((r) => r.region), ['EU', 'US'])
      assert.equal(refused.isError, true)
      assert.match(refused.text, /not one of this Agent's integrations/)
    } finally {
      await toolkit.close()
    }
  })

  test("the chat agent builds a workflow with an integration's App block; an event on it or an unknown app is refused", async () => {
    const server = await ArtifactsServer.connect({ user: getUser('u_test')!, agent: null } as never)
    try {
      const pg = JSON.parse((await server.call('app_events', { app: 'postgresql' })).text)
      assert.equal(pg.connected, true)
      assert.deepEqual(pg.events, [])
      assert.ok(pg.tools.some((t: { slug: string }) => t.slug === 'postgresql_query'))
      assert.match(pg.note, /integration_run/)
      const wiki = JSON.parse((await server.call('app_events', { app: 'wikipedia' })).text)
      assert.match(wiki.note, /^Wikipedia needs no connection\./)
      await assert.rejects(server.call('app_events', { app: 'nosuch' }), /not a Tool kit app or integration/)
      const made = JSON.parse(
        (
          await server.call('create_workflow', {
            space_id: mySpace,
            title: 'Orders by region (scratch)',
            operations: [
              { operation_type: 'add', block_id: 'sum', params: { type: 'agent', name: 'Sum orders', inputs: { task: 'Sum the orders by region.' } } },
              { operation_type: 'add', block_id: 'orders-db', params: { type: 'app', name: 'Orders DB', inputs: { app: 'postgresql' }, connections: { source: 'sum' } } },
              { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'sum' } } },
            ],
          })
        ).text,
      )
      const d = workflowData(getItem(made.item_id)!)
      const agent = Object.values(d.blocks).find((b) => b.type === 'agent')!
      assert.deepEqual(attachedApps(d, agent.id).map((a) => [a.name, a.app]), [['Orders DB', 'postgresql']])
      const edit = (inputs: Record<string, unknown>) => server.call('edit_workflow', { item_id: made.item_id, operations: [{ operation_type: 'edit', block_id: 'orders-db', params: { inputs } }] })
      await assert.rejects(edit({ event: 'NEW_ROW' }), /PostgreSQL is an integration and has no events/)
      await assert.rejects(edit({ app: 'nosuch' }), /not a Tool kit app or integration/)
    } finally {
      await server.close()
    }
  })
})

describe('Call any API', () => {
  before(() => IntegrationStore.save('u_test', 'http', { secrets: { DEMO_TOKEN: 'sk-demo-123456' } }))

  test('a secret goes out as its value and comes back as {{NAME}}', async () => {
    const out = await runTool('u_test', 'http_request', { url: 'https://postman-echo.com/post', method: 'POST', headers: { Authorization: 'Bearer {{DEMO_TOKEN}}' }, body: { hello: 'world' } })
    const echoed = out.data as { headers: Record<string, string>; json: Record<string, unknown> }
    assert.equal(echoed.headers.authorization, 'Bearer {{DEMO_TOKEN}}')
    assert.deepEqual(echoed.json, { hello: 'world' })
    assert.ok(!JSON.stringify(out).includes('sk-demo-123456'))
  })

  test('an unknown secret, a private address and a redirect to one are refused', async () => {
    delete process.env.ARTIFACTS_ALLOW_PRIVATE_HOSTS
    await assert.rejects(runTool('u_test', 'http_request', { url: 'https://postman-echo.com/get', headers: { 'X-Key': '{{NOPE}}' } }), /no secret named NOPE/)
    await assert.rejects(runTool('u_test', 'http_request', { url: 'http://127.0.0.1:5710/api/integrations' }), /private or reserved address/)
    await assert.rejects(runTool('u_test', 'http_request', { url: 'http://169.254.169.254/latest/meta-data/' }), /private or reserved address/)
    await assert.rejects(runTool('u_test', 'http_request', { url: 'https://postman-echo.com/redirect-to?url=http%3A%2F%2F127.0.0.1%3A5710%2F' }), /may not send to 127\.0\.0\.1:5710/)
  })
})

describe('AWS', () => {
  const fake = { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fake/secret/key/fake/secret/key/fake12345', region: 'us-east-1' }

  test('a key AWS does not know is refused by AWS before it is saved', async () => {
    await assert.rejects(checkConnection('u_test', 's3', fake), /AWS did not accept this key: The security token included in the request is invalid/)
  })

  test('one sign-in for every AWS service: each tool reaches AWS with it', async () => {
    await assert.rejects(runTool('u_test', 'sqs_list_queues', {}), /Amazon SQS is not connected/)
    IntegrationStore.save('u_test', 'aws', fake)
    for (const [tool, args] of [['s3_list_buckets', {}], ['dynamodb_introspect', {}], ['lambda_list_functions', {}], ['sqs_list_queues', {}], ['athena_list_work_groups', {}], ['cloudwatch_list_metrics', {}], ['ses_get_account', {}]] as const)
      await assert.rejects(runTool('u_test', tool, args), /security token included in the request is invalid|Access Key Id you provided does not exist/, tool)
  })

  test("a file the person cannot open is refused before AWS is called; theirs is read and sent", async () => {
    const theirs = storeFile(otherSpace, 'secret.txt', 'text/plain', Buffer.from('not yours'))
    const mine = storeFile(mySpace, 'notes.txt', 'text/plain', Buffer.from('hello'))
    // A bucket no one has: AWS answers about the key, not about where the bucket is.
    const bucket = `artifacts-test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    await assert.rejects(runTool('u_test', 's3_put_object', { bucketName: bucket, objectKey: 'x.txt', file: theirs.url }), /File not found/)
    await assert.rejects(runTool('u_test', 's3_put_object', { bucketName: bucket, objectKey: 'x.txt', file: mine.url }), /Access Key Id you provided does not exist|security token/)
  })
})

test('a file a tool returns is kept in the space named, else given as text, else said not kept', () => {
  const file = { name: 'report.csv', mimeType: 'text/csv', data: Buffer.from('a,b\n1,2\n') }
  const kept = keepFiles({ file, url: 'x' }, mySpace) as { file: { url: string; file_id: string; size: number } }
  assert.match(kept.file.url, /\/api\/uploads\/f_/)
  assert.equal(kept.file.size, 8)
  assert.equal((keepFiles({ file }, undefined) as { file: { text: string } }).file.text, 'a,b\n1,2\n')
  const picture = keepFiles({ file: { name: 'chart.png', mimeType: 'image/png', data: Buffer.alloc(10) } }, undefined) as { file: { kept: boolean } }
  assert.equal(picture.file.kept, false)
})

const ORACLE_IMAGE = 'gvenzl/oracle-free:23-slim-faststart'
const oracleImage = docker && (() => {
  try {
    execFileSync('docker', ['image', 'inspect', ORACLE_IMAGE], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

describe('Oracle Database with a saved connection', { skip: oracleImage ? false : `no ${ORACLE_IMAGE} image on this machine` }, () => {
  const ORACLE_PORT = 51521
  let oracle = ''
  const values = { host: '127.0.0.1', port: ORACLE_PORT, protocol: 'tcp', connectionType: 'serviceName', serviceName: 'FREEPDB1', username: 'artifacts', password: 'Artifacts-test-1' }
  before(async () => {
    oracle = execFileSync('docker', ['run', '-d', '--rm', '-e', 'ORACLE_PASSWORD=Sys-test-1', '-e', 'APP_USER=artifacts', '-e', 'APP_USER_PASSWORD=Artifacts-test-1', '-p', `${ORACLE_PORT}:1521`, ORACLE_IMAGE], { encoding: 'utf8' }).trim()
    for (let i = 0; i < 180; i++) {
      const logs = execFileSync('docker', ['logs', oracle], { encoding: 'utf8' })
      if (logs.includes('DATABASE IS READY TO USE')) return
      await new Promise((ok) => setTimeout(ok, 1000))
    }
    throw new Error('Oracle in Docker did not start')
  })
  after(() => {
    if (oracle) execFileSync('docker', ['rm', '-f', oracle], { stdio: 'ignore' })
  })

  test('its details are tried (a wrong password refused), saved, then its tools run', async () => {
    process.env.ARTIFACTS_ALLOW_PRIVATE_HOSTS = '1'
    await assert.rejects(checkConnection('u_test', 'oracledb', { ...values, password: 'wrong' }))
    await checkConnection('u_test', 'oracledb', values)
    IntegrationStore.save('u_test', 'oracledb', values)
    execFileSync('docker', ['exec', '-i', oracle, 'sqlplus', '-s', 'artifacts/Artifacts-test-1@FREEPDB1'], { input: 'CREATE TABLE orders (id NUMBER PRIMARY KEY, region VARCHAR2(10), amount NUMBER);\nexit\n', encoding: 'utf8' })
    await runTool('u_test', 'oracledb_insert', { table: 'ORDERS', data: { ID: 1, REGION: 'EU', AMOUNT: 120.5 } })
    const q = await runTool('u_test', 'oracledb_query', { query: 'SELECT region, amount FROM orders ORDER BY id' })
    assert.equal(q.rowCount, 1)
    assert.match(JSON.stringify(q.rows), /EU/)
    assert.match(JSON.stringify(await runTool('u_test', 'oracledb_introspect', {})), /ORDERS/)
  })
})
