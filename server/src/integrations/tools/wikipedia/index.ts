// From Sim (github.com/simstudioai/sim, apps/sim/tools/wikipedia/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { pageContentTool } from './content.ts'
import { randomPageTool } from './random.ts'
import { searchTool } from './search.ts'
import { pageSummaryTool } from './summary.ts'

export const wikipediaPageSummaryTool = pageSummaryTool
export const wikipediaSearchTool = searchTool
export const wikipediaPageContentTool = pageContentTool
export const wikipediaRandomPageTool = randomPageTool
