/**
 * Drives the MCP endpoint the way an agent does: npx tsx scripts/mcp-smoke.ts <fk_ key> [base]
 * Creates a space with a sheet, a doc and a PDF, edits them, comments, and prints what comes back.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const [key, base = 'http://127.0.0.1:4710'] = process.argv.slice(2)
if (!key) throw new Error('usage: mcp-smoke.ts <fk_ key> [base]')

const client = new Client({ name: 'smoke', version: '0' })
await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${key}` } } }))

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text: string }> }
  const text = res.content[0]?.text ?? ''
  console.log(`\n### ${name}${res.isError ? ' (ERROR)' : ''}\n${text.length > 1500 ? `${text.slice(0, 1500)}…` : text}`)
  if (res.isError) throw new Error(`${name} failed`)
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const tools = await client.listTools()
console.log('tools:', tools.tools.map((t) => t.name).join(', '))

const space = await call('create_space', { title: 'Q4 launch plan', description: 'Budget, plan and the signed brief' })
const sheet = await call('create_sheet', {
  space_id: space.space_id,
  title: 'Q4 budget',
  tabs: [
    { name: 'Budget', rows: [['Line', 'Q3', 'Q4', 'Change'], ['Ads', 12000, 18000, '=C2-B2'], ['Events', 4000, 6500, '=C3-B3'], ['Total', '=SUM(B2:B3)', '=SUM(C2:C3)', '=C4-B4']] },
    { name: 'Notes', rows: [['Owner', 'Ana'], ['Due', '2026-11-15']] },
  ],
})
await call('sheet_read_range', { item_id: sheet.item_id, sheet: 'Budget' })
await call('sheet_write_range', { item_id: sheet.item_id, range: 'Budget!A4', values: [['Hiring', 0, 9000, '=C4-B4'], ['Total', '=SUM(B2:B4)', '=SUM(C2:C4)', '=C5-B5']] })
await call('sheet_format_range', { item_id: sheet.item_id, range: 'Budget!B2:D5', numberFormat: '$#,##0' })
await call('check_sheet', { item_id: sheet.item_id })
await call('comment', { item_id: sheet.item_id, cell: 'C3', text: 'Events jumped 62% — confirm the venue quote.' })

const doc = await call('create_doc', {
  space_id: space.space_id,
  title: 'Launch brief',
  markdown: '# Q4 launch brief\n\nWe launch **Folio** to the first 50 teams on 15 November.\n\n## Goals\n\n- 50 teams onboarded\n- 10 paying by December\n\n## Risks\n\n| Risk | Owner |\n|---|---|\n| Venue cost | Ana |\n| Hiring delay | Sam |\n',
})
await call('edit_doc', { item_id: doc.item_id, op: 'append', markdown: '## Next steps\n\n- [ ] Confirm venue\n- [ ] Post the job' })
await call('comment', { item_id: doc.item_id, quote: 'first 50 teams', text: 'Is 50 realistic with one onboarding person?' })
await call('read_doc', { item_id: doc.item_id })

await call('add_pdf', { space_id: space.space_id, title: 'Dummy PDF', url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf' }).catch((e) => console.log(String(e)))

const threads = await call('list_comments', { space_id: space.space_id })
await call('reply_comment', { thread_id: threads[threads.length - 1].thread_id, text: 'Checked — the quote is 6,500 including AV.', resolve: true })
await call('get_space', { space_id: space.space_id })
await client.close()
