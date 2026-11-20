// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-function.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const GetFunctionSchema = z.object({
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

const GetFunctionResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    configuration: lambdaFunctionConfigurationSchema.nullable(),
    tagsError: z
      .object({ errorCode: z.string().nullable(), message: z.string().nullable() })
      .nullable(),
    code: z
      .object({
        repositoryType: z.string().nullable(),
        location: z.string().nullable(),
        imageUri: z.string().nullable(),
        resolvedImageUri: z.string().nullable(),
        sourceKmsKeyArn: z.string().nullable(),
        error: z
          .object({ errorCode: z.string().nullable(), message: z.string().nullable() })
          .nullable(),
      })
      .nullable(),
    tags: z.record(z.string(), z.string()),
    reservedConcurrentExecutions: z.number().nullable(),
  }),
})

export const awsLambdaGetFunctionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-function',
  body: GetFunctionSchema,
  response: { mode: 'json', schema: GetFunctionResponseSchema },
})
export type AwsLambdaGetFunctionRequest = ContractBodyInput<typeof awsLambdaGetFunctionContract>
export type AwsLambdaGetFunctionBody = ContractBody<typeof awsLambdaGetFunctionContract>
export type AwsLambdaGetFunctionResponse = ContractJsonResponse<typeof awsLambdaGetFunctionContract>
