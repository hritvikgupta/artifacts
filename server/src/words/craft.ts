/**
 * WordCraft (https://github.com/storytold/wordcraft, MIT OR Apache-2.0) on the server: Folio's
 * wrapper in word/node, built to server/vendor/word by word/build.sh. The browser runs the same
 * engine (word/web), so a step replays the same way on every copy.
 */
import { createRequire } from 'node:module'

export interface WordDoc {
  /** `docx` (what browsers load and what Folio stores), `pdf`, `odt`, `rtf`, `html`, `md`, `txt`. */
  save(format: string): Uint8Array
  hash(): string
  apply(stepsJson: string, author: string): string
  callTool(name: string, argsJson: string, author: string): string
  /** JSON `Figure[]`. */
  figures(): string
  free(): void
}

interface WordDocClass {
  blank(): WordDoc
  /** A .docx, or what the name's extension says: .md, .html, .txt, .odt, .rtf, .doc. */
  fromBytes(bytes: Uint8Array, name: string): WordDoc
  toolDefinitions(): string
  /** WordCraft's own instructions to agents (its MCP server's). */
  instructions(): string
}

const require = createRequire(import.meta.url)
export const WordDoc = (require('../../vendor/word/folio_word_node.js') as { Doc: WordDocClass }).Doc

/** A WordCraft command; the first of a batch carries the selection it started from (see word/sync). */
export type Step = { selection?: unknown; id: string; params: unknown }

export type ToolOutcome = {
  result: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>
  isError: boolean
  steps: Step[]
  hash: string
}

/**
 * A picture, chart, SmartArt diagram, shape, text box or group in the body, in reading order:
 * `index` is its place in WordCraft's Selection Pane (what `select.objects` takes), `block` the body
 * block it is in (inspect_document's block index: a paragraph, or a table), `label` what it is in
 * words ("Picture: <alt text>", "Chart: <title>", "Shape: ellipse"). A comment on it
 * keeps `key` (what it is: the picture's image, the chart's or diagram's content, the shape's kind
 * and text; not its size or place) and `n` (which of the figures with that key, from 1).
 */
export type Figure = { index: number; kind: 'picture' | 'chart' | 'diagram' | 'ink' | 'shape' | 'text box' | 'group'; name: string; label: string; block: number; key: string; n: number }

/** WordCraft's MCP tool definitions that work on Folio's document: name, description, JSON Schema input. */
export type ToolDefinition = {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: { title?: string; readOnlyHint?: boolean }
}

export const toolDefinitions = JSON.parse(WordDoc.toolDefinitions()) as ToolDefinition[]

/** WordCraft's own instructions to agents, as its MCP server gives them. */
export const instructions = WordDoc.instructions()
