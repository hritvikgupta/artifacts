// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/s3-list-objects.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const S3ListObjectsSchema = z.object({
  accessKeyId: z.string().min(1, 'Access Key ID is required'),
  secretAccessKey: z.string().min(1, 'Secret Access Key is required'),
  region: z.string().min(1, 'Region is required'),
  bucketName: z.string().min(1, 'Bucket name is required'),
  prefix: z.string().optional().nullable(),
  maxKeys: z.number().optional().nullable(),
  continuationToken: z.string().optional().nullable(),
  delimiter: z.string().optional().nullable(),
  startAfter: z.string().optional().nullable(),
})

const S3ListObjectsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    objects: z.array(
      z.object({
        key: z.string(),
        size: z.number(),
        lastModified: z.string(),
        etag: z.string(),
        storageClass: z.string().nullable(),
      })
    ),
    commonPrefixes: z.array(z.string()),
    isTruncated: z.boolean().optional(),
    nextContinuationToken: z.string().optional(),
    keyCount: z.number().optional(),
    prefix: z.string().nullish(),
  }),
})

export const awsS3ListObjectsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/s3/list-objects',
  body: S3ListObjectsSchema,
  response: { mode: 'json', schema: S3ListObjectsResponseSchema },
})
export type AwsS3ListObjectsRequest = ContractBodyInput<typeof awsS3ListObjectsContract>
export type AwsS3ListObjectsBody = ContractBody<typeof awsS3ListObjectsContract>
export type AwsS3ListObjectsResponse = ContractJsonResponse<typeof awsS3ListObjectsContract>
