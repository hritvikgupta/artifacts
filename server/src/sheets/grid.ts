/**
 * GridCraft (https://github.com/storytold/gridcraft, MIT OR Apache-2.0) on the server: Folio's
 * wrapper in grid/node, built to server/vendor/grid by grid/build.sh. The browser runs the same
 * engine (grid/web), so a step replays the same way on every copy.
 */
import { createRequire } from 'node:module'

export interface Book {
  /** GridCraft's JSON: an exact copy, what browsers load and what Folio stores. */
  toJson(): Uint8Array
  toXlsx(): Uint8Array
  toCsv(sheet?: string | null): Uint8Array
  /** One tab as a web page (GridCraft's Save as Web Page): cells as displayed, formatting, pictures and charts. */
  toHtml(sheet: string): string
  hash(): string
  apply(stepsJson: string, author: string): string
  /** On the tab `tab` (or the first), with `selection` selected for the call. */
  callTool(name: string, argsJson: string, author: string, tab?: string | null, selection?: string | null): string
  tabs(): string
  /** Charts, pictures, shapes and slicers: `[{ tab, kind, id, label, at }]`. */
  objects(): string
  /** Text people see cut off: `[{ tab, cell, text, need, have, blocked_by }]`. */
  clipped(): string
  free(): void
}

interface BookClass {
  blank(title: string): Book
  /** From GridCraft's JSON or an XLSX file. */
  fromBytes(bytes: Uint8Array, title: string): Book
  /** From a file someone brought; the format follows the name's extension. */
  fromFile(bytes: Uint8Array, name: string, title: string): Book
  toolDefinitions(): string
  /** GridCraft's own instructions to agents (its MCP server's). */
  instructions(): string
}

const require = createRequire(import.meta.url)
export const Book = (require('../../vendor/grid/folio_grid_node.js') as { Book: BookClass }).Book

/** A command and the tab and selection it ran in (GridCraft's recorder; see grid/sync). */
export type Step = { sheetName: string; selection: unknown; id: string; params: unknown }

export type ToolOutcome = {
  result: Array<{ type: 'text'; text: string }>
  isError: boolean
  steps: Step[]
  hash: string
}

/** GridCraft's MCP tool definitions: name, description, JSON Schema input, annotations. */
export type ToolDefinition = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean }
}

export const toolDefinitions = JSON.parse(Book.toolDefinitions()) as ToolDefinition[]

/** GridCraft's own instructions to agents, as its MCP server gives them. */
export const instructions = Book.instructions()

/** A chart, picture, shape or slicer on a tab (grid/sync `Object`). */
export type SheetObject = { tab: string; kind: 'chart' | 'picture' | 'shape' | 'slicer'; id: number; label: string; at: string }
