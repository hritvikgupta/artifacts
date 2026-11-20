// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-delete-alias.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const DeleteAliasSchema = z.object({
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

const DeleteAliasResponseSchema = lambdaMessageResponseSchema

export const awsLambdaDeleteAliasContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/delete-alias',
  body: DeleteAliasSchema,
  response: { mode: 'json', schema: DeleteAliasResponseSchema },
})
export type AwsLambdaDeleteAliasRequest = ContractBodyInput<typeof awsLambdaDeleteAliasContract>
export type AwsLambdaDeleteAliasBody = ContractBody<typeof awsLambdaDeleteAliasContract>
export type AwsLambdaDeleteAliasResponse = ContractJsonResponse<typeof awsLambdaDeleteAliasContract>
