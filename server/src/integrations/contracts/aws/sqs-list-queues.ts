// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-list-queues.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListQueuesSchema = z.object({
  ...sqsConnectionFields,
  queueNamePrefix: z.string().nullish(),
  maxResults: z
    .number()
    .int()
    .min(1, 'maxResults must be at least 1')
    .max(1000, 'maxResults cannot exceed 1000')
    .nullish(),
  nextToken: z.string().nullish(),
})

const ListQueuesResponseSchema = z.object({
  queueUrls: z.array(z.string()),
  nextToken: z.string().nullable(),
  count: z.number(),
})

export const awsSqsListQueuesContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/list-queues',
  body: ListQueuesSchema,
  response: { mode: 'json', schema: ListQueuesResponseSchema },
})
export type AwsSqsListQueuesRequest = ContractBodyInput<typeof awsSqsListQueuesContract>
export type AwsSqsListQueuesBody = ContractBody<typeof awsSqsListQueuesContract>
export type AwsSqsListQueuesResponse = ContractJsonResponse<typeof awsSqsListQueuesContract>
