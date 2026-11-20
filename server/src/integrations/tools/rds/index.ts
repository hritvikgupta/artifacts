// From Sim (github.com/simstudioai/sim, apps/sim/tools/rds/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { deleteTool } from './delete.ts'
import { executeTool } from './execute.ts'
import { insertTool } from './insert.ts'
import { introspectTool } from './introspect.ts'
import { queryTool } from './query.ts'
import { updateTool } from './update.ts'

export const rdsDeleteTool = deleteTool
export const rdsExecuteTool = executeTool
export const rdsInsertTool = insertTool
export const rdsIntrospectTool = introspectTool
export const rdsQueryTool = queryTool
export const rdsUpdateTool = updateTool
