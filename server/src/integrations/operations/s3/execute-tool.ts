// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/s3/execute-tool.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { getErrorMessage } from '../../kit/errors.ts'
import type { AnyApiRouteContract, ContractBody } from '../../kit/contracts.ts'
import { awsS3CopyObjectContract } from '../../contracts/aws/s3-copy-object.ts'
import { awsS3CreateBucketContract } from '../../contracts/aws/s3-create-bucket.ts'
import { awsS3DeleteBucketContract } from '../../contracts/aws/s3-delete-bucket.ts'
import { awsS3DeleteObjectContract } from '../../contracts/aws/s3-delete-object.ts'
import { awsS3DeleteObjectsContract } from '../../contracts/aws/s3-delete-objects.ts'
import { awsS3HeadObjectContract } from '../../contracts/aws/s3-head-object.ts'
import { awsS3ListBucketsContract } from '../../contracts/aws/s3-list-buckets.ts'
import { awsS3ListObjectsContract } from '../../contracts/aws/s3-list-objects.ts'
import { awsS3PresignedUrlContract } from '../../contracts/aws/s3-presigned-url.ts'
import { awsS3PutObjectContract } from '../../contracts/aws/s3-put-object.ts'
import { S3OperationError } from './errors.ts'
import {
  executeS3CopyObject,
  executeS3CreateBucket,
  executeS3DeleteBucket,
  executeS3DeleteObject,
  executeS3DeleteObjects,
  executeS3HeadObject,
  executeS3ListBuckets,
  executeS3ListObjects,
  executeS3PresignedUrl,
  executeS3PutObject,
  type S3OperationContext,
} from './operations.ts'
import { parseInternalToolInput } from '../../kit/parse-input.ts'
import type { InternalToolOperationHandler } from '../../kit/tool-operations.ts'

async function executeOperation<C extends AnyApiRouteContract>(
  contract: C,
  input: unknown,
  execute: (input: ContractBody<C>) => Promise<unknown>,
  signal?: AbortSignal
): Promise<Response> {
  signal?.throwIfAborted()
  const parsed = parseInternalToolInput(contract, input)
  if (!parsed.success) return parsed.response

  try {
    const result = await execute(parsed.data)
    signal?.throwIfAborted()
    return Response.json(result)
  } catch (error) {
    signal?.throwIfAborted()
    const status = error instanceof S3OperationError ? error.status : 500
    return Response.json(
      { success: false, error: getErrorMessage(error, 'Internal server error') },
      { status }
    )
  }
}

export const executeS3Tool: InternalToolOperationHandler = async (request) => {
  const { toolId, input, context, headers, requestId, signal } = request
  const operationContext: S3OperationContext = {
    headers,
    requestId,
    signal,
    userId: context.userId,
  }
  switch (toolId) {
    case 's3_copy_object':
      return executeOperation(
        awsS3CopyObjectContract,
        input,
        (input) => executeS3CopyObject(input, signal),
        signal
      )
    case 's3_create_bucket':
      return executeOperation(
        awsS3CreateBucketContract,
        input,
        (input) => executeS3CreateBucket(input, signal),
        signal
      )
    case 's3_delete_bucket':
      return executeOperation(
        awsS3DeleteBucketContract,
        input,
        (input) => executeS3DeleteBucket(input, signal),
        signal
      )
    case 's3_delete_object':
      return executeOperation(
        awsS3DeleteObjectContract,
        input,
        (input) => executeS3DeleteObject(input, signal),
        signal
      )
    case 's3_delete_objects':
      return executeOperation(
        awsS3DeleteObjectsContract,
        input,
        (input) => executeS3DeleteObjects(input, signal),
        signal
      )
    case 's3_head_object':
      return executeOperation(
        awsS3HeadObjectContract,
        input,
        (input) => executeS3HeadObject(input, signal),
        signal
      )
    case 's3_list_buckets':
      return executeOperation(
        awsS3ListBucketsContract,
        input,
        (input) => executeS3ListBuckets(input, signal),
        signal
      )
    case 's3_list_objects':
      return executeOperation(
        awsS3ListObjectsContract,
        input,
        (input) => executeS3ListObjects(input, signal),
        signal
      )
    case 's3_presigned_url':
      return executeOperation(
        awsS3PresignedUrlContract,
        input,
        (input) => executeS3PresignedUrl(input, signal),
        signal
      )
    case 's3_put_object':
      return executeOperation(
        awsS3PutObjectContract,
        input,
        (input) => executeS3PutObject(input, operationContext),
        signal
      )
    default:
      return Response.json(
        { success: false, error: `Unsupported S3 tool: ${toolId}` },
        { status: 500 }
      )
  }
}
