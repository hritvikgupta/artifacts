// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/ses-list-suppressed-destinations.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const ListSuppressedDestinationsSchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  reasons: z.string().nullish(),
  startDate: z
    .string()
    .nullish()
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), {
      message: 'startDate must be a valid date string',
    }),
  endDate: z
    .string()
    .nullish()
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), {
      message: 'endDate must be a valid date string',
    }),
  pageSize: z.number().int().min(1).max(1000).nullish(),
  nextToken: z.string().nullish(),
})

const ListSuppressedDestinationsResponseSchema = z.object({
  destinations: z.array(
    z.object({
      emailAddress: z.string(),
      reason: z.string(),
      lastUpdateTime: z.string().nullable(),
    })
  ),
  nextToken: z.string().nullable(),
  count: z.number(),
})

export const awsSesListSuppressedDestinationsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/ses/list-suppressed-destinations',
  body: ListSuppressedDestinationsSchema,
  response: { mode: 'json', schema: ListSuppressedDestinationsResponseSchema },
})
export type AwsSesListSuppressedDestinationsRequest = ContractBodyInput<
  typeof awsSesListSuppressedDestinationsContract
>
export type AwsSesListSuppressedDestinationsBody = ContractBody<
  typeof awsSesListSuppressedDestinationsContract
>
export type AwsSesListSuppressedDestinationsResponse = ContractJsonResponse<
  typeof awsSesListSuppressedDestinationsContract
>
