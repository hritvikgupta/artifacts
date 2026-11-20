// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-tag-resource.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const TagResourceSchema = z.object({
  ...lambdaConnectionFields,
  resourceArn: z.string().min(1, 'resourceArn is required'),
  tags: z
    .record(z.string().min(1, 'a tag key cannot be empty'), z.string())
    .refine((tags) => Object.keys(tags).length > 0, 'tags must contain at least one entry'),
})

const TagResourceResponseSchema = lambdaMessageResponseSchema

export const awsLambdaTagResourceContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/tag-resource',
  body: TagResourceSchema,
  response: { mode: 'json', schema: TagResourceResponseSchema },
})
export type AwsLambdaTagResourceRequest = ContractBodyInput<typeof awsLambdaTagResourceContract>
export type AwsLambdaTagResourceBody = ContractBody<typeof awsLambdaTagResourceContract>
export type AwsLambdaTagResourceResponse = ContractJsonResponse<typeof awsLambdaTagResourceContract>
