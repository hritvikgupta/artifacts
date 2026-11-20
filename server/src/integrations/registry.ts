/**
 * The integrations' tools by integration (shared/integrations.ts): Sim's tool definitions (tools/<service>/) and, for
 * the services that run in process, Sim's operation handler for them (operations/<service>/execute-tool.ts).
 */
import { INTEGRATIONS } from '../../../shared/integrations.ts'
import type { ExecutableToolConfig } from './kit/types.ts'
import type { InternalToolOperationHandler } from './kit/tool-operations.ts'
import * as arxiv from './tools/arxiv/index.ts'
import * as athena from './tools/athena/index.ts'
import * as clickhouse from './tools/clickhouse/index.ts'
import * as cloudwatch from './tools/cloudwatch/index.ts'
import * as databricks from './tools/databricks/index.ts'
import * as duckduckgo from './tools/duckduckgo/index.ts'
import * as dynamodb from './tools/dynamodb/index.ts'
import * as elasticsearch from './tools/elasticsearch/index.ts'
import * as google_bigquery from './tools/google_bigquery/index.ts'
import * as http from './tools/http/index.ts'
import * as lambda from './tools/lambda/index.ts'
import * as mongodb from './tools/mongodb/index.ts'
import * as mssql from './tools/mssql/index.ts'
import * as mysql from './tools/mysql/index.ts'
import * as oracledb from './tools/oracledb/index.ts'
import * as pinecone from './tools/pinecone/index.ts'
import * as postgresql from './tools/postgresql/index.ts'
import * as rds from './tools/rds/index.ts'
import * as redis from './tools/redis/index.ts'
import * as s3 from './tools/s3/index.ts'
import * as ses from './tools/ses/index.ts'
import * as snowflake from './tools/snowflake/index.ts'
import * as sqs from './tools/sqs/index.ts'
import * as supabase from './tools/supabase/index.ts'
import * as textract from './tools/textract/index.ts'
import * as wikipedia from './tools/wikipedia/index.ts'
import { executeAthenaTool } from './operations/athena/execute-tool.ts'
import { executeClickHouseTool } from './operations/clickhouse/execute-tool.ts'
import { executeCloudwatchTool } from './operations/cloudwatch/execute-tool.ts'
import { executeDynamodbTool } from './operations/dynamodb/execute-tool.ts'
import { executeLambdaTool } from './operations/lambda/execute-tool.ts'
import { executeMongodbTool } from './operations/mongodb/execute-tool.ts'
import { executeMssqlTool } from './operations/mssql/execute-tool.ts'
import { executeMysqlTool } from './operations/mysql/execute-tool.ts'
import { executeOracledbTool } from './operations/oracledb/execute-tool.ts'
import { executePostgresqlTool } from './operations/postgresql/execute-tool.ts'
import { executeRdsTool } from './operations/rds/execute-tool.ts'
import { executeRedisTool } from './operations/redis/execute-tool.ts'
import { executeS3Tool } from './operations/s3/execute-tool.ts'
import { executeSesTool } from './operations/ses/execute-tool.ts'
import { executeSqsTool } from './operations/sqs/execute-tool.ts'
import { executeSupabaseTool } from './operations/supabase/execute-tool.ts'
import { executeTextractTool } from './operations/textract/execute-tool.ts'

const MODULES: Record<string, Record<string, unknown>> = {
  arxiv, athena, clickhouse, cloudwatch, databricks, duckduckgo, dynamodb, elasticsearch, google_bigquery, http, lambda, mongodb, mssql, mysql, oracledb, pinecone, postgresql, rds, redis, s3, ses, snowflake, sqs, supabase, textract, wikipedia,
}

/** The in-process operations of each integration that has them. */
export const OPERATIONS: Record<string, InternalToolOperationHandler> = {
  athena: executeAthenaTool,
  clickhouse: executeClickHouseTool,
  cloudwatch: executeCloudwatchTool,
  dynamodb: executeDynamodbTool,
  lambda: executeLambdaTool,
  mongodb: executeMongodbTool,
  mssql: executeMssqlTool,
  mysql: executeMysqlTool,
  oracledb: executeOracledbTool,
  postgresql: executePostgresqlTool,
  rds: executeRdsTool,
  redis: executeRedisTool,
  s3: executeS3Tool,
  ses: executeSesTool,
  sqs: executeSqsTool,
  supabase: executeSupabaseTool,
  textract: executeTextractTool,
}

const isTool = (v: unknown): v is ExecutableToolConfig => !!v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string' && typeof (v as { params?: unknown }).params === 'object'

/** Each integration's tools, by id, in the order of their ids (an index may export one tool under two names). */
export const TOOLS_OF: Record<string, ExecutableToolConfig[]> = Object.fromEntries(
  INTEGRATIONS.map((i) => {
    const byId = new Map<string, ExecutableToolConfig>()
    for (const v of Object.values(MODULES[i.id] ?? {})) if (isTool(v)) byId.set(v.id, v)
    return [i.id, [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))]
  }),
)

/** A tool by its id, with its integration. */
export const TOOL_BY_ID: Map<string, { integration: string; tool: ExecutableToolConfig }> = new Map(
  Object.entries(TOOLS_OF).flatMap(([integration, tools]) => tools.map((tool) => [tool.id, { integration, tool }] as const)),
)
