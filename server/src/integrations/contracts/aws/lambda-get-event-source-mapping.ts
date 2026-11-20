// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-event-source-mapping.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const GetEventSourceMappingSchema = z.object({
  ...lambdaConnectionFields,
  uuid: z.string().min(1, 'uuid is required'),
})

const GetEventSourceMappingResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    eventSourceMapping: lambdaEventSourceMappingSchema,
  }),
})

export const awsLambdaGetEventSourceMappingContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-event-source-mapping',
  body: GetEventSourceMappingSchema,
  response: { mode: 'json', schema: GetEventSourceMappingResponseSchema },
})
export type AwsLambdaGetEventSourceMappingRequest = ContractBodyInput<
  typeof awsLambdaGetEventSourceMappingContract
>
export type AwsLambdaGetEventSourceMappingBody = ContractBody<
  typeof awsLambdaGetEventSourceMappingContract
>
export type AwsLambdaGetEventSourceMappingResponse = ContractJsonResponse<
  typeof awsLambdaGetEventSourceMappingContract
>
