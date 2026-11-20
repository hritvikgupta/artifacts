/**
 * Sim's logger (@sim/logger) as its copied tools call it: warnings and errors go to this server's log with the
 * module's name; debug and info lines are dropped.
 */
export function createLogger(name: string) {
  return {
    debug: (_message: string, ..._rest: unknown[]) => {},
    info: (_message: string, ..._rest: unknown[]) => {},
    warn: (message: string, ...rest: unknown[]) => console.warn(`[integrations:${name}] ${message}`, ...rest),
    error: (message: string, ...rest: unknown[]) => console.error(`[integrations:${name}] ${message}`, ...rest),
  }
}
