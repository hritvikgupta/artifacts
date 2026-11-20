// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-function-event-invoke-configs.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaEventInvokeConfigSchema,
  lambdaSmallPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListFunctionEventInvokeConfigsSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaSmallPaginationFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const ListFunctionEventInvokeConfigsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    eventInvokeConfigs: z.array(lambdaEventInvokeConfigSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListFunctionEventInvokeConfigsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-function-event-invoke-configs',
  body: ListFunctionEventInvokeConfigsSchema,
  response: { mode: 'json', schema: ListFunctionEventInvokeConfigsResponseSchema },
})
export type AwsLambdaListFunctionEventInvokeConfigsRequest = ContractBodyInput<
  typeof awsLambdaListFunctionEventInvokeConfigsContract
>
export type AwsLambdaListFunctionEventInvokeConfigsBody = ContractBody<
  typeof awsLambdaListFunctionEventInvokeConfigsContract
>
export type AwsLambdaListFunctionEventInvokeConfigsResponse = ContractJsonResponse<
  typeof awsLambdaListFunctionEventInvokeConfigsContract
>
