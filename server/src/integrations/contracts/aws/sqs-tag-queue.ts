// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-tag-queue.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  sqsConnectionFields,
  sqsQueueUrlField,
  sqsTagsSchema,
} from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const TagQueueSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
  tags: sqsTagsSchema.refine(
    (value) => Object.keys(value).length > 0,
    'At least one tag is required'
  ),
})

const TagQueueResponseSchema = z.object({
  message: z.string(),
})

export const awsSqsTagQueueContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/tag-queue',
  body: TagQueueSchema,
  response: { mode: 'json', schema: TagQueueResponseSchema },
})
export type AwsSqsTagQueueRequest = ContractBodyInput<typeof awsSqsTagQueueContract>
export type AwsSqsTagQueueBody = ContractBody<typeof awsSqsTagQueueContract>
export type AwsSqsTagQueueResponse = ContractJsonResponse<typeof awsSqsTagQueueContract>
