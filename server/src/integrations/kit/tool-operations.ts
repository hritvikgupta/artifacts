/**
 * A service's in-process operations, as Sim calls them (apps/sim/lib/internal/tool-operations/types.ts, commit
 * 50dd74c0, Apache-2.0): the tool's id and input in, an HTTP-style Response out, which the tool's transformResponse reads.
 */
import type { ToolResponse } from './types.ts'

/**
 * The run's scope an operation may read. Artifacts passes the person, and as `workspaceId` the person again: Artifacts
 * has no workspaces, and a saved connection is the person's own.
 */
export interface InternalToolOperationContext {
  workflowId?: string
  userId?: string
  workspaceId?: string
  organizationId?: string
  executionId?: string
}

/** Sim's operation that answers its result, for executeToolOperationImplementation. */
export type InternalToolOperationImplementation<P> = (params: P, signal?: AbortSignal, context?: InternalToolOperationContext) => Promise<ToolResponse> | ToolResponse

export interface InternalToolOperationCall {
  toolId: string
  input?: unknown
  headers: Headers
  context: InternalToolOperationContext
  requestId: string
  signal?: AbortSignal
}

export type InternalToolOperationHandler<Result = Response> = (request: InternalToolOperationCall) => Promise<Result>
