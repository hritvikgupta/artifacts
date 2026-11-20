/**
 * Workflow templates: ready workflows a person clones into a new space of their own, from the Templates page
 * (/templates). Each is a file in ./templates/library: the workflow as saved (blocks, edges, variables, description),
 * what it is for (one of the roles pages' areas and some of its roles), the apps it uses, and the items its Agents
 * write to (a database's tables and fields, no rows). scripts/export-templates.ts makes them from workflows the
 * built-in agent built from use-case prompts.
 *
 * A clone is a new space named after the template, the template's items made in it, and the workflow with those
 * items' new ids, running as the person who cloned it; its schedule starts paused, and an App event switches on
 * only for an app the person has connected (the App block's own rule).
 */
import fs from 'node:fs'
import path from 'node:path'
import { COMPUTER_DEFAULT, handlesOf, outputsOf, refName, type WorkflowState } from '../../shared/workflow-blocks/index.ts'
import { type Actor } from './auth.ts'
import { type FieldInput } from './databases/database.ts'
import { createDatabaseItem } from './items.ts'
import { createItem, createSpace, deleteItem } from './spaces.ts'
import { getSchedule, setPaused } from './workflows/schedules.ts'
import { listSkills } from './workflows/skills.ts'
import { saveWorkflow } from './workflows/workflow.ts'

export type TemplateItem = { id: string; type: 'database'; title: string; tables: Array<{ name: string; fields: FieldInput[] }> }
export type Template = {
  slug: string
  title: string
  /** What it does and what it is for, in two sentences. */
  description: string
  /** The roles pages' area (web/src/lib/roles/list.ts CATEGORIES) and some of its roles, by slug. */
  area: string
  roles: string[]
  /** The Tool kit apps and integrations its App blocks use. */
  apps: string[]
  workflow: WorkflowState
  items: TemplateItem[]
}

const LIBRARY = path.join(import.meta.dirname, 'templates', 'library')
let all: Template[] | null = null

/** Every template, by title. */
export function templates(): Template[] {
  all ??= fs.existsSync(LIBRARY)
    ? fs.readdirSync(LIBRARY).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(LIBRARY, f), 'utf8')) as Template).sort((a, b) => a.title.localeCompare(b.title))
    : []
  return all
}

export const templateOf = (slug: string) => templates().find((t) => t.slug === slug)

/** A template on the Templates page: what it is, without its workflow. */
export function templateCard(t: Template) {
  const blocks = Object.values(t.workflow.blocks)
  return { slug: t.slug, title: t.title, description: t.description, area: t.area, roles: t.roles, apps: t.apps, steps: blocks.filter((b) => b.type !== 'note').length, items: t.items.map((i) => ({ type: i.type, title: i.title })) }
}

/** A template's workflow as the canvas reads a workflow (GET /items/:id/workflow), shown read-only. */
export function templatePreview(t: Template) {
  const d = t.workflow
  return {
    ...templateCard(t),
    computer: d.computer ?? COMPUTER_DEFAULT,
    vm: { provider: null, running: [] },
    description: d.description ?? t.description,
    blocks: Object.fromEntries(Object.entries(d.blocks).map(([id, b]) => [id, { ...b, reference: refName(b.name), outputs: outputsOf(b), handles: handlesOf(b) }])),
    edges: d.edges,
    variables: d.variables ?? {},
    workflows: [],
    skills: listSkills('').filter((s) => s.builtin).map((s) => ({ id: s.id, name: s.name, description: s.description, builtin: true })),
    items: t.items.map((i) => ({ id: i.id, title: i.title, type: i.type })),
    schedule: null,
    webhooks: {},
    appTriggers: {},
    runs: [],
  }
}

/** The template cloned for a person: a new space with its items and its workflow. Its schedule starts paused. */
export function cloneTemplate(t: Template, actor: Actor) {
  const space = createSpace(actor, t.title, t.description)
  const ids = new Map<string, string>()
  for (const it of t.items) ids.set(it.id, createDatabaseItem(space.id, actor, it.title, it.tables.map((x) => ({ name: x.name, fields: x.fields }))).id)
  // The items' ids appear in Agents' artifacts and in their tasks' words: each becomes the new item's.
  let text = JSON.stringify(t.workflow)
  for (const [from, to] of ids) text = text.split(from).join(to)
  const d: WorkflowState = { ...(JSON.parse(text) as WorkflowState), runsAs: actor.user.id }
  const item = createItem(space.id, 'workflow', t.title, actor, {})
  try {
    saveWorkflow(item, d)
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  if (getSchedule(item.id)) setPaused(item.id, true)
  return { space_id: space.id, item_id: item.id, url: `/s/${space.id}/${item.id}` }
}
