// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-aliases.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaAliasSchema,
  lambdaConnectionFields,
  lambdaPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListAliasesSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaPaginationFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  aliasFunctionVersion: z.string().optional(),
})

const ListAliasesResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    aliases: z.array(lambdaAliasSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListAliasesContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-aliases',
  body: ListAliasesSchema,
  response: { mode: 'json', schema: ListAliasesResponseSchema },
})
export type AwsLambdaListAliasesRequest = ContractBodyInput<typeof awsLambdaListAliasesContract>
export type AwsLambdaListAliasesBody = ContractBody<typeof awsLambdaListAliasesContract>
export type AwsLambdaListAliasesResponse = ContractJsonResponse<typeof awsLambdaListAliasesContract>
