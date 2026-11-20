// From Sim (github.com/simstudioai/sim, apps/sim/tools/postgresql/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { deleteTool } from './delete.ts'
import { executeTool } from './execute.ts'
import { insertTool } from './insert.ts'
import { introspectTool } from './introspect.ts'
import { queryTool } from './query.ts'
import { updateTool } from './update.ts'

export const postgresDeleteTool = deleteTool
export const postgresExecuteTool = executeTool
export const postgresInsertTool = insertTool
export const postgresIntrospectTool = introspectTool
export const postgresQueryTool = queryTool
export const postgresUpdateTool = updateTool
