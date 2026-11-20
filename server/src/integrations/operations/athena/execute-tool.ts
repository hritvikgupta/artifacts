// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/athena/execute-tool.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { getErrorMessage } from '../../kit/errors.ts'
import type { AnyApiRouteContract, ContractBody } from '../../kit/contracts.ts'
import { awsAthenaBatchGetNamedQueryContract } from '../../contracts/aws/athena-batch-get-named-query.ts'
import { awsAthenaBatchGetPreparedStatementContract } from '../../contracts/aws/athena-batch-get-prepared-statement.ts'
import { awsAthenaBatchGetQueryExecutionContract } from '../../contracts/aws/athena-batch-get-query-execution.ts'
import { awsAthenaCreateNamedQueryContract } from '../../contracts/aws/athena-create-named-query.ts'
import { awsAthenaCreatePreparedStatementContract } from '../../contracts/aws/athena-create-prepared-statement.ts'
import { awsAthenaDeleteNamedQueryContract } from '../../contracts/aws/athena-delete-named-query.ts'
import { awsAthenaDeletePreparedStatementContract } from '../../contracts/aws/athena-delete-prepared-statement.ts'
import { awsAthenaGetDataCatalogContract } from '../../contracts/aws/athena-get-data-catalog.ts'
import { awsAthenaGetDatabaseContract } from '../../contracts/aws/athena-get-database.ts'
import { awsAthenaGetNamedQueryContract } from '../../contracts/aws/athena-get-named-query.ts'
import { awsAthenaGetPreparedStatementContract } from '../../contracts/aws/athena-get-prepared-statement.ts'
import { awsAthenaGetQueryExecutionContract } from '../../contracts/aws/athena-get-query-execution.ts'
import { awsAthenaGetQueryResultsContract } from '../../contracts/aws/athena-get-query-results.ts'
import { awsAthenaGetQueryRuntimeStatisticsContract } from '../../contracts/aws/athena-get-query-runtime-statistics.ts'
import { awsAthenaGetTableMetadataContract } from '../../contracts/aws/athena-get-table-metadata.ts'
import { awsAthenaGetWorkGroupContract } from '../../contracts/aws/athena-get-work-group.ts'
import { awsAthenaListDataCatalogsContract } from '../../contracts/aws/athena-list-data-catalogs.ts'
import { awsAthenaListDatabasesContract } from '../../contracts/aws/athena-list-databases.ts'
import { awsAthenaListNamedQueriesContract } from '../../contracts/aws/athena-list-named-queries.ts'
import { awsAthenaListPreparedStatementsContract } from '../../contracts/aws/athena-list-prepared-statements.ts'
import { awsAthenaListQueryExecutionsContract } from '../../contracts/aws/athena-list-query-executions.ts'
import { awsAthenaListTableMetadataContract } from '../../contracts/aws/athena-list-table-metadata.ts'
import { awsAthenaListWorkGroupsContract } from '../../contracts/aws/athena-list-work-groups.ts'
import { awsAthenaStartQueryContract } from '../../contracts/aws/athena-start-query.ts'
import { awsAthenaStopQueryContract } from '../../contracts/aws/athena-stop-query.ts'
import { awsAthenaUpdateNamedQueryContract } from '../../contracts/aws/athena-update-named-query.ts'
import { awsAthenaUpdatePreparedStatementContract } from '../../contracts/aws/athena-update-prepared-statement.ts'
import {
  executeAthenaBatchGetNamedQuery,
  executeAthenaBatchGetPreparedStatement,
  executeAthenaBatchGetQueryExecution,
  executeAthenaCreateNamedQuery,
  executeAthenaCreatePreparedStatement,
  executeAthenaDeleteNamedQuery,
  executeAthenaDeletePreparedStatement,
  executeAthenaGetDatabase,
  executeAthenaGetDataCatalog,
  executeAthenaGetNamedQuery,
  executeAthenaGetPreparedStatement,
  executeAthenaGetQueryExecution,
  executeAthenaGetQueryResults,
  executeAthenaGetQueryRuntimeStatistics,
  executeAthenaGetTableMetadata,
  executeAthenaGetWorkGroup,
  executeAthenaListDatabases,
  executeAthenaListDataCatalogs,
  executeAthenaListNamedQueries,
  executeAthenaListPreparedStatements,
  executeAthenaListQueryExecutions,
  executeAthenaListTableMetadata,
  executeAthenaListWorkGroups,
  executeAthenaStartQuery,
  executeAthenaStopQuery,
  executeAthenaUpdateNamedQuery,
  executeAthenaUpdatePreparedStatement,
} from './operations.ts'
import { parseInternalToolInput } from '../../kit/parse-input.ts'
import type { InternalToolOperationHandler } from '../../kit/tool-operations.ts'

async function executeOperation<C extends AnyApiRouteContract>(
  contract: C,
  input: unknown,
  execute: (input: ContractBody<C>, signal?: AbortSignal) => Promise<unknown>,
  fallbackError: string,
  signal?: AbortSignal
): Promise<Response> {
  signal?.throwIfAborted()
  const parsed = parseInternalToolInput(contract, input)
  if (!parsed.success) return parsed.response

  try {
    const result = await execute(parsed.data, signal)
    signal?.throwIfAborted()
    return Response.json(result)
  } catch (error) {
    signal?.throwIfAborted()
    return Response.json({ error: getErrorMessage(error, fallbackError) }, { status: 500 })
  }
}

export const executeAthenaTool: InternalToolOperationHandler = async ({
  toolId,
  input,
  signal,
}) => {
  signal?.throwIfAborted()
  switch (toolId) {
    case 'athena_batch_get_named_query':
      return executeOperation(
        awsAthenaBatchGetNamedQueryContract,
        input,
        executeAthenaBatchGetNamedQuery,
        'Failed to batch get Athena named queries',
        signal
      )
    case 'athena_batch_get_prepared_statement':
      return executeOperation(
        awsAthenaBatchGetPreparedStatementContract,
        input,
        executeAthenaBatchGetPreparedStatement,
        'Failed to batch get Athena prepared statements',
        signal
      )
    case 'athena_batch_get_query_execution':
      return executeOperation(
        awsAthenaBatchGetQueryExecutionContract,
        input,
        executeAthenaBatchGetQueryExecution,
        'Failed to batch get Athena query executions',
        signal
      )
    case 'athena_create_named_query':
      return executeOperation(
        awsAthenaCreateNamedQueryContract,
        input,
        executeAthenaCreateNamedQuery,
        'Failed to create Athena named query',
        signal
      )
    case 'athena_create_prepared_statement':
      return executeOperation(
        awsAthenaCreatePreparedStatementContract,
        input,
        executeAthenaCreatePreparedStatement,
        'Failed to create Athena prepared statement',
        signal
      )
    case 'athena_delete_named_query':
      return executeOperation(
        awsAthenaDeleteNamedQueryContract,
        input,
        executeAthenaDeleteNamedQuery,
        'Failed to delete Athena named query',
        signal
      )
    case 'athena_delete_prepared_statement':
      return executeOperation(
        awsAthenaDeletePreparedStatementContract,
        input,
        executeAthenaDeletePreparedStatement,
        'Failed to delete Athena prepared statement',
        signal
      )
    case 'athena_get_data_catalog':
      return executeOperation(
        awsAthenaGetDataCatalogContract,
        input,
        executeAthenaGetDataCatalog,
        'Failed to get Athena data catalog',
        signal
      )
    case 'athena_get_database':
      return executeOperation(
        awsAthenaGetDatabaseContract,
        input,
        executeAthenaGetDatabase,
        'Failed to get Athena database',
        signal
      )
    case 'athena_get_named_query':
      return executeOperation(
        awsAthenaGetNamedQueryContract,
        input,
        executeAthenaGetNamedQuery,
        'Failed to get Athena named query',
        signal
      )
    case 'athena_get_prepared_statement':
      return executeOperation(
        awsAthenaGetPreparedStatementContract,
        input,
        executeAthenaGetPreparedStatement,
        'Failed to get Athena prepared statement',
        signal
      )
    case 'athena_get_query_execution':
      return executeOperation(
        awsAthenaGetQueryExecutionContract,
        input,
        executeAthenaGetQueryExecution,
        'Failed to get Athena query execution',
        signal
      )
    case 'athena_get_query_results':
      return executeOperation(
        awsAthenaGetQueryResultsContract,
        input,
        executeAthenaGetQueryResults,
        'Failed to get Athena query results',
        signal
      )
    case 'athena_get_query_runtime_statistics':
      return executeOperation(
        awsAthenaGetQueryRuntimeStatisticsContract,
        input,
        executeAthenaGetQueryRuntimeStatistics,
        'Failed to get Athena query runtime statistics',
        signal
      )
    case 'athena_get_table_metadata':
      return executeOperation(
        awsAthenaGetTableMetadataContract,
        input,
        executeAthenaGetTableMetadata,
        'Failed to get Athena table metadata',
        signal
      )
    case 'athena_get_work_group':
      return executeOperation(
        awsAthenaGetWorkGroupContract,
        input,
        executeAthenaGetWorkGroup,
        'Failed to get Athena workgroup',
        signal
      )
    case 'athena_list_data_catalogs':
      return executeOperation(
        awsAthenaListDataCatalogsContract,
        input,
        executeAthenaListDataCatalogs,
        'Failed to list Athena data catalogs',
        signal
      )
    case 'athena_list_databases':
      return executeOperation(
        awsAthenaListDatabasesContract,
        input,
        executeAthenaListDatabases,
        'Failed to list Athena databases',
        signal
      )
    case 'athena_list_named_queries':
      return executeOperation(
        awsAthenaListNamedQueriesContract,
        input,
        executeAthenaListNamedQueries,
        'Failed to list Athena named queries',
        signal
      )
    case 'athena_list_prepared_statements':
      return executeOperation(
        awsAthenaListPreparedStatementsContract,
        input,
        executeAthenaListPreparedStatements,
        'Failed to list Athena prepared statements',
        signal
      )
    case 'athena_list_query_executions':
      return executeOperation(
        awsAthenaListQueryExecutionsContract,
        input,
        executeAthenaListQueryExecutions,
        'Failed to list Athena query executions',
        signal
      )
    case 'athena_list_table_metadata':
      return executeOperation(
        awsAthenaListTableMetadataContract,
        input,
        executeAthenaListTableMetadata,
        'Failed to list Athena table metadata',
        signal
      )
    case 'athena_list_work_groups':
      return executeOperation(
        awsAthenaListWorkGroupsContract,
        input,
        executeAthenaListWorkGroups,
        'Failed to list Athena workgroups',
        signal
      )
    case 'athena_start_query':
      return executeOperation(
        awsAthenaStartQueryContract,
        input,
        executeAthenaStartQuery,
        'Failed to start Athena query',
        signal
      )
    case 'athena_stop_query':
      return executeOperation(
        awsAthenaStopQueryContract,
        input,
        executeAthenaStopQuery,
        'Failed to stop Athena query',
        signal
      )
    case 'athena_update_named_query':
      return executeOperation(
        awsAthenaUpdateNamedQueryContract,
        input,
        executeAthenaUpdateNamedQuery,
        'Failed to update Athena named query',
        signal
      )
    case 'athena_update_prepared_statement':
      return executeOperation(
        awsAthenaUpdatePreparedStatementContract,
        input,
        executeAthenaUpdatePreparedStatement,
        'Failed to update Athena prepared statement',
        signal
      )
    default:
      return Response.json({ error: `Unsupported Athena tool: ${toolId}` }, { status: 500 })
  }
}
