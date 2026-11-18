/** web_search: public facts from the web (artifact/web.ts, Parallel's Search API). It only reads, so pi may run it again after a restart. */
import { defineTool, type ToolRegistration } from '@earendil-works/pi-durable'
import { z } from 'zod'
import { searchWeb, WEB_SEARCH_DESCRIPTION, webSearchInput } from '../web.ts'

export const WebSearchTool: ToolRegistration = defineTool({
  name: 'web_search',
  description: WEB_SEARCH_DESCRIPTION,
  parameters: z.toJSONSchema(webSearchInput) as Record<string, unknown>,
  replay: 'safe',
  execute: async (args) => ({ output: [{ type: 'text', text: JSON.stringify(await searchWeb(webSearchInput.parse(args))) }] }),
})
