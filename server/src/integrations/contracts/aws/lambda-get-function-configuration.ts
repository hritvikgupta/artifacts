// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-function-configuration.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaFunctionConfigurationSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetFunctionConfigurationSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  qualifier: z
    .string()
    .min(1, 'qualifier cannot be empty')
    .max(128, 'qualifier cannot exceed 128 characters')
    .optional(),
})

const GetFunctionConfigurationResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    configuration: lambdaFunctionConfigurationSchema,
  }),
})

export const awsLambdaGetFunctionConfigurationContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-function-configuration',
  body: GetFunctionConfigurationSchema,
  response: { mode: 'json', schema: GetFunctionConfigurationResponseSchema },
})
export type AwsLambdaGetFunctionConfigurationRequest = ContractBodyInput<
  typeof awsLambdaGetFunctionConfigurationContract
>
export type AwsLambdaGetFunctionConfigurationBody = ContractBody<
  typeof awsLambdaGetFunctionConfigurationContract
>
export type AwsLambdaGetFunctionConfigurationResponse = ContractJsonResponse<
  typeof awsLambdaGetFunctionConfigurationContract
>
