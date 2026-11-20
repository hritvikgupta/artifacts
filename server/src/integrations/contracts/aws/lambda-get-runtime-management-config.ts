// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-runtime-management-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetRuntimeManagementConfigSchema = z.object({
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

const GetRuntimeManagementConfigResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    updateRuntimeOn: z.string().nullable(),
    runtimeVersionArn: z.string().nullable(),
    functionArn: z.string().nullable(),
  }),
})

export const awsLambdaGetRuntimeManagementConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-runtime-management-config',
  body: GetRuntimeManagementConfigSchema,
  response: { mode: 'json', schema: GetRuntimeManagementConfigResponseSchema },
})
export type AwsLambdaGetRuntimeManagementConfigRequest = ContractBodyInput<
  typeof awsLambdaGetRuntimeManagementConfigContract
>
export type AwsLambdaGetRuntimeManagementConfigBody = ContractBody<
  typeof awsLambdaGetRuntimeManagementConfigContract
>
export type AwsLambdaGetRuntimeManagementConfigResponse = ContractJsonResponse<
  typeof awsLambdaGetRuntimeManagementConfigContract
>
