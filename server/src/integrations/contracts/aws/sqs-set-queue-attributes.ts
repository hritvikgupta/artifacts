// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-set-queue-attributes.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  sqsConnectionFields,
  sqsQueueUrlField,
  sqsSetQueueAttributesSchema,
} from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const SetQueueAttributesSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
  attributes: sqsSetQueueAttributesSchema.refine(
    (value) => Object.keys(value).length > 0,
    'At least one queue attribute is required'
  ),
})

const SetQueueAttributesResponseSchema = z.object({
  message: z.string(),
})

export const awsSqsSetQueueAttributesContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/set-queue-attributes',
  body: SetQueueAttributesSchema,
  response: { mode: 'json', schema: SetQueueAttributesResponseSchema },
})
export type AwsSqsSetQueueAttributesRequest = ContractBodyInput<
  typeof awsSqsSetQueueAttributesContract
>
export type AwsSqsSetQueueAttributesBody = ContractBody<typeof awsSqsSetQueueAttributesContract>
export type AwsSqsSetQueueAttributesResponse = ContractJsonResponse<
  typeof awsSqsSetQueueAttributesContract
>
