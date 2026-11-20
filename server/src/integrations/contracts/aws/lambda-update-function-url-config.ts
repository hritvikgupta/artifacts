// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-update-function-url-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const UpdateFunctionUrlConfigSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  authType: z.enum(['NONE', 'AWS_IAM']).optional(),
  qualifier: z
    .string()
    .min(1, 'qualifier cannot be empty')
    .max(128, 'qualifier cannot exceed 128 characters')
    .optional(),
  invokeMode: z.enum(['BUFFERED', 'RESPONSE_STREAM']).optional(),
  corsAllowCredentials: z.boolean().optional(),
  corsAllowOrigins: z.array(z.string()).optional(),
  corsAllowMethods: z.array(z.string()).optional(),
  corsAllowHeaders: z.array(z.string()).optional(),
  corsExposeHeaders: z.array(z.string()).optional(),
  corsMaxAge: z.number().int().min(0).max(86400).optional(),
})

const UpdateFunctionUrlConfigResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    functionUrlConfig: lambdaFunctionUrlConfigSchema,
  }),
})

export const awsLambdaUpdateFunctionUrlConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/update-function-url-config',
  body: UpdateFunctionUrlConfigSchema,
  response: { mode: 'json', schema: UpdateFunctionUrlConfigResponseSchema },
})
export type AwsLambdaUpdateFunctionUrlConfigRequest = ContractBodyInput<
  typeof awsLambdaUpdateFunctionUrlConfigContract
>
export type AwsLambdaUpdateFunctionUrlConfigBody = ContractBody<
  typeof awsLambdaUpdateFunctionUrlConfigContract
>
export type AwsLambdaUpdateFunctionUrlConfigResponse = ContractJsonResponse<
  typeof awsLambdaUpdateFunctionUrlConfigContract
>
