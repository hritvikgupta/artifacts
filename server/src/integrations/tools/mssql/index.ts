// From Sim (github.com/simstudioai/sim, apps/sim/tools/mssql/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { deleteTool } from './delete.ts'
import { executeTool } from './execute.ts'
import { insertTool } from './insert.ts'
import { introspectTool } from './introspect.ts'
import { queryTool } from './query.ts'
import { updateTool } from './update.ts'

export const mssqlDeleteTool = deleteTool
export const mssqlExecuteTool = executeTool
export const mssqlInsertTool = insertTool
export const mssqlIntrospectTool = introspectTool
export const mssqlQueryTool = queryTool
export const mssqlUpdateTool = updateTool
