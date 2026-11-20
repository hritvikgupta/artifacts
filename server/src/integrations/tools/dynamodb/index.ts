// From Sim (github.com/simstudioai/sim, apps/sim/tools/dynamodb/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { deleteTool } from './delete.ts'
import { getTool } from './get.ts'
import { introspectTool } from './introspect.ts'
import { putTool } from './put.ts'
import { queryTool } from './query.ts'
import { scanTool } from './scan.ts'
import { updateTool } from './update.ts'

export const dynamodbDeleteTool = deleteTool
export const dynamodbGetTool = getTool
export const dynamodbIntrospectTool = introspectTool
export const dynamodbPutTool = putTool
export const dynamodbQueryTool = queryTool
export const dynamodbScanTool = scanTool
export const dynamodbUpdateTool = updateTool

export * from './types.ts'
