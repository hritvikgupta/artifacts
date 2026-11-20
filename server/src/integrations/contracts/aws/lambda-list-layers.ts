// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-layers.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaLayerSchema,
  lambdaSmallPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListLayersSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaSmallPaginationFields,
  compatibleRuntime: z.string().optional(),
  compatibleArchitecture: z.enum(['x86_64', 'arm64']).optional(),
})

const ListLayersResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    layers: z.array(lambdaLayerSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListLayersContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-layers',
  body: ListLayersSchema,
  response: { mode: 'json', schema: ListLayersResponseSchema },
})
export type AwsLambdaListLayersRequest = ContractBodyInput<typeof awsLambdaListLayersContract>
export type AwsLambdaListLayersBody = ContractBody<typeof awsLambdaListLayersContract>
export type AwsLambdaListLayersResponse = ContractJsonResponse<typeof awsLambdaListLayersContract>
