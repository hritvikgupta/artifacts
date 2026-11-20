// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-send-templated-email.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sesEmailTagsSchema } from './ses-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const SendTemplatedEmailSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  fromAddress: z.string().email('Valid sender email address is required'),
  toAddresses: z.string().min(1, 'At least one recipient address is required'),
  templateName: z.string().min(1, 'Template name is required'),
  templateData: z.string().min(1, 'Template data is required'),
  ccAddresses: z.string().nullish(),
  bccAddresses: z.string().nullish(),
  configurationSetName: z.string().nullish(),
  replyToAddresses: z.string().nullish(),
  fromName: z.string().nullish(),
  emailTags: sesEmailTagsSchema,
})

const SendTemplatedEmailResponseSchema = z.object({
  messageId: z.string(),
})

export const awsSesSendTemplatedEmailContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/send-templated-email',
  body: SendTemplatedEmailSchema,
  response: { mode: 'json', schema: SendTemplatedEmailResponseSchema },
})
export type AwsSesSendTemplatedEmailRequest = ContractBodyInput<
  typeof awsSesSendTemplatedEmailContract
>
export type AwsSesSendTemplatedEmailBody = ContractBody<typeof awsSesSendTemplatedEmailContract>
export type AwsSesSendTemplatedEmailResponse = ContractJsonResponse<
  typeof awsSesSendTemplatedEmailContract
>
