/**
 * A workflow Agent sees the pictures its Artifacts tools show (agent/tools/ArtifactsServer.ts, Toolkit.ts): a render
 * tool's screenshot reaches the model as an image beside the tool's text, as view_file's picture does. Before, only the
 * text parts of a tool's answer were kept, so the Agent read "The diagram:" with no picture under it.
 * Against the local app (its web app draws the item for the render) as the scratch account, with a scripted model.
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { account, removeItem, type Account } from '../lib/env.ts'
import { call, runAgent, scriptedModels, submit, toolResults } from '../lib/pi.ts'

const { getUser } = await import('../../../server/src/auth.ts')
const { Toolkit } = await import('../../../server/src/workflows/agent/tools/Toolkit.ts')
const { closeBrowser } = await import('../../../server/src/render/browser.ts')

let a: Account
const models = scriptedModels()
const made: string[] = []
before(async () => {
  a = await account()
})
after(async () => {
  models.reset()
  for (const id of made) removeItem(id)
  // The render's headless browser, which would keep the test running.
  await closeBrowser()
})

test("a render tool's screenshot reaches the workflow Agent's model as a picture, beside its text", async () => {
  const actor = { user: getUser(a.userId)!, agent: 'Workflow “pictures test”', agentId: null }
  const toolkit = await Toolkit.open({ actor, spaceId: a.spaceId, artifacts: [{ action: 'create', kind: 'diagram' }], apps: [] })
  try {
    models.script([
      call('create_diagram', { title: 'Order flow', nodes: [{ id: 'order', label: 'Order placed' }, { id: 'invoice', label: 'Invoice sent' }], edges: [{ from: 'order', to: 'invoice' }] }),
      (messages) => {
        const made_ = toolResults(messages).at(-1)!
        const id = /"item_id"\s*:\s*"([^"]+)"/.exec(made_.text)?.[1]
        assert.ok(id, `create_diagram answered with no item_id: ${made_.text.slice(0, 300)}`)
        made.push(id)
        return call('render_diagram', { item_id: id })
      },
      submit({ content: 'The diagram shows two steps.' }),
    ])
    await runAgent({ runId: `run_pictures_${Date.now()}`, tools: toolkit.tools, user: '# Task\nDraw the order flow and check it.' })
    const answer = models.asked.at(-1)!.messages.filter((m) => m.role === 'toolResult').at(-1)!
    assert.equal(answer.toolName, 'render_diagram')
    assert.equal(answer.isError, false)
    const parts = answer.content as Array<{ type: string; text?: string; data?: string; mimeType?: string }>
    assert.match(parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n'), /The diagram:/)
    const pictures = parts.filter((p) => p.type === 'image')
    assert.equal(pictures.length, 1, `parts: ${parts.map((p) => p.type).join(', ')}`)
    assert.equal(pictures[0].mimeType, 'image/jpeg')
    // A real JPEG: its first bytes are FF D8 FF.
    const bytes = Buffer.from(pictures[0].data!, 'base64')
    assert.ok(bytes.length > 2000, `${bytes.length} bytes`)
    assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff])
  } finally {
    await toolkit.close()
  }
})
