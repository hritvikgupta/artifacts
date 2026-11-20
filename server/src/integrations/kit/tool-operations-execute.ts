// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/tool-operations/execute.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  InternalToolOperationCall,
  InternalToolOperationImplementation,
} from './tool-operations.ts'

/** Executes one typed operation implementation behind a registered tool handler. */
export async function executeToolOperationImplementation<Input extends object>(
  operation: InternalToolOperationImplementation<Input>,
  request: InternalToolOperationCall
): Promise<Response> {
  if (!request.input || typeof request.input !== 'object' || Array.isArray(request.input)) {
    return Response.json({ success: false, error: 'Invalid operation input' }, { status: 400 })
  }

  request.signal?.throwIfAborted()
  const result = await operation(request.input as Input, request.signal, request.context)
  return Response.json(result)
}
