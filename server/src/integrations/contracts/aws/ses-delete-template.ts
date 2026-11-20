// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-delete-template.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const DeleteTemplateSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  templateName: z.string().min(1, 'Template name is required'),
})

const DeleteTemplateResponseSchema = z.object({
  message: z.string(),
})

export const awsSesDeleteTemplateContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/delete-template',
  body: DeleteTemplateSchema,
  response: { mode: 'json', schema: DeleteTemplateResponseSchema },
})
export type AwsSesDeleteTemplateRequest = ContractBodyInput<typeof awsSesDeleteTemplateContract>
export type AwsSesDeleteTemplateBody = ContractBody<typeof awsSesDeleteTemplateContract>
export type AwsSesDeleteTemplateResponse = ContractJsonResponse<typeof awsSesDeleteTemplateContract>
