// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-cancel-message-move-task.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const CancelMessageMoveTaskSchema = z.object({
  ...sqsConnectionFields,
  taskHandle: z.string().min(1, 'Task handle is required'),
})

const CancelMessageMoveTaskResponseSchema = z.object({
  message: z.string(),
  approximateNumberOfMessagesMoved: z.number().nullable(),
})

export const awsSqsCancelMessageMoveTaskContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/cancel-message-move-task',
  body: CancelMessageMoveTaskSchema,
  response: { mode: 'json', schema: CancelMessageMoveTaskResponseSchema },
})
export type AwsSqsCancelMessageMoveTaskRequest = ContractBodyInput<
  typeof awsSqsCancelMessageMoveTaskContract
>
export type AwsSqsCancelMessageMoveTaskBody = ContractBody<
  typeof awsSqsCancelMessageMoveTaskContract
>
export type AwsSqsCancelMessageMoveTaskResponse = ContractJsonResponse<
  typeof awsSqsCancelMessageMoveTaskContract
>
