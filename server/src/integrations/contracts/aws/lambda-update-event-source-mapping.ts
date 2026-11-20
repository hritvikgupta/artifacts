// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-update-event-source-mapping.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaEventSourceMappingSchema,
  updateSourceAccessTypeSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const UpdateEventSourceMappingSchema = z.object({
  ...lambdaConnectionFields,
  uuid: z.string().min(1, 'uuid is required'),
  functionName: z
    .string()
    .min(1, 'functionName cannot be empty')
    .max(256, 'functionName cannot exceed 256 characters')
    .optional(),
  enabled: z.boolean().optional(),
  batchSize: z.number().int().min(1).max(10000).optional(),
  maximumBatchingWindowInSeconds: z.number().int().min(0).max(300).optional(),
  parallelizationFactor: z.number().int().min(1).max(10).optional(),
  maximumRecordAgeInSeconds: z.number().int().min(-1).max(604800).optional(),
  maximumRetryAttempts: z.number().int().min(-1).max(10000).optional(),
  bisectBatchOnFunctionError: z.boolean().optional(),
  tumblingWindowInSeconds: z.number().int().min(0).max(900).optional(),
  maximumConcurrency: z.number().int().min(2).max(1000).optional(),
  functionResponseTypes: z.array(z.enum(['ReportBatchItemFailures'])).optional(),
  filterPatterns: z.array(z.string()).optional(),
  onSuccessDestination: z.string().optional(),
  onFailureDestination: z.string().optional(),
  kmsKeyArn: z.string().optional(),
  sourceAccessConfigurations: z
    .array(
      z.object({
        type: updateSourceAccessTypeSchema,
        uri: z.string().min(1, 'sourceAccessConfigurations[].uri is required'),
      })
    )
    .max(22, 'sourceAccessConfigurations accepts at most 22 entries')
    .optional(),
  documentDbDatabaseName: z.string().optional(),
  documentDbCollectionName: z.string().optional(),
  documentDbFullDocument: z.enum(['UpdateLookup', 'Default']).optional(),
  amazonManagedKafkaConsumerGroupId: z.string().optional(),
  selfManagedKafkaConsumerGroupId: z.string().optional(),
})

const UpdateEventSourceMappingResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    eventSourceMapping: lambdaEventSourceMappingSchema,
  }),
})

export const awsLambdaUpdateEventSourceMappingContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/update-event-source-mapping',
  body: UpdateEventSourceMappingSchema,
  response: { mode: 'json', schema: UpdateEventSourceMappingResponseSchema },
})
export type AwsLambdaUpdateEventSourceMappingRequest = ContractBodyInput<
  typeof awsLambdaUpdateEventSourceMappingContract
>
export type AwsLambdaUpdateEventSourceMappingBody = ContractBody<
  typeof awsLambdaUpdateEventSourceMappingContract
>
export type AwsLambdaUpdateEventSourceMappingResponse = ContractJsonResponse<
  typeof awsLambdaUpdateEventSourceMappingContract
>
