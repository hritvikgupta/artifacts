// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/s3/errors.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
export class S3OperationError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
    this.name = 'S3OperationError'
  }
}
