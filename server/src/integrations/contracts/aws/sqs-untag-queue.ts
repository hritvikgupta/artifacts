// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-untag-queue.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueUrlField } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const UntagQueueSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
  tagKeys: z
    .array(z.string().min(1, 'Tag key cannot be empty'))
    .min(1, 'At least one tag key is required'),
})

const UntagQueueResponseSchema = z.object({
  message: z.string(),
})

export const awsSqsUntagQueueContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/untag-queue',
  body: UntagQueueSchema,
  response: { mode: 'json', schema: UntagQueueResponseSchema },
})
export type AwsSqsUntagQueueRequest = ContractBodyInput<typeof awsSqsUntagQueueContract>
export type AwsSqsUntagQueueBody = ContractBody<typeof awsSqsUntagQueueContract>
export type AwsSqsUntagQueueResponse = ContractJsonResponse<typeof awsSqsUntagQueueContract>
