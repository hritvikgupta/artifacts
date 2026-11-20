// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-delete-queue.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueUrlField } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeleteQueueSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
})

const DeleteQueueResponseSchema = z.object({
  message: z.string(),
})

export const awsSqsDeleteQueueContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/delete-queue',
  body: DeleteQueueSchema,
  response: { mode: 'json', schema: DeleteQueueResponseSchema },
})
export type AwsSqsDeleteQueueRequest = ContractBodyInput<typeof awsSqsDeleteQueueContract>
export type AwsSqsDeleteQueueBody = ContractBody<typeof awsSqsDeleteQueueContract>
export type AwsSqsDeleteQueueResponse = ContractJsonResponse<typeof awsSqsDeleteQueueContract>
