// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-start-message-move-task.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueArnSchema } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const StartMessageMoveTaskSchema = z.object({
  ...sqsConnectionFields,
  sourceArn: sqsQueueArnSchema,
  destinationArn: sqsQueueArnSchema.nullish(),
  maxNumberOfMessagesPerSecond: z
    .number()
    .int()
    .min(1, 'maxNumberOfMessagesPerSecond must be at least 1')
    .max(500, 'maxNumberOfMessagesPerSecond cannot exceed 500')
    .nullish(),
})

const StartMessageMoveTaskResponseSchema = z.object({
  message: z.string(),
  taskHandle: z.string().nullable(),
})

export const awsSqsStartMessageMoveTaskContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/start-message-move-task',
  body: StartMessageMoveTaskSchema,
  response: { mode: 'json', schema: StartMessageMoveTaskResponseSchema },
})
export type AwsSqsStartMessageMoveTaskRequest = ContractBodyInput<
  typeof awsSqsStartMessageMoveTaskContract
>
export type AwsSqsStartMessageMoveTaskBody = ContractBody<typeof awsSqsStartMessageMoveTaskContract>
export type AwsSqsStartMessageMoveTaskResponse = ContractJsonResponse<
  typeof awsSqsStartMessageMoveTaskContract
>
