// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-policy.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetPolicySchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  qualifier: z
    .string()
    .min(1, 'qualifier cannot be empty')
    .max(128, 'qualifier cannot exceed 128 characters')
    .optional(),
})

const GetPolicyResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    policy: z.string().nullable(),
    revisionId: z.string().nullable(),
  }),
})

export const awsLambdaGetPolicyContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-policy',
  body: GetPolicySchema,
  response: { mode: 'json', schema: GetPolicyResponseSchema },
})
export type AwsLambdaGetPolicyRequest = ContractBodyInput<typeof awsLambdaGetPolicyContract>
export type AwsLambdaGetPolicyBody = ContractBody<typeof awsLambdaGetPolicyContract>
export type AwsLambdaGetPolicyResponse = ContractJsonResponse<typeof awsLambdaGetPolicyContract>
