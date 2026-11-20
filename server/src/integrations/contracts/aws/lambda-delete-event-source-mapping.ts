// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-delete-event-source-mapping.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaEventSourceMappingSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeleteEventSourceMappingSchema = z.object({
  ...lambdaConnectionFields,
  uuid: z.string().min(1, 'uuid is required'),
})

const DeleteEventSourceMappingResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    eventSourceMapping: lambdaEventSourceMappingSchema,
  }),
})

export const awsLambdaDeleteEventSourceMappingContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/delete-event-source-mapping',
  body: DeleteEventSourceMappingSchema,
  response: { mode: 'json', schema: DeleteEventSourceMappingResponseSchema },
})
export type AwsLambdaDeleteEventSourceMappingRequest = ContractBodyInput<
  typeof awsLambdaDeleteEventSourceMappingContract
>
export type AwsLambdaDeleteEventSourceMappingBody = ContractBody<
  typeof awsLambdaDeleteEventSourceMappingContract
>
export type AwsLambdaDeleteEventSourceMappingResponse = ContractJsonResponse<
  typeof awsLambdaDeleteEventSourceMappingContract
>
