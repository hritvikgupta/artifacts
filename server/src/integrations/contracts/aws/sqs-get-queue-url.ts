// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-get-queue-url.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  sqsAwsAccountIdSchema,
  sqsConnectionFields,
  sqsQueueNameField,
} from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetQueueUrlSchema = z.object({
  ...sqsConnectionFields,
  queueName: sqsQueueNameField,
  queueOwnerAwsAccountId: sqsAwsAccountIdSchema.nullish(),
})

const GetQueueUrlResponseSchema = z.object({
  queueUrl: z.string().nullable(),
})

export const awsSqsGetQueueUrlContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/get-queue-url',
  body: GetQueueUrlSchema,
  response: { mode: 'json', schema: GetQueueUrlResponseSchema },
})
export type AwsSqsGetQueueUrlRequest = ContractBodyInput<typeof awsSqsGetQueueUrlContract>
export type AwsSqsGetQueueUrlBody = ContractBody<typeof awsSqsGetQueueUrlContract>
export type AwsSqsGetQueueUrlResponse = ContractJsonResponse<typeof awsSqsGetQueueUrlContract>
