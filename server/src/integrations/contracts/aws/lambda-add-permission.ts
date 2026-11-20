// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-add-permission.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const AddPermissionSchema = z.object({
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
      /^[a-zA-Z0-9-_]+$/,
      'statementId may only contain letters, numbers, hyphens, and underscores'
    ),
  action: z
    .string()
    .min(1, 'action is required')
    .regex(
      /^(lambda:[*]|lambda:[a-zA-Z]+|[*])$/,
      'action must be a Lambda action such as lambda:InvokeFunction'
    ),
  principal: z.string().min(1, 'principal is required'),
  sourceArn: z.string().optional(),
  sourceAccount: z.string().optional(),
  principalOrgId: z.string().optional(),
  eventSourceToken: z.string().optional(),
  functionUrlAuthType: z.enum(['NONE', 'AWS_IAM']).optional(),
  qualifier: z
    .string()
    .min(1, 'qualifier cannot be empty')
    .max(128, 'qualifier cannot exceed 128 characters')
    .optional(),
  revisionId: z.string().optional(),
})

const AddPermissionResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    statement: z.string().nullable(),
  }),
})

export const awsLambdaAddPermissionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/add-permission',
  body: AddPermissionSchema,
  response: { mode: 'json', schema: AddPermissionResponseSchema },
})
export type AwsLambdaAddPermissionRequest = ContractBodyInput<typeof awsLambdaAddPermissionContract>
export type AwsLambdaAddPermissionBody = ContractBody<typeof awsLambdaAddPermissionContract>
export type AwsLambdaAddPermissionResponse = ContractJsonResponse<
  typeof awsLambdaAddPermissionContract
>
