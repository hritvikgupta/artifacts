/** PDFs: add one to a space, read its text. */
import { z } from 'zod'
import { downloadPublic } from '../../assets/download.ts'
import { createPdfItem, itemUrl, MAX_PDF_BYTES } from '../../items.ts'
import { readPdf } from '../../pdfs/text.ts'
import { requireItem, requireSpace } from '../../spaces.ts'
import { expectKind, itemRef, PUBLIC_URL, run, type ToolContext } from '../util.ts'

export function registerPdfTools({ server, actor }: ToolContext) {

  server.registerTool(
    'add_pdf',
    {
      description: `Add a PDF to a space from a URL (a public address; up to 50 MB) or base64 bytes. For a local file, uploading is cheaper: curl -F file=@report.pdf -H "Authorization: Bearer $KEY" ${PUBLIC_URL}/api/spaces/<space_id>/pdf`,
      inputSchema: { space_id: z.string(), title: z.string().optional(), url: z.string().url().optional(), base64: z.string().optional() },
    },
    run(async ({ space_id, title, url, base64 }: { space_id: string; title?: string; url?: string; base64?: string }) => {
      requireSpace(space_id, actor, 'edit')
      let bytes: Buffer
      let name = 'document.pdf'
      if (url) {
        const file = await downloadPublic(url, MAX_PDF_BYTES)
        bytes = Buffer.from(file.bytes)
        name = file.name || name
      } else if (base64) bytes = Buffer.from(base64, 'base64')
      else throw new Error('Give url or base64.')
      const item = createPdfItem(space_id, actor, title ?? '', bytes, name)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item) }
    }),
  )

  server.registerTool(
    'read_pdf',
    {
      description: 'Read a PDF\'s text, page by page (pdf.js), e.g. to answer a comment on page 3 or summarize it into a document. Pass pages to read only some; long PDFs stop at about 60,000 characters and say which pages are left.',
      inputSchema: { item_id: z.string(), pages: z.array(z.number().int().min(1)).optional() },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id, pages }: { item_id: string; pages?: number[] }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'pdf')
      return { ...itemRef(item), ...(await readPdf(item, pages)) }
    }),
  )

}
