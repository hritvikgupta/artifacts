// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/mysql/operations.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { createMysqlConnection, type MysqlConnectionConfig } from './client.ts'
import {
  buildMysqlDeleteQuery,
  buildMysqlInsertQuery,
  buildMysqlUpdateQuery,
  introspectMysqlDatabase,
  queryMysql,
  validateMysqlQuery,
} from './queries.ts'
import type {
  MysqlDeleteInput,
  MysqlExecuteInput,
  MysqlInsertInput,
  MysqlIntrospectInput,
  MysqlQueryInput,
  MysqlUpdateInput,
} from './schema.ts'

export class MysqlOperationInputError extends Error {}

async function withMysqlConnection<TResult>(
  input: MysqlConnectionConfig,
  signal: AbortSignal | undefined,
  execute: (connection: Awaited<ReturnType<typeof createMysqlConnection>>) => Promise<TResult>
): Promise<TResult> {
  const connection = await createMysqlConnection(input, signal)
  try {
    return await execute(connection)
  } finally {
    await connection.end()
  }
}

function validateOperationQuery(query: string): void {
  const validation = validateMysqlQuery(query)
  if (!validation.isValid) {
    throw new MysqlOperationInputError(
      `Query validation failed: ${validation.error ?? 'Invalid query'}`
    )
  }
}

export function executeMysqlQuery(input: MysqlQueryInput, signal?: AbortSignal) {
  validateOperationQuery(input.query)

  return withMysqlConnection(input, signal, async (connection) => {
    const result = await queryMysql(connection, input.query, undefined, signal)
    return {
      message: `Query executed successfully. ${result.rowCount} row(s) returned.`,
      rows: result.rows,
      rowCount: result.rowCount,
    }
  })
}

export function executeMysqlStatement(input: MysqlExecuteInput, signal?: AbortSignal) {
  validateOperationQuery(input.query)

  return withMysqlConnection(input, signal, async (connection) => {
    const result = await queryMysql(connection, input.query, undefined, signal)
    return {
      message: `SQL executed successfully. ${result.rowCount} row(s) affected.`,
      rows: result.rows,
      rowCount: result.rowCount,
    }
  })
}

export function executeMysqlInsert(input: MysqlInsertInput, signal?: AbortSignal) {
  return withMysqlConnection(input, signal, async (connection) => {
    const { query, values } = buildMysqlInsertQuery(input.table, input.data)
    const result = await queryMysql(connection, query, values, signal)
    return {
      message: `Data inserted successfully. ${result.rowCount} row(s) affected.`,
      rows: result.rows,
      rowCount: result.rowCount,
    }
  })
}

export function executeMysqlUpdate(input: MysqlUpdateInput, signal?: AbortSignal) {
  return withMysqlConnection(input, signal, async (connection) => {
    const { query, values } = buildMysqlUpdateQuery(input.table, input.data, input.where)
    const result = await queryMysql(connection, query, values, signal)
    return {
      message: `Data updated successfully. ${result.rowCount} row(s) affected.`,
      rows: result.rows,
      rowCount: result.rowCount,
    }
  })
}

export function executeMysqlDelete(input: MysqlDeleteInput, signal?: AbortSignal) {
  return withMysqlConnection(input, signal, async (connection) => {
    const { query, values } = buildMysqlDeleteQuery(input.table, input.where)
    const result = await queryMysql(connection, query, values, signal)
    return {
      message: `Data deleted successfully. ${result.rowCount} row(s) affected.`,
      rows: result.rows,
      rowCount: result.rowCount,
    }
  })
}

export function executeMysqlIntrospection(input: MysqlIntrospectInput, signal?: AbortSignal) {
  return withMysqlConnection(input, signal, async (connection) => {
    const result = await introspectMysqlDatabase(connection, input.database, signal)
    return {
      message: `Schema introspection completed. Found ${result.tables.length} table(s) in database '${input.database}'.`,
      tables: result.tables,
      databases: result.databases,
    }
  })
}
