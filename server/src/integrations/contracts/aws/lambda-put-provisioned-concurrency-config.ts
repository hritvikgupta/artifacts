// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-put-provisioned-concurrency-config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaProvisionedConcurrencySchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const PutProvisionedConcurrencyConfigSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  qualifier: z
    .string()
    .min(1, 'qualifier is required')
    .max(128, 'qualifier cannot exceed 128 characters'),
  provisionedConcurrentExecutions: z
    .number()
    .int()
    .min(1, 'provisionedConcurrentExecutions must be at least 1'),
})

const PutProvisionedConcurrencyConfigResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    provisionedConcurrency: lambdaProvisionedConcurrencySchema,
  }),
})

export const awsLambdaPutProvisionedConcurrencyConfigContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/put-provisioned-concurrency-config',
  body: PutProvisionedConcurrencyConfigSchema,
  response: { mode: 'json', schema: PutProvisionedConcurrencyConfigResponseSchema },
})
export type AwsLambdaPutProvisionedConcurrencyConfigRequest = ContractBodyInput<
  typeof awsLambdaPutProvisionedConcurrencyConfigContract
>
export type AwsLambdaPutProvisionedConcurrencyConfigBody = ContractBody<
  typeof awsLambdaPutProvisionedConcurrencyConfigContract
>
export type AwsLambdaPutProvisionedConcurrencyConfigResponse = ContractJsonResponse<
  typeof awsLambdaPutProvisionedConcurrencyConfigContract
>
