// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-invoke.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const InvokeSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  payload: z.unknown().optional(),
  invocationType: z.enum(['RequestResponse', 'Event', 'DryRun']).optional(),
  logType: z.enum(['None', 'Tail']).optional(),
  clientContext: z
    .string()
    .max(3583, 'clientContext cannot exceed 3583 bytes of base64 data')
    .optional(),
  qualifier: z
    .string()
    .min(1, 'qualifier cannot be empty')
    .max(128, 'qualifier cannot exceed 128 characters')
    .optional(),
  tenantId: z.string().min(1).max(256, 'tenantId cannot exceed 256 characters').optional(),
})

const InvokeResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    statusCode: z.number().nullable(),
    payload: z.unknown(),
    functionError: z.string().nullable(),
    logResult: z.string().nullable(),
    executedVersion: z.string().nullable(),
  }),
})

export const awsLambdaInvokeContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/invoke',
  body: InvokeSchema,
  response: { mode: 'json', schema: InvokeResponseSchema },
})
export type AwsLambdaInvokeRequest = ContractBodyInput<typeof awsLambdaInvokeContract>
export type AwsLambdaInvokeBody = ContractBody<typeof awsLambdaInvokeContract>
export type AwsLambdaInvokeResponse = ContractJsonResponse<typeof awsLambdaInvokeContract>
