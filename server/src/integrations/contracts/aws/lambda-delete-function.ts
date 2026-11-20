// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-delete-function.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const DeleteFunctionSchema = z.object({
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

const DeleteFunctionResponseSchema = lambdaMessageResponseSchema

export const awsLambdaDeleteFunctionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/delete-function',
  body: DeleteFunctionSchema,
  response: { mode: 'json', schema: DeleteFunctionResponseSchema },
})
export type AwsLambdaDeleteFunctionRequest = ContractBodyInput<
  typeof awsLambdaDeleteFunctionContract
>
export type AwsLambdaDeleteFunctionBody = ContractBody<typeof awsLambdaDeleteFunctionContract>
export type AwsLambdaDeleteFunctionResponse = ContractJsonResponse<
  typeof awsLambdaDeleteFunctionContract
>
