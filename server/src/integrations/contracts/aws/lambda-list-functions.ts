// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-list-functions.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaFunctionConfigurationSchema,
  lambdaPaginationFields,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListFunctionsSchema = z
  .object({
    ...lambdaConnectionFields,
    ...lambdaPaginationFields,
    functionVersion: z.literal('ALL').optional(),
    masterRegion: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.masterRegion && value.functionVersion !== 'ALL') {
      ctx.addIssue({
        code: 'custom',
        path: ['functionVersion'],
        message: 'functionVersion must be ALL when masterRegion is set',
      })
    }
  })

const ListFunctionsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    functions: z.array(lambdaFunctionConfigurationSchema),
    nextMarker: z.string().nullable(),
  }),
})

export const awsLambdaListFunctionsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/list-functions',
  body: ListFunctionsSchema,
  response: { mode: 'json', schema: ListFunctionsResponseSchema },
})
export type AwsLambdaListFunctionsRequest = ContractBodyInput<typeof awsLambdaListFunctionsContract>
export type AwsLambdaListFunctionsBody = ContractBody<typeof awsLambdaListFunctionsContract>
export type AwsLambdaListFunctionsResponse = ContractJsonResponse<
  typeof awsLambdaListFunctionsContract
>
