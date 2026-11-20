// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-alias.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaAliasSchema,
  lambdaConnectionFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetAliasSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  aliasName: z
    .string()
    .min(1, 'aliasName is required')
    .max(128, 'aliasName cannot exceed 128 characters')
    .regex(
      /^(?![0-9]+$)[a-zA-Z0-9-_]+$/,
      'aliasName may only contain letters, numbers, hyphens, and underscores, and cannot be all digits'
    ),
})

const GetAliasResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    alias: lambdaAliasSchema,
  }),
})

export const awsLambdaGetAliasContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-alias',
  body: GetAliasSchema,
  response: { mode: 'json', schema: GetAliasResponseSchema },
})
export type AwsLambdaGetAliasRequest = ContractBodyInput<typeof awsLambdaGetAliasContract>
export type AwsLambdaGetAliasBody = ContractBody<typeof awsLambdaGetAliasContract>
export type AwsLambdaGetAliasResponse = ContractJsonResponse<typeof awsLambdaGetAliasContract>
