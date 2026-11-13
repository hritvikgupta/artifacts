/**
 * The numbers the site's pages state about Artifacts, read from the app itself so every page says
 * the same thing: how many kinds of artifacts there are (web/src/lib/kinds.ts) and how many MCP
 * tools the server registers (server/scripts/mcp-tools.ts, which also gives the server's
 * instructions and every guide). The docs, the blog and llms.txt fill {{kinds}} and {{tools}} from here.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { TYPE_LABEL } from '../src/lib/kinds.ts'

const SITE = 'https://tryartifacts.com'
const ROOT = path.resolve(import.meta.dirname, '../..')
const MODULES = path.join(ROOT, 'node_modules')

let toolsCache = null
/** Every MCP tool the server registers, by group, with its instructions: server/scripts/mcp-tools.ts, run against an empty data folder. */
export function serverTools() {
  if (toolsCache) return toolsCache
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'artifacts-docs-'))
  try {
    const out = execFileSync(process.execPath, [path.join(MODULES, 'tsx/dist/cli.mjs'), 'scripts/mcp-tools.ts'], {
      cwd: path.join(ROOT, 'server'),
      env: { ...process.env, ARTIFACTS_DATA_DIR: data, PUBLIC_URL: SITE, NODE_ENV: 'production' },
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    toolsCache = JSON.parse(String(out))
  } finally {
    fs.rmSync(data, { recursive: true, force: true })
  }
  return toolsCache
}

/** {{kinds}} and {{tools}}: the number of kinds of artifacts and of MCP tools, as text. */
export function siteFacts() {
  const tools = serverTools().groups.reduce((n, g) => n + g.tools.length, 0)
  return { kinds: String(Object.keys(TYPE_LABEL).length), tools: String(tools) }
}

/** `text` with each {{name}} replaced by its value; an unknown name stops the build. */
export function fillFacts(text, values, where) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in values)) throw new Error(`${where}: unknown {{${k}}}`)
    return values[k]
  })
}
