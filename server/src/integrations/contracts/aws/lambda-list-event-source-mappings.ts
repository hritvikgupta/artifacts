// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-event-source-mappings.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaEventSourceMappingSchema,
  lambdaPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListEventSourceMappingsSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaPaginationFields,
  functionName: z
    .string()
    .min(1, 'functionName cannot be empty')
    .max(256, 'functionName cannot exceed 256 characters')
    .optional(),
  eventSourceArn: z.string().min(1, 'eventSourceArn cannot be empty').optional(),
})

const ListEventSourceMappingsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    eventSourceMappings: z.array(lambdaEventSourceMappingSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListEventSourceMappingsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-event-source-mappings',
  body: ListEventSourceMappingsSchema,
  response: { mode: 'json', schema: ListEventSourceMappingsResponseSchema },
})
export type AwsLambdaListEventSourceMappingsRequest = ContractBodyInput<
  typeof awsLambdaListEventSourceMappingsContract
>
export type AwsLambdaListEventSourceMappingsBody = ContractBody<
  typeof awsLambdaListEventSourceMappingsContract
>
export type AwsLambdaListEventSourceMappingsResponse = ContractJsonResponse<
  typeof awsLambdaListEventSourceMappingsContract
>
