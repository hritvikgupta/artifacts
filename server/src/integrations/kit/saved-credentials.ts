/**
 * Sim's saved-credential policies on its tools (apps/sim/tools/shared/saved-credentials.ts, commit 50dd74c0,
 * Apache-2.0). In Artifacts the person's connection is saved in Tool kit and the runner (integrations/run.ts) fills the
 * tools' `user-only` params from it, so these only mark which provider a tool belongs to and which params a saved
 * credential supplies. AWS_CREDENTIAL_OAUTH and tokenCredentialOAuth are Sim's, as written.
 */
import type { OAuthConfig } from './types.ts'

const CONNECTION_PARAMS = ['host', 'port', 'database', 'username', 'password', 'ssl'] as const

function databaseConnectionOAuth(provider: string): OAuthConfig {
  return { required: false, provider, credentialKind: 'service-account', credentialSuppliedParams: CONNECTION_PARAMS }
}

export const POSTGRESQL_CREDENTIAL_OAUTH = databaseConnectionOAuth('postgresql')
export const MYSQL_CREDENTIAL_OAUTH = databaseConnectionOAuth('mysql')
export const MSSQL_CREDENTIAL_OAUTH = databaseConnectionOAuth('mssql')

export const AWS_CREDENTIAL_OAUTH = {
  required: false,
  provider: 'aws',
  credentialKind: 'service-account',
  /** Both key-param spellings AWS tools use. */
  credentialSuppliedParams: ['accessKeyId', 'secretAccessKey', 'awsAccessKeyId', 'awsSecretAccessKey'],
} as const satisfies OAuthConfig

export function tokenCredentialOAuth(provider: string, credentialParams: Readonly<Record<string, string>>) {
  return {
    required: false,
    provider,
    credentialKind: 'service-account',
    credentialParams,
    credentialSuppliedParams: Object.keys(credentialParams),
  } as const satisfies OAuthConfig
}

export const DATABRICKS_CREDENTIAL_OAUTH = tokenCredentialOAuth('databricks', { apiKey: 'accessToken', host: 'domain' })
export const SUPABASE_CREDENTIAL_OAUTH = tokenCredentialOAuth('supabase', { apiKey: 'accessToken', projectId: 'domain' })
