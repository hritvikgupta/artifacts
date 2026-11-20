// From Sim (github.com/simstudioai/sim, apps/sim/tools/arxiv/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { getAuthorPapersTool } from './get_author_papers.ts'
import { getPaperTool } from './get_paper.ts'
import { searchTool } from './search.ts'

export const arxivSearchTool = searchTool
export const arxivGetPaperTool = getPaperTool
export const arxivGetAuthorPapersTool = getAuthorPapersTool
