// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-create-queue.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  sqsConnectionFields,
  sqsCreateQueueAttributesSchema,
  sqsQueueNameField,
  sqsTagsSchema,
} from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const CreateQueueSchema = z.object({
  ...sqsConnectionFields,
  queueName: sqsQueueNameField,
  attributes: sqsCreateQueueAttributesSchema.nullish(),
  tags: sqsTagsSchema.nullish(),
})

const CreateQueueResponseSchema = z.object({
  message: z.string(),
  queueUrl: z.string().nullable(),
})

export const awsSqsCreateQueueContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/create-queue',
  body: CreateQueueSchema,
  response: { mode: 'json', schema: CreateQueueResponseSchema },
})
export type AwsSqsCreateQueueRequest = ContractBodyInput<typeof awsSqsCreateQueueContract>
export type AwsSqsCreateQueueBody = ContractBody<typeof awsSqsCreateQueueContract>
export type AwsSqsCreateQueueResponse = ContractJsonResponse<typeof awsSqsCreateQueueContract>
