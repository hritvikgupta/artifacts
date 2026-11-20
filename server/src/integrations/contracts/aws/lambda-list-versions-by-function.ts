// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-versions-by-function.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaFunctionConfigurationSchema,
  lambdaPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListVersionsByFunctionSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaPaginationFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const ListVersionsByFunctionResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    versions: z.array(lambdaFunctionConfigurationSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListVersionsByFunctionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-versions-by-function',
  body: ListVersionsByFunctionSchema,
  response: { mode: 'json', schema: ListVersionsByFunctionResponseSchema },
})
export type AwsLambdaListVersionsByFunctionRequest = ContractBodyInput<
  typeof awsLambdaListVersionsByFunctionContract
>
export type AwsLambdaListVersionsByFunctionBody = ContractBody<
  typeof awsLambdaListVersionsByFunctionContract
>
export type AwsLambdaListVersionsByFunctionResponse = ContractJsonResponse<
  typeof awsLambdaListVersionsByFunctionContract
>
