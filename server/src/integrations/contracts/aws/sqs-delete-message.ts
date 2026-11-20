// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-delete-message.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sqsConnectionFields, sqsQueueUrlField } from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeleteMessageSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
  receiptHandle: z.string().min(1, 'Receipt handle is required'),
})

const DeleteMessageResponseSchema = z.object({
  message: z.string(),
})

export const awsSqsDeleteMessageContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/delete-message',
  body: DeleteMessageSchema,
  response: { mode: 'json', schema: DeleteMessageResponseSchema },
})
export type AwsSqsDeleteMessageRequest = ContractBodyInput<typeof awsSqsDeleteMessageContract>
export type AwsSqsDeleteMessageBody = ContractBody<typeof awsSqsDeleteMessageContract>
export type AwsSqsDeleteMessageResponse = ContractJsonResponse<typeof awsSqsDeleteMessageContract>
