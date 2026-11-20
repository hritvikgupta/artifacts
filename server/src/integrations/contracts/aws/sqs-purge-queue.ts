// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-purge-queue.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueUrlField } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const PurgeQueueSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
})

const PurgeQueueResponseSchema = z.object({
  message: z.string(),
})

export const awsSqsPurgeQueueContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/purge-queue',
  body: PurgeQueueSchema,
  response: { mode: 'json', schema: PurgeQueueResponseSchema },
})
export type AwsSqsPurgeQueueRequest = ContractBodyInput<typeof awsSqsPurgeQueueContract>
export type AwsSqsPurgeQueueBody = ContractBody<typeof awsSqsPurgeQueueContract>
export type AwsSqsPurgeQueueResponse = ContractJsonResponse<typeof awsSqsPurgeQueueContract>
