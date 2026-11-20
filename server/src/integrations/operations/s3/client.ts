// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/s3/client.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { S3Client } from '@aws-sdk/client-s3'
import { awsClientConfig } from '../../kit/aws-credentials.ts'

export interface S3ConnectionConfig {
  region: string
  accessKeyId: string
  secretAccessKey: string
}

export function createS3Client(config: S3ConnectionConfig): S3Client {
  return new S3Client({
    ...awsClientConfig(config.region, config.accessKeyId, config.secretAccessKey),
  })
}
