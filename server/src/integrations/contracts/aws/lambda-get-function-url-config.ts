// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-function-url-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaFunctionUrlConfigSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetFunctionUrlConfigSchema = z.object({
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

const GetFunctionUrlConfigResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    functionUrlConfig: lambdaFunctionUrlConfigSchema,
  }),
})

export const awsLambdaGetFunctionUrlConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-function-url-config',
  body: GetFunctionUrlConfigSchema,
  response: { mode: 'json', schema: GetFunctionUrlConfigResponseSchema },
})
export type AwsLambdaGetFunctionUrlConfigRequest = ContractBodyInput<
  typeof awsLambdaGetFunctionUrlConfigContract
>
export type AwsLambdaGetFunctionUrlConfigBody = ContractBody<
  typeof awsLambdaGetFunctionUrlConfigContract
>
export type AwsLambdaGetFunctionUrlConfigResponse = ContractJsonResponse<
  typeof awsLambdaGetFunctionUrlConfigContract
>
