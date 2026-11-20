// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-put-function-recursion-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const PutFunctionRecursionConfigSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  recursiveLoop: z.enum(['Allow', 'Terminate']),
})

const PutFunctionRecursionConfigResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    recursiveLoop: z.string().nullable(),
  }),
})

export const awsLambdaPutFunctionRecursionConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/put-function-recursion-config',
  body: PutFunctionRecursionConfigSchema,
  response: { mode: 'json', schema: PutFunctionRecursionConfigResponseSchema },
})
export type AwsLambdaPutFunctionRecursionConfigRequest = ContractBodyInput<
  typeof awsLambdaPutFunctionRecursionConfigContract
>
export type AwsLambdaPutFunctionRecursionConfigBody = ContractBody<
  typeof awsLambdaPutFunctionRecursionConfigContract
>
export type AwsLambdaPutFunctionRecursionConfigResponse = ContractJsonResponse<
  typeof awsLambdaPutFunctionRecursionConfigContract
>
