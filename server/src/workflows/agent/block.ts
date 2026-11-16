/**
 * The Agent block (Sim's executor/handlers/agent/handler.ts, as Artifacts' workflow agent): its task, the input that
 * reached it, its artifacts and apps (tools.ts), its skills, its memory, its files, and the answer it owes (a text, or
 * with a Response Format the record it submits). The agent itself runs in loop.ts.
 *
 * A block that a restart of Artifacts cut (ctx.resumed) goes on from its saved run (steps.ts): its toolkit gets back
 * what it wrote, and its agent the conversation it was in. A new try of the block (Retry on fail) starts again. Its
 * saved steps stay after the run as its log, which its later runs read with past_runs (history.ts).
 */
import fs from 'node:fs'
import { dynamicTool, type FilePart, jsonSchema, type ModelMessage, type TextPart } from 'ai'
import { artifactsOf, responseFormatOf, skillsOf } from '../../../../shared/workflow-blocks/index.ts'
import { webSearch } from '../../artifact/web.ts'
import { storedFile, uploadPath } from '../../assets/images.ts'
import { type Actor } from '../../auth.ts'
import { getSpace } from '../../spaces.ts'
import type { RunDeps } from '../blocks.ts'
import { type BlockContext, type BlockOutput, NonRetryableError, RESTART_LIMIT } from '../engine.ts'
import { lastResults, memoryKeyOf, rememberResult } from '../memory.ts'
import { responseMetadata } from '../model/result.ts'
import { fallbacksOf, modelOf, numberOr } from '../model/settings.ts'
import type { ModelTool } from '../model/types.ts'
import { BUILTIN, loadSkillDescription, loadSkillSchema, skillById, skillByName } from '../skills.ts'
import { pastRunsTool } from './history.ts'
import { runAgent } from './loop.ts'
import { earlierRunsText, inputText, systemPrompt, taskMessage } from './prompt.ts'
import { lintRecordRoot, RecordNotDelivered } from './record.ts'
import { AgentSteps } from './steps.ts'
import { agentToolkit, mergeToolParameters, schemaForModel } from './tools.ts'

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * The files an Agent reads (Sim's Files field): stored files of this space, given as file objects, their
 * ids, or an earlier block's files (a tag such as <start.files> arrives as their JSON). Each is read and
 * attached to the last user message: a picture as an image, a PDF as a file, a text file as its text.
 */
function agentFiles(v: unknown, spaceId: string): FilePart[] {
  let list: unknown[] = []
  if (Array.isArray(v)) list = v
  else if (typeof v === 'string' && v.trim()) {
    const t = v.trim()
    try {
      const parsed = JSON.parse(t)
      list = Array.isArray(parsed) ? parsed : [parsed]
    } catch {
      list = t.split(/[\s,]+/)
    }
  } else if (isRecord(v)) list = [v]
  return list.flatMap((f) => {
    const id = typeof f === 'string' ? f : isRecord(f) ? String(f.id ?? (typeof f.url === 'string' ? f.url.split('/').pop() : '') ?? '') : ''
    if (!id) return []
    const file = storedFile(id)
    if (!file || file.space_id !== spaceId) throw new Error(`There is no file "${id}" in this space.`)
    return [{ type: 'file' as const, data: fs.readFileSync(uploadPath(file.id)), mediaType: file.mime, filename: file.name }]
  })
}

export async function agent(ctx: BlockContext, actor: Actor, spaceId: string, deps: RunDeps, blockId = '', label = ''): Promise<BlockOutput> {
  const r = ctx.resolved
  const task = typeof r.task === 'string' ? r.task.trim() : r.task === undefined || r.task === null ? '' : JSON.stringify(r.task)
  if (!task) throw new NonRetryableError('The agent has no task: write what this step must do under Task.')
  // With a Response Format, the record the agent owes: its schema, delivered by one `submit` call (record.ts).
  const schema = responseFormatOf(r.responseFormat)?.schema
  const unfit = schema ? lintRecordRoot(schema) : []
  if (unfit.length) throw new NonRetryableError(`The Response Format cannot be an answer: ${unfit.join('; ')}.`)
  const record = schema ? { schema, label: 'your answer' } : undefined
  const model = modelOf(r.model)

  // Its saved run: a block a restart cut goes on from it, on the model it was on (the block's, or a fallback
  // model, which was the last try's: then all the block's fallback models are offered). Any other try starts again.
  const steps = new AgentSteps(deps.runId, blockId)
  if (ctx.resumed) {
    // pi-durable's restart limit: cut this often in a row with nothing saved between, it is not run again.
    const restarts = steps.restartsInARow() + 1
    if (restarts >= RESTART_LIMIT) throw new NonRetryableError(`Artifacts restarted ${restarts} times in a row while this step ran, with nothing saved between, so it was not run again.`)
    steps.resumed()
  }
  const saved = ctx.resumed ? steps.load() : undefined
  let resume = saved
  if (resume && ![model, ...fallbacksOf(r.fallbackModels)].includes(resume.model)) {
    console.log(`[workflows] ${label} · the agent was on ${resume.model}, which this block no longer names: it starts its task again`)
    resume = undefined
  }
  if (!ctx.resumed) steps.newTry()
  const fallbackModels = resume && resume.model !== model ? fallbacksOf(r.fallbackModels) : fallbacksOf(r.fallbackModels, ctx)

  // Artifacts' built-in skills, always; the space's own ones picked on the block.
  const skills = [...BUILTIN, ...skillsOf(r.skills).map((c) => skillById(spaceId, c.skillId)).filter((x): x is NonNullable<typeof x> => !!x && !x.builtin)]
  const apps = deps.attachedApps(blockId)
  const kit = await agentToolkit({ actor, spaceId, artifacts: artifactsOf(ctx.values.artifacts), apps, restore: saved?.writes, onWrite: (id, made) => steps.write(id, made) })
  const space = getSpace(spaceId)
  const system = [{ role: 'system' as const, content: systemPrompt(kit.guide, skills) }]
  // A run by hand at an App event: no event came, so that App block's empty event is left out of the input.
  const handApp = deps.byHand?.type === 'app' ? deps.byHand.blockId : undefined
  // Its own memory: the final results of its last runs of this step (memory.ts). No other Agent's.
  const memoryKey = memoryKeyOf(deps.workflowId, blockId)
  const userText = taskMessage({
    task,
    input: inputText(ctx.upstream().filter((p) => p.id !== handApp)),
    earlier: earlierRunsText(lastResults(spaceId, memoryKey, undefined, deps.runId)),
    space: space?.title ?? spaceId,
    artifacts: kit.artifactLines,
    apps: kit.appLines,
    record: record ?? null,
  })

  // (A resumed agent goes on from its saved conversation; this one is for a model after it, which starts the task again.)
  const conversation: Array<{ role: 'user'; content: string }> = [{ role: 'user', content: userText }]

  // Sim's attachFilesToLastUserMessage.
  const files = agentFiles(r.files, spaceId)
  const messages: ModelMessage[] = [...system, ...conversation]
  if (files.length) {
    const i = messages.map((m) => m.role).lastIndexOf('user')
    if (i === -1) throw new Error('Files require at least one user message in the agent prompt')
    const content = messages[i].content as string
    messages[i] = { role: 'user', content: [...(content ? [{ type: 'text', text: content } as TextPart] : []), ...files] }
  }

  // Its tools: Artifacts' (scoped to the space and its artifacts), its apps', web search, past_runs and load_skill.
  const tools: Record<string, ModelTool> = {}
  // The ones that only read are replay-safe: a call a restart cut runs again (loop.ts).
  for (const t of kit.tools)
    tools[t.name] = { usageControl: 'auto', replay: t.replay, tool: dynamicTool({ description: t.description, inputSchema: jsonSchema(schemaForModel(t.inputSchema, t.fixed)), execute: (input) => t.run(mergeToolParameters(t.fixed, (input ?? {}) as Record<string, unknown>)) }) }
  tools.web_search = { usageControl: 'auto', replay: 'safe', tool: webSearch }
  // Its own earlier runs of this step, and what it did in each (history.ts).
  tools.past_runs = { usageControl: 'auto', replay: 'safe', tool: pastRunsTool({ spaceId, workflowId: deps.workflowId, blockId, runId: deps.runId }) }
  {
    const names = skills.map((x) => x.name)
    tools.load_skill = {
      usageControl: 'auto',
      replay: 'safe',
      tool: dynamicTool({
        description: loadSkillDescription(names),
        inputSchema: jsonSchema(loadSkillSchema(names)),
        execute: async (input) => {
          const skill = skillByName(spaceId, String((input as { skill_name?: string }).skill_name ?? ''))
          if (!skill) throw new Error(`Skill "${(input as { skill_name?: string }).skill_name}" not found`)
          return { content: skill.content }
        },
      }),
    }
  }
  try {
    const result = await runAgent({ model, fallbackModels, messages, tools, record, steps, resume, temperature: numberOr(r.temperature), maxTokens: numberOr(r.maxTokens), signal: ctx.signal, label }).catch((err) => {
      // An agent that did not deliver its record did its task: a retry would do it again.
      throw err instanceof RecordNotDelivered ? new NonRetryableError(err.message) : err
    })
    // The items it created or changed, from its own tool calls.
    const artifacts = kit.written()
    // With a Response Format, the record it submitted (valid against the format): its fields, then the metadata.
    const output: BlockOutput = record ? { ...(result.record as Record<string, unknown>), artifacts, ...responseMetadata(result) } : { content: result.content, artifacts, ...responseMetadata(result) }
    const answer = record ? JSON.stringify(result.record) : result.content
    // Its final result is kept in its own memory, once it has answered (a retried or resumed block keeps it once).
    rememberResult(spaceId, memoryKey, deps.runId, blockId, answer)
    return output
  } finally {
    await kit.close().catch(() => {})
  }
}
