/**
 * What a careful reader would trip over in a workbook: formula errors (with the formula behind
 * them), numbers stored as text, numbers too wide for their column (shown as ####), text cut off
 * by the cell beside it, long tables without a frozen header, empty tabs. Read through GridCraft's
 * own tools and the wrapper; cut-off text is measured with GridCraft's fonts in the headless browser
 * (its estimate when no browser starts). Nothing is changed.
 */
import { sheets } from './engine.ts'
import { type ClippedText, measureClipped } from './render.ts'

type Problem = { level: 'error' | 'warning'; tab: string; cell?: string; message: string }
type SheetInfo = { name: string; usedRange: string | null; freeze: [number, number] | null }

const columnLetter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : columnLetter(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)))
const NUMBER_TEXT = /^[-+(]?[$€£¥]?\s?\d{1,3}(,\d{3})*(\.\d+)?%?\)?$|^[-+]?\d+(\.\d+)?%?$/

function read(itemId: string, name: string, args: Record<string, unknown>) {
  const out = sheets.tool(itemId, 'check', 'Artifacts', name, args)
  const text = out.result.map((r) => r.text).join('\n')
  if (out.isError) throw new Error(text)
  return JSON.parse(text)
}

export async function checkSheet(itemId: string) {
  const problems: Problem[] = []
  const book = read(itemId, 'inspect_workbook', {}) as { sheets: SheetInfo[] }
  for (const sheet of book.sheets) {
    const tab = sheet.name
    if (!sheet.usedRange) {
      problems.push({ level: 'warning', tab, message: 'This tab is empty.' })
      continue
    }
    const start = /^([A-Z]+)(\d+)/.exec(sheet.usedRange)!
    const col0 = [...start[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
    const row0 = Number(start[2])
    const at = (r: number, c: number) => `${columnLetter(col0 + c)}${row0 + r}`
    const range = { sheet: tab, range: sheet.usedRange }
    const values = read(itemId, 'read_range', range).values as unknown[][]
    const formulas = read(itemId, 'read_range', { ...range, formulas: true }).values as unknown[][]
    const shown = read(itemId, 'read_range', { ...range, formatted: true }).values as unknown[][]
    values.forEach((row, r) =>
      row.forEach((v, c) => {
        const f = formulas[r]?.[c]
        if (v && typeof v === 'object' && 'error' in v) {
          problems.push({ level: 'error', tab, cell: at(r, c), message: `${(v as { error: string }).error} from ${typeof f === 'string' && f.startsWith('=') ? f : 'this cell'}.` })
        } else if (typeof v === 'string' && NUMBER_TEXT.test(v.trim())) {
          problems.push({ level: 'warning', tab, cell: at(r, c), message: `"${v}" is text that looks like a number, so formulas skip it. Enter it as a number and give the column a number format.` })
        } else if (typeof v === 'number' && /^#+$/.test(String(shown[r]?.[c] ?? ''))) {
          problems.push({ level: 'warning', tab, cell: at(r, c), message: `${v} is too wide for column ${columnLetter(col0 + c)} and shows as ####. Widen the column (home.columnWidth).` })
        }
      }),
    )
    if (values.length > 25 && !sheet.freeze?.[0]) {
      problems.push({ level: 'warning', tab, message: `${values.length} rows and no frozen header: freeze the header row (view.freezePanes) so it stays visible.` })
    }
  }
  let clipped: ClippedText[]
  let estimated = false
  try {
    clipped = await measureClipped(itemId)
  } catch {
    clipped = sheets.clipped(itemId)
    estimated = true
  }
  for (const c of clipped) {
    const col = c.cell.replace(/\d+$/, '')
    problems.push({
      level: 'warning',
      tab: c.tab,
      cell: c.cell,
      message: `"${c.text}" is ${estimated ? 'probably ' : ''}cut off: it needs ${estimated ? 'about ' : ''}${c.need}px and has ${c.have}px${c.blocked_by ? ` (${c.blocked_by} beside it is not empty)` : ''}. Widen column ${col} (home.columnWidth or home.autofitColumnWidth) or wrap the text (format_range wrapText).`,
    })
  }
  return { problems: problems.length ? problems : 'none found' }
}
