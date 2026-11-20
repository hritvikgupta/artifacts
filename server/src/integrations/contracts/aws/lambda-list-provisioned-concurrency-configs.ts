// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-provisioned-concurrency-configs.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaProvisionedConcurrencySchema,
  lambdaSmallPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListProvisionedConcurrencyConfigsSchema = z.object({
  ...lambdaConnectionFields,
  ...lambdaSmallPaginationFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const ListProvisionedConcurrencyConfigsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    provisionedConcurrencyConfigs: z.array(lambdaProvisionedConcurrencySchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListProvisionedConcurrencyConfigsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-provisioned-concurrency-configs',
  body: ListProvisionedConcurrencyConfigsSchema,
  response: { mode: 'json', schema: ListProvisionedConcurrencyConfigsResponseSchema },
})
export type AwsLambdaListProvisionedConcurrencyConfigsRequest = ContractBodyInput<
  typeof awsLambdaListProvisionedConcurrencyConfigsContract
>
export type AwsLambdaListProvisionedConcurrencyConfigsBody = ContractBody<
  typeof awsLambdaListProvisionedConcurrencyConfigsContract
>
export type AwsLambdaListProvisionedConcurrencyConfigsResponse = ContractJsonResponse<
  typeof awsLambdaListProvisionedConcurrencyConfigsContract
>
