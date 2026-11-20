// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-update-named-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaSuccessResponseSchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const UpdateNamedQuerySchema = athenaConnectionSchema.extend({
  namedQueryId: z.string().trim().min(1, 'Named query ID is required'),
  name: z
    .string()
    .min(1, 'Query name is required')
    .max(128, 'Query name must be at most 128 characters'),
  queryString: z.string().min(1, 'Query string is required'),
  description: z.string().max(1024, 'Description must be at most 1024 characters').optional(),
})

const UpdateNamedQueryResponseSchema = athenaSuccessResponseSchema

export const awsAthenaUpdateNamedQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/update-named-query',
  body: UpdateNamedQuerySchema,
  response: { mode: 'json', schema: UpdateNamedQueryResponseSchema },
})
export type AwsAthenaUpdateNamedQueryRequest = ContractBodyInput<
  typeof awsAthenaUpdateNamedQueryContract
>
export type AwsAthenaUpdateNamedQueryBody = ContractBody<typeof awsAthenaUpdateNamedQueryContract>
export type AwsAthenaUpdateNamedQueryResponse = ContractJsonResponse<
  typeof awsAthenaUpdateNamedQueryContract
>
