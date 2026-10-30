/**
 * Connecting a poll's votes: a new spreadsheet of its own when nothing is given (as a form's responses get
 * one), or a tab of a spreadsheet or a table of a database in the space, made ready for votes — the header row
 * written (or its missing columns added), the table's missing fields added, or a new tab or table made.
 */
import { HTTPException } from 'hono/http-exception'
import type { Actor } from '../auth.ts'
import { applyOps, findTable, tablesOf } from '../databases/database.ts'
import { createSheetItem } from '../items.ts'
import { readBlock, writerOf } from '../sheets/block.ts'
import { sheets } from '../sheets/engine.ts'
import { getItem, requireItem } from '../spaces.ts'
import { COLUMNS, sheetHeader, voteFields, type VotesTo } from './votes.ts'

export type VotesToInput = { sheet?: string; tab?: string; database?: string; table?: string }

const bad = (message: string) => new HTTPException(400, { message })
/** A name not taken yet: "Votes", then "Votes 2", "Votes 3"… */
const free = (name: string, taken: string[]) => {
  const has = (n: string) => taken.some((t) => t.toLowerCase() === n.toLowerCase())
  if (!has(name)) return name
  let i = 2
  while (has(`${name} ${i}`)) i++
  return `${name} ${i}`
}

export async function connectVotes(spaceId: string, actor: Actor, title: string, options: string[], input?: VotesToInput): Promise<VotesTo> {
  if (!input?.sheet && !input?.database) {
    const sheet = await createSheetItem(spaceId, actor, `${title} — votes`.slice(0, 200), [{ name: 'Votes', rows: [Object.values(COLUMNS)] }])
    return { sheet: sheet.id, tab: 'Votes' }
  }
  if (input.sheet && input.database) throw bad('Votes go to a sheet or a database, one of them.')
  if (input.sheet) {
    const item = getItem(input.sheet)
    if (!item || item.space_id !== spaceId || item.type !== 'sheet') throw bad(`${input.sheet} is not a spreadsheet in this space. get_space lists the space's items.`)
    requireItem(item.id, actor, 'edit')
    const tabs = sheets.tabs(item.id).map((t) => t.name)
    const tab = input.tab?.trim() || free('Votes', tabs)
    if (!tabs.includes(tab)) {
      const w = writerOf(actor)
      const out = sheets.tool(item.id, w.by, w.author, 'execute_command', { command: 'home.insertSheet', params: { name: tab, before: tabs.length } })
      if (out.isError) throw bad(`Could not add the tab ${tab}: ${out.result.map((r) => r.text).join(' ')}`)
    }
    const b = readBlock({ sheet: item.id, tab })
    sheetHeader(item.id, b, b.empty)
    return { sheet: item.id, tab: b.tab }
  }
  const item = getItem(input.database!)
  if (!item || item.space_id !== spaceId || item.type !== 'database') throw bad(`${input.database} is not a database in this space. get_space lists the space's items.`)
  requireItem(item.id, actor, 'edit')
  const tables = tablesOf(item.id)
  if (input.table) {
    const table = findTable(tables, input.table)
    const missing = voteFields(options).filter((f) => !table.fields.some((x) => x.name.toLowerCase() === f.name.toLowerCase()))
    if (missing.length) applyOps(item, missing.map((field) => ({ op: 'add_field' as const, table: table.id, field })), actor)
    return { database: item.id, table: table.id }
  }
  const made = applyOps(item, [{ op: 'add_table', name: free('Votes', tables.map((t) => t.name)), fields: voteFields(options) }], actor)
  return { database: item.id, table: made.tables[0] }
}
