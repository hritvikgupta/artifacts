/** web_search: public facts from the web, the same search Artifacts' own agent has (artifact/web.ts). It only reads. */
import { z } from 'zod'
import { searchWeb, WEB_SEARCH_DESCRIPTION, webSearchInput } from '../../../artifact/web.ts'
import type { AgentTool } from './AgentTool.ts'

export class WebSearchTool implements AgentTool {
  readonly name = 'web_search'
  readonly description = WEB_SEARCH_DESCRIPTION
  readonly parameters = z.toJSONSchema(webSearchInput) as Record<string, unknown>
  readonly replay = 'safe' as const

  async run(args: Record<string, unknown>): Promise<unknown> {
    return searchWeb(webSearchInput.parse(args))
  }
}
