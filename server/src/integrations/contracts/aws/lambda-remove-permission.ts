// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-remove-permission.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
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

const RemovePermissionSchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  statementId: z
    .string()
    .min(1, 'statementId is required')
    .max(100, 'statementId cannot exceed 100 characters')
    .regex(
      /^[a-zA-Z0-9-_.]+$/,
      'statementId may only contain letters, numbers, hyphens, underscores, and dots'
    ),
  qualifier: z
    .string()
    .min(1, 'qualifier cannot be empty')
    .max(128, 'qualifier cannot exceed 128 characters')
    .optional(),
  revisionId: z.string().optional(),
})

const RemovePermissionResponseSchema = lambdaMessageResponseSchema

export const awsLambdaRemovePermissionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/remove-permission',
  body: RemovePermissionSchema,
  response: { mode: 'json', schema: RemovePermissionResponseSchema },
})
export type AwsLambdaRemovePermissionRequest = ContractBodyInput<
  typeof awsLambdaRemovePermissionContract
>
export type AwsLambdaRemovePermissionBody = ContractBody<typeof awsLambdaRemovePermissionContract>
export type AwsLambdaRemovePermissionResponse = ContractJsonResponse<
  typeof awsLambdaRemovePermissionContract
>
