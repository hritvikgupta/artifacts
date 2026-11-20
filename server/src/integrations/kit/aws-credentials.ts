/**
 * AWS credentials for the copied AWS operations (Sim's apps/sim/lib/internal/aws/credentials.ts, commit 50dd74c0, with
 * its signatures). Sim can also sign with a saved role it assumes through its own token service; Artifacts signs with
 * the access key pair the person saved in Tool kit, which the runner fills in (integrations/run.ts), so a client's
 * settings are that pair and its region, and no call has a session that expires.
 */
export function awsClientCredentials(accessKeyId: string, secretAccessKey: string): { accessKeyId: string; secretAccessKey: string; sessionToken?: string } {
  return { accessKeyId, secretAccessKey }
}

/** How long a session behind a key lasts: long-lived keys have none. */
export function awsSessionLifetime(_accessKeyId: string): { durationSeconds: number; expiration: Date } | undefined {
  return undefined
}

export function awsClientConfig(region: string, accessKeyId: string, secretAccessKey: string) {
  return { region, credentials: awsClientCredentials(accessKeyId, secretAccessKey) }
}
