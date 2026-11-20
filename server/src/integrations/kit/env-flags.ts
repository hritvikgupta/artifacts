/**
 * Sim's deployment flag as its copied tools read it. Artifacts is a hosted service, so the rules Sim keeps for its own
 * hosted deployment hold (an SQS queue URL must be Amazon's own, so signed requests never leave AWS).
 */
export const isHosted = true
