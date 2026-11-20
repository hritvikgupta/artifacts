// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-function-url-configs.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaFunctionUrlConfigSchema,
  lambdaSmallPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListFunctionUrlConfigsSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaSmallPaginationFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const ListFunctionUrlConfigsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    functionUrlConfigs: z.array(lambdaFunctionUrlConfigSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListFunctionUrlConfigsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-function-url-configs',
  body: ListFunctionUrlConfigsSchema,
  response: { mode: 'json', schema: ListFunctionUrlConfigsResponseSchema },
})
export type AwsLambdaListFunctionUrlConfigsRequest = ContractBodyInput<
  typeof awsLambdaListFunctionUrlConfigsContract
>
export type AwsLambdaListFunctionUrlConfigsBody = ContractBody<
  typeof awsLambdaListFunctionUrlConfigsContract
>
export type AwsLambdaListFunctionUrlConfigsResponse = ContractJsonResponse<
  typeof awsLambdaListFunctionUrlConfigsContract
>
