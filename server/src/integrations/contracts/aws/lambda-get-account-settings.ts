// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-account-settings.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetAccountSettingsSchema = z.object({
  ...lambdaConnectionFields,
})

const GetAccountSettingsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    accountLimit: z
      .object({
        totalCodeSize: z.number().nullable(),
        codeSizeUnzipped: z.number().nullable(),
        codeSizeZipped: z.number().nullable(),
        concurrentExecutions: z.number().nullable(),
        unreservedConcurrentExecutions: z.number().nullable(),
      })
      .nullable(),
    accountUsage: z
      .object({
        totalCodeSize: z.number().nullable(),
        functionCount: z.number().nullable(),
      })
      .nullable(),
  }),
})

export const awsLambdaGetAccountSettingsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-account-settings',
  body: GetAccountSettingsSchema,
  response: { mode: 'json', schema: GetAccountSettingsResponseSchema },
})
export type AwsLambdaGetAccountSettingsRequest = ContractBodyInput<
  typeof awsLambdaGetAccountSettingsContract
>
export type AwsLambdaGetAccountSettingsBody = ContractBody<
  typeof awsLambdaGetAccountSettingsContract
>
export type AwsLambdaGetAccountSettingsResponse = ContractJsonResponse<
  typeof awsLambdaGetAccountSettingsContract
>
