// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-get-database.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaDatabaseSchema,
  athenaOptionalWorkGroupSchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetDatabaseSchema = athenaConnectionSchema.extend({
  catalogName: z.string().trim().min(1, 'Data catalog name is required'),
  databaseName: z.string().trim().min(1, 'Database name is required'),
  workGroup: athenaOptionalWorkGroupSchema,
})

const GetDatabaseResponseSchema = z.object({
  success: z.literal(true),
  output: athenaDatabaseSchema,
})

export const awsAthenaGetDatabaseContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/get-database',
  body: GetDatabaseSchema,
  response: { mode: 'json', schema: GetDatabaseResponseSchema },
})
export type AwsAthenaGetDatabaseRequest = ContractBodyInput<typeof awsAthenaGetDatabaseContract>
export type AwsAthenaGetDatabaseBody = ContractBody<typeof awsAthenaGetDatabaseContract>
export type AwsAthenaGetDatabaseResponse = ContractJsonResponse<typeof awsAthenaGetDatabaseContract>
