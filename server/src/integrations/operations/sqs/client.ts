// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/sqs/client.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { SQSClient } from '@aws-sdk/client-sqs'
import { awsClientConfig } from '../../kit/aws-credentials.ts'
import type { SqsConnectionConfig } from '../../tools/sqs/types.ts'

export function createSqsClient(config: SqsConnectionConfig): SQSClient {
  return new SQSClient({
    ...awsClientConfig(config.region, config.accessKeyId, config.secretAccessKey),
  })
}
