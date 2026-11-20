// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-list-message-move-tasks.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueArnSchema } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListMessageMoveTasksSchema = z.object({
  ...sqsConnectionFields,
  sourceArn: sqsQueueArnSchema,
  maxResults: z
    .number()
    .int()
    .min(1, 'maxResults must be at least 1')
    .max(10, 'maxResults cannot exceed 10')
    .nullish(),
})

const ListMessageMoveTasksResponseSchema = z.object({
  results: z.array(
    z.object({
      taskHandle: z.string().nullable(),
      status: z.string().nullable(),
      sourceArn: z.string().nullable(),
      destinationArn: z.string().nullable(),
      maxNumberOfMessagesPerSecond: z.number().nullable(),
      approximateNumberOfMessagesMoved: z.number().nullable(),
      approximateNumberOfMessagesToMove: z.number().nullable(),
      failureReason: z.string().nullable(),
      startedTimestamp: z.number().nullable(),
    })
  ),
  count: z.number(),
})

export const awsSqsListMessageMoveTasksContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/list-message-move-tasks',
  body: ListMessageMoveTasksSchema,
  response: { mode: 'json', schema: ListMessageMoveTasksResponseSchema },
})
export type AwsSqsListMessageMoveTasksRequest = ContractBodyInput<
  typeof awsSqsListMessageMoveTasksContract
>
export type AwsSqsListMessageMoveTasksBody = ContractBody<typeof awsSqsListMessageMoveTasksContract>
export type AwsSqsListMessageMoveTasksResponse = ContractJsonResponse<
  typeof awsSqsListMessageMoveTasksContract
>
