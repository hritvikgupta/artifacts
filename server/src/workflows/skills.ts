/**
 * Skills: reusable Markdown instructions an Agent block loads when it needs them, as Sim's workspace
 * skills (apps/sim/lib/workflows/skills, docs.sim.ai/agents/skills, the open Agent Skills format: a name,
 * a description, the instructions). A space has its own skills, picked on an Agent; Artifacts' built-in
 * ones (builtin-skills/) are available to every Agent without being picked.
 *
 * At run time an Agent gets a load_skill tool that returns a skill's full instructions (Sim's skills-resolver.ts,
 * word for word). Its system message names the skills picked on it in a section of their own, which says to load
 * each before it starts and how to use them (agent/prompt/SystemPrompt.ts), and lists the built-in ones in
 * an <available_skills> list, with their names and descriptions, to load when they fit.
 */
import fs from 'node:fs'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { db, now } from '../db.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  content TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (space_id, name)
);
`)

export type Skill = { id: string; name: string; description: string; content: string; builtin?: boolean }

// ---- built-in skills: Artifacts' own (builtin-skills/*.md), always available to every Agent ----

/** A built-in skill's file: its name and description from the frontmatter, its body as the content. */
const builtin = (file: string): Skill => {
  const md = parseSkillMd(fs.readFileSync(new URL(`./builtin-skills/${file}.md`, import.meta.url), 'utf8'))
  if (!md.name || !md.description) throw new Error(`builtin-skills/${file}.md needs a name and a description in its frontmatter.`)
  return { id: `builtin-${md.name}`, name: md.name, description: md.description, content: md.content, builtin: true }
}
/** In the order an Agent reads them: how to do a step, then research, apps, artifacts, tables, reports. */
export const BUILTIN: Skill[] = ['workflow-step', 'research', 'connected-apps', 'create-artifacts', 'data-to-tables', 'write-report'].map(builtin)

// ---- a space's own skills ----

const bad = (message: string) => new HTTPException(400, { message })
/** Sim's rules: a kebab-case name of 1–64 lowercase letters, digits and single hyphens; a description up to 1,024 characters; content up to 50,000. */
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** A pasted SKILL.md: its name and description from the frontmatter, its body as the content (Sim's import). */
export function parseSkillMd(text: string): { name?: string; description?: string; content: string } {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) return { content: text }
  const field = (k: string) => m[1].match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '')
  return { name: field('name'), description: field('description'), content: m[2].trim() }
}

export function listSkills(spaceId: string): Skill[] {
  const own = db.prepare('SELECT id, name, description, content FROM skills WHERE space_id = ? ORDER BY name').all(spaceId) as Skill[]
  return [...BUILTIN, ...own]
}

export function skillById(spaceId: string, id: string): Skill | undefined {
  return BUILTIN.find((s) => s.id === id) ?? (db.prepare('SELECT id, name, description, content FROM skills WHERE space_id = ? AND id = ?').get(spaceId, id) as Skill | undefined)
}

export function skillByName(spaceId: string, name: string): Skill | undefined {
  return BUILTIN.find((s) => s.name === name) ?? (db.prepare('SELECT id, name, description, content FROM skills WHERE space_id = ? AND name = ?').get(spaceId, name) as Skill | undefined)
}

/** Makes a skill, or changes the one with this id. A pasted SKILL.md fills a missing name and description. */
export function saveSkill(spaceId: string, userId: string, input: { id?: string; name?: string; description?: string; content: string }): Skill {
  const md = parseSkillMd(input.content)
  const name = (input.name ?? md.name ?? '').trim()
  const description = (input.description ?? md.description ?? '').trim()
  const content = md.name ? md.content : input.content.trim()
  if (!NAME.test(name) || name.length > 64) throw bad(`A skill's name is kebab-case: 1–64 lowercase letters, digits and single hyphens (e.g. lead-scoring-rubric); got "${name}".`)
  if (!description || description.length > 1024) throw bad("A skill needs a description (up to 1,024 characters): what it does and when to use it.")
  if (!content || content.length > 50_000) throw bad("A skill's content is its Markdown instructions, up to 50,000 characters.")
  if (BUILTIN.some((s) => s.name === name || s.id === input.id)) throw bad(`"${name}" is a built-in skill; built-in skills can't be changed. Give yours another name.`)
  const clash = db.prepare('SELECT id FROM skills WHERE space_id = ? AND name = ?').get(spaceId, name) as { id: string } | undefined
  if (clash && clash.id !== input.id) throw bad(`This space has a skill named "${name}" already.`)
  if (input.id) {
    const r = db.prepare('UPDATE skills SET name = ?, description = ?, content = ?, updated_at = ? WHERE id = ? AND space_id = ?').run(name, description, content, now(), input.id, spaceId)
    if (!r.changes) throw new HTTPException(404, { message: `No skill ${input.id} in this space.` })
    return { id: input.id, name, description, content }
  }
  const id = `sk_${nanoid(10)}`
  db.prepare('INSERT INTO skills (id, space_id, name, description, content, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, spaceId, name, description, content, userId, now(), now())
  return { id, name, description, content }
}

export function deleteSkill(spaceId: string, id: string) {
  if (BUILTIN.some((s) => s.id === id)) throw bad("Built-in skills can't be deleted.")
  const r = db.prepare('DELETE FROM skills WHERE id = ? AND space_id = ?').run(id, spaceId)
  if (!r.changes) throw new HTTPException(404, { message: `No skill ${id} in this space.` })
}

// ---- what the Agent gets (Sim's skills-resolver.ts) ----

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sim's buildSkillsSystemPromptSection, word for word. */
export function skillsSystemPromptSection(skills: Array<{ name: string; description: string }>): string {
  if (!skills.length) return ''
  const entries = skills.map((s) => `  <skill name="${escapeXml(s.name)}">\n    <description>${escapeXml(s.description)}</description>\n  </skill>`).join('\n')
  return ['', 'You have access to the following skills. Use the load_skill tool to activate a skill when relevant.', '', '<available_skills>', entries, '</available_skills>'].join('\n')
}

/** Sim's buildLoadSkillTool: its description and its one input. */
export const loadSkillDescription = (names: string[]) => `Load a skill to get specialized instructions. Available skills: ${names.join(', ')}`
export const loadSkillSchema = (names: string[]) => ({ type: 'object' as const, properties: { skill_name: { type: 'string' as const, description: 'Name of the skill to load', enum: names } }, required: ['skill_name'] })
