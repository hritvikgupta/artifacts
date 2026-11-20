// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-send-bulk-email.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { sesEmailTagsSchema } from './ses-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const SendBulkEmailSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  fromAddress: z.string().email('Valid sender email address is required'),
  templateName: z.string().min(1, 'Template name is required'),
  destinations: z.string().min(1, 'Destinations JSON array is required'),
  defaultTemplateData: z.string().nullish(),
  configurationSetName: z.string().nullish(),
  replyToAddresses: z.string().nullish(),
  fromName: z.string().nullish(),
  emailTags: sesEmailTagsSchema,
})

const SendBulkEmailResponseSchema = z.object({
  results: z.array(
    z.object({
      messageId: z.string().nullable(),
      status: z.string(),
      error: z.string().nullable(),
    })
  ),
  successCount: z.number(),
  failureCount: z.number(),
})

export const awsSesSendBulkEmailContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/send-bulk-email',
  body: SendBulkEmailSchema,
  response: { mode: 'json', schema: SendBulkEmailResponseSchema },
})
export type AwsSesSendBulkEmailRequest = ContractBodyInput<typeof awsSesSendBulkEmailContract>
export type AwsSesSendBulkEmailBody = ContractBody<typeof awsSesSendBulkEmailContract>
export type AwsSesSendBulkEmailResponse = ContractJsonResponse<typeof awsSesSendBulkEmailContract>
