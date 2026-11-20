// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-get-account.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const GetAccountSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
})

const GetAccountResponseSchema = z.object({
  sendingEnabled: z.boolean(),
  max24HourSend: z.number(),
  maxSendRate: z.number(),
  sentLast24Hours: z.number(),
  productionAccessEnabled: z.boolean().nullable(),
  enforcementStatus: z.string().nullable(),
})

export const awsSesGetAccountContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/get-account',
  body: GetAccountSchema,
  response: { mode: 'json', schema: GetAccountResponseSchema },
})
export type AwsSesGetAccountRequest = ContractBodyInput<typeof awsSesGetAccountContract>
export type AwsSesGetAccountBody = ContractBody<typeof awsSesGetAccountContract>
export type AwsSesGetAccountResponse = ContractJsonResponse<typeof awsSesGetAccountContract>
