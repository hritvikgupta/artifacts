/**
 * Spreadsheets: a real workbook (GridCraft) that people edit live. Beyond creating (empty, from rows
 * or from a file), checking, picturing and exporting a sheet, the tools are GridCraft's own MCP tools
 * (reading and writing ranges, formatting, charts, tables, sort, filter and any of its 355
 * commands), run on Folio's copy of the sheet named by `item_id` on the tab and selection the call
 * names; what they change appears in every open tab at once. An agent can undo its own changes.
 */
import { z } from 'zod'
import { downloadPublic } from '../../assets/download.ts'
import { createSheetFromFile, createSheetItem, itemUrl } from '../../items.ts'
import { checkSheet } from '../../sheets/check.ts'
import { sheets } from '../../sheets/engine.ts'
import { type ToolDefinition, toolDefinitions } from '../../sheets/grid.ts'
import { renderSheet } from '../../sheets/render.ts'
import { requireItem, requireSpace } from '../../spaces.ts'
import { expectKind, failure, itemRef, PUBLIC_URL, run, type ToolContext, withImages, withoutEngineName, withOurToolNames } from '../util.ts'

const cell = z.union([z.string(), z.number(), z.boolean(), z.null()])
const rows = z.array(z.array(cell)).describe('Rows of cell values. A string starting with "=" is a formula, e.g. "=SUM(B2:B9)".')

/**
 * GridCraft tools that act on Folio's sheet. Folio has its own for the rest: windows and files
 * (create_sheet with a file, export_sheet; Folio owns the workbook), selecting (every tool takes
 * `selection` for its call), undo and redo (sheet_undo takes back the agent's own change, where
 * GridCraft's would take back whatever was done last, a person's typing included), screenshots
 * (render_sheet; there is no window on the server).
 */
const GRID_TOOLS = ['read_range', 'write_range', 'set_cell', 'get_cell', 'evaluate_formula', 'format_range', 'insert_chart', 'create_table', 'sort_range', 'filter', 'inspect_workbook', 'execute_command', 'list_commands', 'list_functions']

/**
 * A GridCraft tool's input schema without its window/doc targeting (one workbook per sheet), plus
 * the tab to work on. Strict: a parameter the tool doesn't have is refused, not silently ignored.
 */
function inputOf(def: ToolDefinition) {
  const schema = withOurToolNames(structuredClone(def.inputSchema), GRID_TOOLS, 'sheet_') as { properties?: Record<string, unknown>; required?: string[] }
  delete schema.properties?.window
  delete schema.properties?.doc
  if (schema.required) schema.required = schema.required.filter((k) => k !== 'window' && k !== 'doc')
  const shape = (z.fromJSONSchema(schema as never) as unknown as z.ZodObject).shape
  return z
    .object({
      item_id: z.string().describe('The spreadsheet (from create_sheet or get_space)'),
      tab: z.string().optional().describe('The tab this call works on (default: the first). Commands without a range — charts, pictures, shapes, frozen panes, tab settings — act on this tab.'),
      selection: z.string().optional().describe('Cells to select on that tab for this call ("B2:D9"; several areas with commas, "A1:A9,C1:C9"). Commands that act on the selection — paste, fill, table and PivotTable commands, sort or filter without a range — act there.'),
      ...shape,
    })
    .strict()
}

const MAX_FILE = 25_000_000
const FILE_TYPES = /\.(xlsx|xlsm|xls|xlsb|ods|csv|tsv|txt)$/i

export function registerSheetTools({ server, actor }: ToolContext) {
  // Per person and agent: one person's agent never undoes another's.
  const by = `agent:${actor.user.id}:${actor.agent}`
  const author = actor.agent ?? actor.user.name
  const sheetItem = (itemId: string, role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(itemId, actor, role)
    expectKind(item, 'sheet')
    return item
  }

  server.registerTool(
    'create_sheet',
    {
      description:
        'Add a spreadsheet to a space: a real Excel-style workbook (formulas, formats, charts, tables) that people edit live. Start it from tabs of rows, or from a file (an .xlsx, .xlsm, .xls, .xlsb, .ods, .csv or .tsv workbook, by public URL or base64) with everything in it. Shape it with the sheet_* tools and check it (check_sheet). Read guide topic "sheets" first.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        tabs: z.array(z.object({ name: z.string(), rows: rows.optional() })).optional().describe('Tabs in order. Defaults to one empty tab "Sheet1".'),
        file: z
          .object({
            name: z.string().describe('The file name; its extension gives the format, e.g. "budget.xlsx"'),
            url: z.string().optional().describe('A public http(s) address of the file'),
            base64: z.string().optional().describe('Or the file itself, base64'),
          })
          .optional()
          .describe('Start from this workbook instead of tabs (up to 25 MB).'),
      },
    },
    run(async ({ space_id, title, tabs, file }: { space_id: string; title: string; tabs?: Array<{ name: string; rows?: z.infer<typeof rows> }>; file?: { name: string; url?: string; base64?: string } }) => {
      requireSpace(space_id, actor, 'edit')
      if (file) {
        if (tabs) throw new Error('Give tabs or file, not both.')
        if (!FILE_TYPES.test(file.name)) throw new Error(`"${file.name}" is not a workbook the spreadsheet engine opens (.xlsx, .xlsm, .xls, .xlsb, .ods, .csv, .tsv, .txt).`)
        if (!file.url === !file.base64) throw new Error('Give the file as url or base64, one of them.')
        const bytes = file.url ? (await downloadPublic(file.url, MAX_FILE)).bytes : new Uint8Array(Buffer.from(file.base64!, 'base64'))
        if (bytes.length > MAX_FILE) throw new Error('The file is over 25 MB.')
        const item = createSheetFromFile(space_id, actor, title, bytes, file.name)
        return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), tabs: sheets.tabs(item.id) }
      }
      const item = await createSheetItem(space_id, actor, title, tabs)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), tabs: sheets.tabs(item.id) }
    }),
  )

  for (const def of toolDefinitions.filter((d) => GRID_TOOLS.includes(d.name))) {
    const readOnly = def.annotations?.readOnlyHint === true
    server.registerTool(
      `sheet_${def.name}`,
      {
        title: def.annotations?.title,
        description: `${withoutEngineName(withOurToolNames(def.description, GRID_TOOLS, 'sheet_'))} Acts on the spreadsheet item_id, on the tab named by \`tab\` (default: the first) unless the range names one ("'Q1 Budget'!B4:D9"). ${readOnly ? '' : 'Everyone with the sheet open sees the change at once.'}`.trim(),
        inputSchema: inputOf(def),
        annotations: { readOnlyHint: readOnly },
      },
      run(({ item_id, tab, selection, ...args }: { item_id: string; tab?: string; selection?: string } & Record<string, unknown>) => {
        const item = sheetItem(item_id, readOnly ? undefined : 'edit')
        const out = sheets.tool(item_id, by, author, def.name, args, { tab, selection })
        const text = out.result.map((r) => r.text).join('\n')
        if (out.isError) throw new Error(text)
        let value: unknown
        try {
          value = JSON.parse(text)
        } catch {
          return text
        }
        // GridCraft counts pictures and shapes; their ids (what a comment points at) come from the workbook.
        if (def.name === 'inspect_workbook' && value && typeof value === 'object') {
          return { ...itemRef(item), ...value, objects: sheets.objects(item_id) }
        }
        return value
      }),
    )
  }

  server.registerTool(
    'sheet_run_commands',
    {
      description:
        'Run several spreadsheet engine commands in order in one call (each as sheet_execute_command runs it), e.g. edit.copy then edit.pasteSpecial, or a block of formatting and structure. Nothing anyone else does lands in between. Stops at the first command that fails and says which; the ones before it stay done (sheet_undo takes back the whole run).',
      inputSchema: z
        .object({
          item_id: z.string(),
          tab: z.string().optional().describe('Default tab for every command (default: the first)'),
          commands: z
            .array(
              z
                .object({
                  command: z.string().describe('A command id from sheet_list_commands, e.g. "home.mergeCells"'),
                  params: z.record(z.string(), z.unknown()).optional(),
                  tab: z.string().optional().describe('This command\'s tab, if not the default'),
                  selection: z.string().optional().describe('Cells to select for this command ("B2:D9")'),
                })
                .strict(),
            )
            .min(1)
            .max(100),
        })
        .strict(),
    },
    run(({ item_id, tab, commands }: { item_id: string; tab?: string; commands: Array<{ command: string; params?: Record<string, unknown>; tab?: string; selection?: string }> }) => {
      sheetItem(item_id, 'edit')
      const calls = commands.map((c) => ({ name: 'execute_command', args: { command: c.command, params: c.params ?? {} }, tab: c.tab ?? tab, selection: c.selection }))
      const outcomes = sheets.tools(item_id, by, author, calls, `${commands.length} commands (${commands.map((c) => c.command).slice(0, 3).join(', ')}${commands.length > 3 ? ', …' : ''})`)
      const results = outcomes.map((o, i) => {
        const text = o.result.map((r) => r.text).join('\n')
        let value: unknown = text
        try {
          value = JSON.parse(text)
        } catch {}
        return { command: commands[i].command, ok: !o.isError, result: value }
      })
      const failed = results.find((r) => !r.ok)
      if (failed) {
        throw new Error(`Command ${results.length} of ${commands.length} (${failed.command}) failed: ${typeof failed.result === 'string' ? failed.result : JSON.stringify(failed.result)}. ${results.length - 1} before it ran; ${commands.length - results.length} after it did not.`)
      }
      return results
    }),
  )

  server.registerTool(
    'sheet_undo',
    {
      description:
        'Take back your own latest change to the spreadsheet (one tool call, or one sheet_run_commands run); call again for the one before. Only while nobody has changed the sheet since: it never takes back a person\'s or another agent\'s work. Everyone with the sheet open sees it go back.',
      inputSchema: { item_id: z.string() },
    },
    run(({ item_id }: { item_id: string }) => {
      sheetItem(item_id, 'edit')
      return sheets.undo(item_id, by)
    }),
  )

  server.registerTool(
    'check_sheet',
    {
      description:
        'Check a workbook the way a careful reader would: formula errors (#DIV/0!, #REF!, …) with the formula behind them, numbers stored as text, numbers too wide for their column (####), text cut off by a filled cell beside it (measured with the fonts the sheet is drawn in), long tables without a frozen header, empty tabs. Run it before you hand a sheet over.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id }: { item_id: string }) => {
      sheetItem(item_id)
      return await checkSheet(item_id)
    }),
  )

  server.registerTool(
    'render_sheet',
    {
      description:
        'See a tab as people see it in Artifacts: a screenshot of the sheet drawn by the spreadsheet engine (values, formats, column widths, frozen panes, charts, pictures), scrolled so `range` is in view. Look after you change layout, colours or charts; check_sheet finds what a picture hides (formula errors, numbers stored as text).',
      inputSchema: {
        item_id: z.string(),
        tab: z.string().optional().describe('Default: the first tab'),
        range: z.string().optional().describe('A cell or range to bring into view, e.g. "H4:P24" for a chart there. Default A1.'),
        width: z.number().int().min(600).max(2400).optional().describe('Pixels, default 1400'),
        height: z.number().int().min(400).max(1600).optional().describe('Pixels, default 900'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, ...opts }: { item_id: string; tab?: string; range?: string; width?: number; height?: number }) => {
      try {
        sheetItem(item_id)
        const r = await renderSheet(item_id, opts)
        return withImages({ tab: r.tab, range: r.range, size: `${r.width}×${r.height}` }, [{ caption: `${r.tab}, around ${r.range}:`, jpeg: r.jpeg }])
      } catch (err) {
        return failure(err)
      }
    },
  )

  server.registerTool(
    'export_sheet',
    {
      description: 'Links to download the spreadsheet as an Excel workbook (.xlsx) or one tab as CSV. Fetch them with your Artifacts key (Authorization: Bearer).',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      sheetItem(item_id)
      const base = `${PUBLIC_URL}/api/items/${item_id}/sheet/export`
      return {
        xlsx: `${base}?format=xlsx`,
        csv: sheets.tabs(item_id).map((t) => ({ tab: t.name, url: `${base}?format=csv&tab=${encodeURIComponent(t.name)}` })),
      }
    }),
  )
}
