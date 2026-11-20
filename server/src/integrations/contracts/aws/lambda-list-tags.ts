// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-tags.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListTagsSchema = z.object({
  ...lambdaConnectionFields,
  resourceArn: z.string().min(1, 'resourceArn is required'),
})

const ListTagsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    tags: z.record(z.string(), z.string()),
  }),
})

export const awsLambdaListTagsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-tags',
  body: ListTagsSchema,
  response: { mode: 'json', schema: ListTagsResponseSchema },
})
export type AwsLambdaListTagsRequest = ContractBodyInput<typeof awsLambdaListTagsContract>
export type AwsLambdaListTagsBody = ContractBody<typeof awsLambdaListTagsContract>
export type AwsLambdaListTagsResponse = ContractJsonResponse<typeof awsLambdaListTagsContract>
