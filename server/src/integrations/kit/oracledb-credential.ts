/**
 * The person's saved Oracle Database connection, where Sim reads its saved credential
 * (apps/sim/lib/credentials/oracledb-service-account.server.ts, commit 50dd74c0): Sim's tools carry only a reference to
 * it (`credentialId`), and the operation reads the connection on the server. In Artifacts the reference is the person's
 * own id (integrations/credentials.ts sets it) and the connection is the one they saved in Tool kit, checked against
 * Sim's own connection schema.
 */
import { oracleConnectionInputSchema } from '../operations/oracledb/schema.ts'
import { IntegrationStore } from '../store.ts'

export async function getOracleDatabaseCredential(credentialId: string, scope: { workspaceId?: string; organizationId?: string; userId?: string }) {
  const userId = scope.userId ?? scope.workspaceId
  if (!userId || credentialId !== userId) throw new Error('Oracle Database credential is unavailable')
  const saved = IntegrationStore.get(userId, 'oracledb')
  if (!saved) throw new Error('Oracle Database credential is unavailable')
  const v = saved.values
  return oracleConnectionInputSchema.parse({
    host: v.host,
    port: v.port,
    protocol: v.protocol,
    connectionType: v.connectionType,
    ...(v.connectionType === 'sid' ? { sid: v.sid } : { serviceName: v.serviceName }),
    username: v.username,
    password: v.password,
    ...(v.walletContent ? { walletContent: v.walletContent, walletPassword: v.walletPassword || undefined } : {}),
  })
}
