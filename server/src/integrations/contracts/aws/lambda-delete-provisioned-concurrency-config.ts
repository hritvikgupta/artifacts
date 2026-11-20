// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-delete-provisioned-concurrency-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const DeleteProvisionedConcurrencyConfigSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  qualifier: z
    .string()
    .min(1, 'qualifier is required')
    .max(128, 'qualifier cannot exceed 128 characters'),
})

const DeleteProvisionedConcurrencyConfigResponseSchema = lambdaMessageResponseSchema

export const awsLambdaDeleteProvisionedConcurrencyConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/delete-provisioned-concurrency-config',
  body: DeleteProvisionedConcurrencyConfigSchema,
  response: { mode: 'json', schema: DeleteProvisionedConcurrencyConfigResponseSchema },
})
export type AwsLambdaDeleteProvisionedConcurrencyConfigRequest = ContractBodyInput<
  typeof awsLambdaDeleteProvisionedConcurrencyConfigContract
>
export type AwsLambdaDeleteProvisionedConcurrencyConfigBody = ContractBody<
  typeof awsLambdaDeleteProvisionedConcurrencyConfigContract
>
export type AwsLambdaDeleteProvisionedConcurrencyConfigResponse = ContractJsonResponse<
  typeof awsLambdaDeleteProvisionedConcurrencyConfigContract
>
