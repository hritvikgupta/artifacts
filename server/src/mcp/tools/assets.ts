/** Pictures and references for any item: openly licensed images, images stored in the space, and looking at a public web page. */
import { z } from 'zod'
import { addImageFromUrl, findImages, storeImage } from '../../assets/images.ts'
import { capturePage } from '../../render/capture.ts'
import { requireSpace } from '../../spaces.ts'
import { failure, run, type ToolContext, withImages } from '../util.ts'

export function registerAssetTools({ server, actor }: ToolContext) {
  server.registerTool(
    'find_images',
    {
      description: 'Search openly licensed photos and illustrations on Openverse (cleared for commercial use and changes). Then add_asset the url you pick. Credit the creator where credit_needed is true. One or two plain words find more than a long phrase.',
      inputSchema: {
        query: z.string(),
        shape: z.enum(['wide', 'tall', 'square']).optional(),
        kind: z.enum(['photograph', 'illustration']).optional(),
        limit: z.number().int().min(1).max(20).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    run(async ({ query, shape, kind, limit }: { query: string; shape?: 'wide' | 'tall' | 'square'; kind?: 'photograph' | 'illustration'; limit?: number }) => {
      let results: Awaited<ReturnType<typeof findImages>>
      try {
        results = await findImages(query, { shape, kind, limit })
      } catch (err) {
        // The photo service is down or slow: said once, so the work goes on without waiting on it.
        return { results: [], service_down: `${(err as Error).message}. The photo search is not answering now. Do not search again in this piece of work: use a picture the person gave you or one already in the space, or build the visual in HTML (a product screen, a diagram, a pattern from the design system's tokens).` }
      }
      if (results.length) return { results }
      const words = query.trim().split(/\s+/)
      return {
        results,
        hint: `Openverse has no openly licensed ${kind ?? 'image'}s for "${query}"${shape ? ` in ${shape} shape` : ''}. ${words.length > 2 ? `Try one or two of its words, e.g. "${words.slice(-2).join(' ')}"` : 'Try a broader word'}${shape || kind ? ', or drop shape/kind' : ''}.`,
      }
    }),
  )

  server.registerTool(
    'add_asset',
    {
      description: 'Store an image (PNG, JPEG, GIF, WebP, AVIF, SVG; up to 10 MB) in a space from a URL (a public address) or base64. Returns the url to use in a design (src, background-image), a document or a slide (![alt](url)), or a wiki page (an image block\'s props.url).',
      inputSchema: {
        space_id: z.string(),
        url: z.string().url().optional(),
        base64: z.string().optional(),
        mime: z.string().optional().describe('With base64, e.g. "image/png"'),
        name: z.string().optional(),
      },
    },
    run(async ({ space_id, url, base64, mime, name }: { space_id: string; url?: string; base64?: string; mime?: string; name?: string }) => {
      requireSpace(space_id, actor, 'edit')
      if (url) return addImageFromUrl(space_id, url, name)
      if (!base64 || !mime) throw new Error('Give url, or base64 with mime.')
      return storeImage(space_id, name ?? 'image', mime, Buffer.from(base64, 'base64'))
    }),
  )

  server.registerTool(
    'capture_page',
    {
      description: 'Look at a public web page as a reference (a brand\'s site, a competitor, a style the person pointed to): screenshots from the top and its measured look — fonts and sizes for headings and body, the colors that cover the most area, text colors, buttons, content width. Use it to match a brand or learn from a reference; never copy another company\'s design.',
      inputSchema: {
        url: z.string().url(),
        width: z.number().int().min(320).max(1920).optional().describe('Viewport width, default 1440 (390 for a phone view)'),
        slices: z.number().int().min(1).max(5).optional().describe('Screenshots from the top, ~1080px each; default 2'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ url, width, slices }: { url: string; width?: number; slices?: number }) => {
      try {
        const { images, ...facts } = await capturePage(url, { width, slices })
        return withImages(facts, images.map((img) => ({ caption: `${facts.url} at ${facts.width}px, y ${img.y}–${img.y + img.h}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
