// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-layer-versions.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaLayerVersionSchema,
  lambdaSmallPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListLayerVersionsSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaSmallPaginationFields,
  layerName: z
    .string()
    .min(1, 'layerName is required')
    .max(140, 'layerName cannot exceed 140 characters')
    .regex(
      /^(arn:[a-zA-Z0-9-]+:lambda:[a-zA-Z0-9-]+:\d{12}:layer:[a-zA-Z0-9-_]+)$|^[a-zA-Z0-9-_]+$/,
      'layerName must be a layer name or a layer ARN'
    ),
  compatibleRuntime: z.string().optional(),
  compatibleArchitecture: z.enum(['x86_64', 'arm64']).optional(),
})

const ListLayerVersionsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    layerVersions: z.array(lambdaLayerVersionSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListLayerVersionsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-layer-versions',
  body: ListLayerVersionsSchema,
  response: { mode: 'json', schema: ListLayerVersionsResponseSchema },
})
export type AwsLambdaListLayerVersionsRequest = ContractBodyInput<
  typeof awsLambdaListLayerVersionsContract
>
export type AwsLambdaListLayerVersionsBody = ContractBody<typeof awsLambdaListLayerVersionsContract>
export type AwsLambdaListLayerVersionsResponse = ContractJsonResponse<
  typeof awsLambdaListLayerVersionsContract
>
