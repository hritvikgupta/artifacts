/** The local server's MCP endpoint, called as the scratch account's agent key (as an outside agent calls it). */
import { API, type Account } from './env.ts'

let id = 0
export function mcpClient(a: Account) {
  const call = async <T = any>(name: string, args: Record<string, unknown>): Promise<T> => {
    const res = await fetch(`${API}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${a.key}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }),
    })
    const j = (await res.json()) as { result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean }; error?: { message: string } }
    const text = j.result?.content?.find((c) => c.type === 'text')?.text ?? JSON.stringify(j.error ?? j)
    if (j.result?.isError || j.error) throw new Error(text)
    return JSON.parse(text) as T
  }
  return {
    call,
    /** A run, started and read until it ends (done, failed or paused), as its record. */
    async runToEnd(itemId: string, args: Record<string, unknown> = {}, limitSeconds = 600) {
      let r = await call('run_workflow', { item_id: itemId, wait_seconds: 5, ...args })
      const end = Date.now() + limitSeconds * 1000
      while (!['done', 'failed', 'error', 'stopped', 'paused'].includes(r.status) && Date.now() < end) {
        await new Promise((ok) => setTimeout(ok, 4000))
        r = await call('read_workflow_run', { item_id: itemId, run_id: r.run_id })
      }
      return r as { run_id: string; status: string; error?: string; output?: unknown; blocks: Array<{ id: string; status: string; error?: string; output?: Record<string, any> }> }
    },
  }
}
