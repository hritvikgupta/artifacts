// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-function-recursion-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetFunctionRecursionConfigSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const GetFunctionRecursionConfigResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    recursiveLoop: z.string().nullable(),
  }),
})

export const awsLambdaGetFunctionRecursionConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-function-recursion-config',
  body: GetFunctionRecursionConfigSchema,
  response: { mode: 'json', schema: GetFunctionRecursionConfigResponseSchema },
})
export type AwsLambdaGetFunctionRecursionConfigRequest = ContractBodyInput<
  typeof awsLambdaGetFunctionRecursionConfigContract
>
export type AwsLambdaGetFunctionRecursionConfigBody = ContractBody<
  typeof awsLambdaGetFunctionRecursionConfigContract
>
export type AwsLambdaGetFunctionRecursionConfigResponse = ContractJsonResponse<
  typeof awsLambdaGetFunctionRecursionConfigContract
>
