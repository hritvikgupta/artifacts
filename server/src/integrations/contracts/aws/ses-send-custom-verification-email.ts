// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-send-custom-verification-email.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const SendCustomVerificationEmailSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  emailAddress: z.string().email('A valid email address is required'),
  templateName: z.string().min(1, 'Custom verification template name is required'),
  configurationSetName: z.string().nullish(),
})

const SendCustomVerificationEmailResponseSchema = z.object({
  messageId: z.string(),
})

export const awsSesSendCustomVerificationEmailContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/send-custom-verification-email',
  body: SendCustomVerificationEmailSchema,
  response: { mode: 'json', schema: SendCustomVerificationEmailResponseSchema },
})
export type AwsSesSendCustomVerificationEmailRequest = ContractBodyInput<
  typeof awsSesSendCustomVerificationEmailContract
>
export type AwsSesSendCustomVerificationEmailBody = ContractBody<
  typeof awsSesSendCustomVerificationEmailContract
>
export type AwsSesSendCustomVerificationEmailResponse = ContractJsonResponse<
  typeof awsSesSendCustomVerificationEmailContract
>
