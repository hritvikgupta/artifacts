// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-put-suppressed-destination.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const PutSuppressedDestinationSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  emailAddress: z.string().email('A valid email address is required'),
  reason: z.enum(['BOUNCE', 'COMPLAINT'], {
    message: 'Reason must be BOUNCE or COMPLAINT',
  }),
})

const PutSuppressedDestinationResponseSchema = z.object({
  message: z.string(),
})

export const awsSesPutSuppressedDestinationContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/put-suppressed-destination',
  body: PutSuppressedDestinationSchema,
  response: { mode: 'json', schema: PutSuppressedDestinationResponseSchema },
})
export type AwsSesPutSuppressedDestinationRequest = ContractBodyInput<
  typeof awsSesPutSuppressedDestinationContract
>
export type AwsSesPutSuppressedDestinationBody = ContractBody<
  typeof awsSesPutSuppressedDestinationContract
>
export type AwsSesPutSuppressedDestinationResponse = ContractJsonResponse<
  typeof awsSesPutSuppressedDestinationContract
>
