/**
 * Workflow templates made from workflows in folio.db (the built-in agent builds them from use-case prompts): each
 * written to server/src/templates/library/<slug>.json, as server/src/templates.ts reads them.
 *
 *   npx tsx scripts/export-templates.ts <list.json>
 *
 * <list.json>: [{ "workflow": "wf_…", "area": "finance", "roles": ["controller", …], "slug"?: "…", "title"?: "…" }].
 * What a template keeps of the workflow: its blocks, edges, variables and description, and its computer's size and
 * network; not who it runs as nor the computer's Data files (both are the builder's). The items its Agents update must
 * be databases of the same space: each is kept as its tables and fields, without rows.
 */
import fs from 'node:fs'
import path from 'node:path'
import { db } from '../src/db.ts'
import { getItem } from '../src/spaces.ts'
import { workflowData } from '../src/workflows/workflow.ts'
import type { Template, TemplateItem } from '../src/templates.ts'

const OUT = path.resolve(import.meta.dirname, '../src/templates/library')
const list = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) as Array<{ workflow: string; area: string; roles: string[]; slug?: string; title?: string }>
/** A URL name from the title: its words, up to 50 characters, ending on a whole word. */
const slugOf = (s: string) => {
  const full = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return full.length <= 50 ? full : full.slice(0, 51).replace(/-[^-]*$/, '')
}
const valuesOf = (b: { subBlocks: Record<string, { value?: unknown }> }) => Object.fromEntries(Object.entries(b.subBlocks).map(([k, s]) => [k, s?.value]))

fs.mkdirSync(OUT, { recursive: true })
const skipped: string[] = []
for (const e of list) {
  try {
    exportOne(e)
  } catch (err) {
    skipped.push((err as Error).message)
  }
}
if (skipped.length) console.log(`skipped ${skipped.length}:\n  ${skipped.join('\n  ')}`)

function exportOne(e: (typeof list)[number]) {
  const item = getItem(e.workflow)
  if (!item || item.type !== 'workflow') throw new Error(`${e.workflow} is not a workflow`)
  const d = workflowData(item)
  const items: TemplateItem[] = []
  const apps = new Set<string>()
  for (const b of Object.values(d.blocks)) {
    const v = valuesOf(b)
    if (b.type === 'app' && typeof v.app === 'string' && v.app) apps.add(v.app)
    if (b.type !== 'agent' || !Array.isArray(v.artifacts)) continue
    for (const a of v.artifacts as Array<{ action?: string; itemId?: string }>) {
      if (a.action !== 'update' || !a.itemId || items.some((i) => i.id === a.itemId)) continue
      const it = getItem(a.itemId)
      if (!it || it.space_id !== item.space_id || it.type !== 'database') throw new Error(`${item.title}: Agent "${b.name}" updates ${a.itemId}, which is not a database of its space`)
      const tables = (db.prepare('SELECT name, fields FROM db_tables WHERE item_id = ? ORDER BY position').all(it.id) as Array<{ name: string; fields: string }>).map((t) => ({
        name: t.name,
        fields: (JSON.parse(t.fields) as Array<Record<string, unknown>>).map(({ id: _id, ...f }) => f),
      }))
      items.push({ id: it.id, type: 'database', title: it.title, tables: tables as TemplateItem['tables'] })
    }
  }
  const { runsAs: _r, computer, ...rest } = d
  const template: Template = {
    slug: e.slug ?? slugOf(e.title ?? item.title),
    title: e.title ?? item.title,
    description: (d.description ?? '').trim(),
    area: e.area,
    roles: e.roles,
    apps: [...apps],
    workflow: { ...rest, ...(computer ? { computer: { ...computer, files: [] } } : {}) },
    items,
  }
  if (!template.description) throw new Error(`${item.title}: the workflow has no description`)
  fs.writeFileSync(path.join(OUT, `${template.slug}.json`), JSON.stringify(template, null, 1) + '\n')
  console.log(`${template.slug}: ${Object.keys(d.blocks).length} blocks, ${items.length} item(s), apps ${template.apps.join(', ') || '-'}`)
}
