// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/dynamodb/execute-tool.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { toError } from '../../kit/errors.ts'
import type { AnyApiRouteContract, ContractBody } from '../../kit/contracts.ts'
import { awsDynamodbDeleteContract } from '../../contracts/aws/dynamodb-delete.ts'
import { awsDynamodbGetContract } from '../../contracts/aws/dynamodb-get.ts'
import { awsDynamodbIntrospectContract } from '../../contracts/aws/dynamodb-introspect.ts'
import { awsDynamodbPutContract } from '../../contracts/aws/dynamodb-put.ts'
import { awsDynamodbQueryContract } from '../../contracts/aws/dynamodb-query.ts'
import { awsDynamodbScanContract } from '../../contracts/aws/dynamodb-scan.ts'
import { awsDynamodbUpdateContract } from '../../contracts/aws/dynamodb-update.ts'
import {
  executeDynamodbDelete,
  executeDynamodbGet,
  executeDynamodbIntrospect,
  executeDynamodbPut,
  executeDynamodbQuery,
  executeDynamodbScan,
  executeDynamodbUpdate,
} from './operations.ts'
import { parseInternalToolInput } from '../../kit/parse-input.ts'
import type { InternalToolOperationHandler } from '../../kit/tool-operations.ts'

interface DynamoDbErrorPolicy {
  fallback: string
  prefix?: string
}

async function executeOperation<C extends AnyApiRouteContract>(
  contract: C,
  input: unknown,
  execute: (input: ContractBody<C>, signal?: AbortSignal) => Promise<unknown>,
  errorPolicy: DynamoDbErrorPolicy,
  signal?: AbortSignal
): Promise<Response> {
  const parsed = parseInternalToolInput(contract, input)
  if (!parsed.success) return parsed.response

  try {
    const result = await execute(parsed.data, signal)
    signal?.throwIfAborted()
    return Response.json(result)
  } catch (error) {
    signal?.throwIfAborted()
    const message = toError(error).message || errorPolicy.fallback
    return Response.json(
      { error: errorPolicy.prefix ? `${errorPolicy.prefix}: ${message}` : message },
      { status: 500 }
    )
  }
}

export const executeDynamodbTool: InternalToolOperationHandler = async ({
  toolId,
  input,
  signal,
}) => {
  signal?.throwIfAborted()

  switch (toolId) {
    case 'dynamodb_delete':
      return executeOperation(
        awsDynamodbDeleteContract,
        input,
        executeDynamodbDelete,
        { fallback: 'DynamoDB delete failed' },
        signal
      )
    case 'dynamodb_get':
      return executeOperation(
        awsDynamodbGetContract,
        input,
        executeDynamodbGet,
        { fallback: 'DynamoDB get failed' },
        signal
      )
    case 'dynamodb_introspect':
      return executeOperation(
        awsDynamodbIntrospectContract,
        input,
        executeDynamodbIntrospect,
        { fallback: 'Unknown error occurred', prefix: 'DynamoDB introspection failed' },
        signal
      )
    case 'dynamodb_put':
      return executeOperation(
        awsDynamodbPutContract,
        input,
        executeDynamodbPut,
        { fallback: 'DynamoDB put failed' },
        signal
      )
    case 'dynamodb_query':
      return executeOperation(
        awsDynamodbQueryContract,
        input,
        executeDynamodbQuery,
        { fallback: 'DynamoDB query failed' },
        signal
      )
    case 'dynamodb_scan':
      return executeOperation(
        awsDynamodbScanContract,
        input,
        executeDynamodbScan,
        { fallback: 'DynamoDB scan failed' },
        signal
      )
    case 'dynamodb_update':
      return executeOperation(
        awsDynamodbUpdateContract,
        input,
        executeDynamodbUpdate,
        { fallback: 'DynamoDB update failed' },
        signal
      )
    default:
      return Response.json({ error: `Unsupported DynamoDB tool: ${toolId}` }, { status: 500 })
  }
}
