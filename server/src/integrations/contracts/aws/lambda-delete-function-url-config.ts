// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-delete-function-url-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaMessageResponseSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeleteFunctionUrlConfigSchema = z.object({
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

const DeleteFunctionUrlConfigResponseSchema = lambdaMessageResponseSchema

export const awsLambdaDeleteFunctionUrlConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/delete-function-url-config',
  body: DeleteFunctionUrlConfigSchema,
  response: { mode: 'json', schema: DeleteFunctionUrlConfigResponseSchema },
})
export type AwsLambdaDeleteFunctionUrlConfigRequest = ContractBodyInput<
  typeof awsLambdaDeleteFunctionUrlConfigContract
>
export type AwsLambdaDeleteFunctionUrlConfigBody = ContractBody<
  typeof awsLambdaDeleteFunctionUrlConfigContract
>
export type AwsLambdaDeleteFunctionUrlConfigResponse = ContractJsonResponse<
  typeof awsLambdaDeleteFunctionUrlConfigContract
>
