// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-list-queue-tags.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueUrlField } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListQueueTagsSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
})

const ListQueueTagsResponseSchema = z.object({
  tags: z.record(z.string(), z.string()),
})

export const awsSqsListQueueTagsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/list-queue-tags',
  body: ListQueueTagsSchema,
  response: { mode: 'json', schema: ListQueueTagsResponseSchema },
})
export type AwsSqsListQueueTagsRequest = ContractBodyInput<typeof awsSqsListQueueTagsContract>
export type AwsSqsListQueueTagsBody = ContractBody<typeof awsSqsListQueueTagsContract>
export type AwsSqsListQueueTagsResponse = ContractJsonResponse<typeof awsSqsListQueueTagsContract>
