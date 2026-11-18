/**
 * artifact's system prompt: its own instructions (instructions.md), then Artifacts as its tools describe it (the guide
 * every outside agent gets, mcp/server.ts), as one pi prompt section, rendered before each request.
 */
import fs from 'node:fs'
import path from 'node:path'
import { type PromptSection, section } from '@earendil-works/pi-durable'
import { INSTRUCTIONS as ARTIFACTS_GUIDE } from '../../mcp/server.ts'

const TEXT = `${fs.readFileSync(path.join(import.meta.dirname, '../instructions.md'), 'utf8')}\n## Artifacts, as its tools describe it\n\n${ARTIFACTS_GUIDE}`

export const SystemPrompt: PromptSection = section('artifact', () => TEXT, { tag: false })
