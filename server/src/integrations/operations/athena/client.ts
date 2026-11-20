// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/athena/client.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { AthenaClient } from '@aws-sdk/client-athena'
import { awsClientConfig } from '../../kit/aws-credentials.ts'

export interface AthenaConnectionConfig {
  region: string
  accessKeyId: string
  secretAccessKey: string
}

export function createAthenaClient(config: AthenaConnectionConfig): AthenaClient {
  return new AthenaClient({
    ...awsClientConfig(config.region, config.accessKeyId, config.secretAccessKey),
  })
}
