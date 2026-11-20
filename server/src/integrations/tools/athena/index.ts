// From Sim (github.com/simstudioai/sim, apps/sim/tools/athena/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { batchGetNamedQueryTool } from './batch_get_named_query.ts'
import { batchGetPreparedStatementTool } from './batch_get_prepared_statement.ts'
import { batchGetQueryExecutionTool } from './batch_get_query_execution.ts'
import { createNamedQueryTool } from './create_named_query.ts'
import { createPreparedStatementTool } from './create_prepared_statement.ts'
import { deleteNamedQueryTool } from './delete_named_query.ts'
import { deletePreparedStatementTool } from './delete_prepared_statement.ts'
import { getDataCatalogTool } from './get_data_catalog.ts'
import { getDatabaseTool } from './get_database.ts'
import { getNamedQueryTool } from './get_named_query.ts'
import { getPreparedStatementTool } from './get_prepared_statement.ts'
import { getQueryExecutionTool } from './get_query_execution.ts'
import { getQueryResultsTool } from './get_query_results.ts'
import { getQueryRuntimeStatisticsTool } from './get_query_runtime_statistics.ts'
import { getTableMetadataTool } from './get_table_metadata.ts'
import { getWorkGroupTool } from './get_work_group.ts'
import { listDataCatalogsTool } from './list_data_catalogs.ts'
import { listDatabasesTool } from './list_databases.ts'
import { listNamedQueriesTool } from './list_named_queries.ts'
import { listPreparedStatementsTool } from './list_prepared_statements.ts'
import { listQueryExecutionsTool } from './list_query_executions.ts'
import { listTableMetadataTool } from './list_table_metadata.ts'
import { listWorkGroupsTool } from './list_work_groups.ts'
import { startQueryTool } from './start_query.ts'
import { stopQueryTool } from './stop_query.ts'
import { updateNamedQueryTool } from './update_named_query.ts'
import { updatePreparedStatementTool } from './update_prepared_statement.ts'

export const athenaBatchGetNamedQueryTool = batchGetNamedQueryTool
export const athenaBatchGetPreparedStatementTool = batchGetPreparedStatementTool
export const athenaBatchGetQueryExecutionTool = batchGetQueryExecutionTool
export const athenaCreateNamedQueryTool = createNamedQueryTool
export const athenaCreatePreparedStatementTool = createPreparedStatementTool
export const athenaDeleteNamedQueryTool = deleteNamedQueryTool
export const athenaDeletePreparedStatementTool = deletePreparedStatementTool
export const athenaGetDataCatalogTool = getDataCatalogTool
export const athenaGetDatabaseTool = getDatabaseTool
export const athenaGetNamedQueryTool = getNamedQueryTool
export const athenaGetPreparedStatementTool = getPreparedStatementTool
export const athenaGetQueryExecutionTool = getQueryExecutionTool
export const athenaGetQueryResultsTool = getQueryResultsTool
export const athenaGetQueryRuntimeStatisticsTool = getQueryRuntimeStatisticsTool
export const athenaGetTableMetadataTool = getTableMetadataTool
export const athenaGetWorkGroupTool = getWorkGroupTool
export const athenaListDataCatalogsTool = listDataCatalogsTool
export const athenaListDatabasesTool = listDatabasesTool
export const athenaListNamedQueriesTool = listNamedQueriesTool
export const athenaListPreparedStatementsTool = listPreparedStatementsTool
export const athenaListQueryExecutionsTool = listQueryExecutionsTool
export const athenaListTableMetadataTool = listTableMetadataTool
export const athenaListWorkGroupsTool = listWorkGroupsTool
export const athenaStartQueryTool = startQueryTool
export const athenaStopQueryTool = stopQueryTool
export const athenaUpdateNamedQueryTool = updateNamedQueryTool
export const athenaUpdatePreparedStatementTool = updatePreparedStatementTool

export * from './types.ts'
