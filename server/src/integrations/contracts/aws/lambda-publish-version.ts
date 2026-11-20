// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-publish-version.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaFunctionConfigurationSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const PublishVersionSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  codeSha256: z.string().optional(),
  description: z.string().max(256, 'description cannot exceed 256 characters').optional(),
  revisionId: z.string().optional(),
})

const PublishVersionResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    configuration: lambdaFunctionConfigurationSchema,
  }),
})

export const awsLambdaPublishVersionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/publish-version',
  body: PublishVersionSchema,
  response: { mode: 'json', schema: PublishVersionResponseSchema },
})
export type AwsLambdaPublishVersionRequest = ContractBodyInput<
  typeof awsLambdaPublishVersionContract
>
export type AwsLambdaPublishVersionBody = ContractBody<typeof awsLambdaPublishVersionContract>
export type AwsLambdaPublishVersionResponse = ContractJsonResponse<
  typeof awsLambdaPublishVersionContract
>
