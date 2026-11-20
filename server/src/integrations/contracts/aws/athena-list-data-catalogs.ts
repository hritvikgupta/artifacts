// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-list-data-catalogs.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaMaxResultsSchema,
  athenaNextTokenSchema,
  athenaOptionalWorkGroupSchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListDataCatalogsSchema = athenaConnectionSchema.extend({
  workGroup: athenaOptionalWorkGroupSchema,
  maxResults: athenaMaxResultsSchema(2, 50),
  nextToken: athenaNextTokenSchema,
})

const ListDataCatalogsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    dataCatalogs: z.array(
      z.object({
        catalogName: z.string(),
        type: z.string().nullable(),
        status: z.string().nullable(),
        connectionType: z.string().nullable(),
        error: z.string().nullable(),
      })
    ),
    nextToken: z.string().nullable(),
  }),
})

export const awsAthenaListDataCatalogsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/list-data-catalogs',
  body: ListDataCatalogsSchema,
  response: { mode: 'json', schema: ListDataCatalogsResponseSchema },
})
export type AwsAthenaListDataCatalogsRequest = ContractBodyInput<
  typeof awsAthenaListDataCatalogsContract
>
export type AwsAthenaListDataCatalogsBody = ContractBody<typeof awsAthenaListDataCatalogsContract>
export type AwsAthenaListDataCatalogsResponse = ContractJsonResponse<
  typeof awsAthenaListDataCatalogsContract
>
