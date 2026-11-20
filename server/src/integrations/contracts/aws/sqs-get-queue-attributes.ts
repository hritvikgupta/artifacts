// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/sqs-get-queue-attributes.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  sqsConnectionFields,
  sqsQueueAttributeNameSchema,
  sqsQueueUrlField,
} from './sqs-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetQueueAttributesSchema = z.object({
  ...sqsConnectionFields,
  queueUrl: sqsQueueUrlField,
  attributeNames: z.array(sqsQueueAttributeNameSchema).nullish(),
})

const GetQueueAttributesResponseSchema = z.object({
  attributes: z.record(z.string(), z.string()),
})

export const awsSqsGetQueueAttributesContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/sqs/get-queue-attributes',
  body: GetQueueAttributesSchema,
  response: { mode: 'json', schema: GetQueueAttributesResponseSchema },
})
export type AwsSqsGetQueueAttributesRequest = ContractBodyInput<
  typeof awsSqsGetQueueAttributesContract
>
export type AwsSqsGetQueueAttributesBody = ContractBody<typeof awsSqsGetQueueAttributesContract>
export type AwsSqsGetQueueAttributesResponse = ContractJsonResponse<
  typeof awsSqsGetQueueAttributesContract
>
