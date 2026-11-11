/**
 * DeckCraft (https://github.com/storytold/deckcraft, MIT OR Apache-2.0) on the server: Folio's
 * wrapper in deck/node, built to server/vendor/deck by deck/build.sh. The browser runs the same
 * engine (deck/web), so a step replays the same way on every copy.
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

export interface Deck {
  /** `deckcraft` (DeckCraft's own file: exact, what browsers load and what Folio stores), `pptx`, `pdf`, `outline`. */
  save(format: string): Uint8Array
  hash(): string
  apply(stepsJson: string, author: string): string
  callTool(name: string, argsJson: string, author: string): string
  /** A command that only reads, with JSON params; its answer as JSON. */
  query(command: string, paramsJson: string): string
  renderSlide(index: number, scale: number): Uint8Array
  /** `[{ index, id, title, hidden }]` */
  slides(): string
  /** `[{ slide, shape?, name?, issue }]` (0-based slides) */
  checks(): string
  /** Where words are on a slide (0-based): `{ shape, from, to, quote }` JSON, or undefined. */
  findText(index: number, shape: number | null | undefined, quote: string): string | undefined
  free(): void
}

interface DeckClass {
  /** Adds a font (TTF/OTF) slides are drawn with; the number of faces added. */
  addFont(bytes: Uint8Array): number
  blank(title: string): Deck
  /** DeckCraft's file, a .pptx, or an outline (.txt, .md): the format follows the name's extension when the bytes don't say. */
  fromBytes(bytes: Uint8Array, name: string, title: string): Deck
  toolDefinitions(): string
  /** DeckCraft's own instructions to agents (its MCP server's). */
  instructions(): string
}

const require = createRequire(import.meta.url)
export const Deck = (require('../../vendor/deck/folio_deck_node.js') as { Deck: DeckClass }).Deck

// The open presentation fonts (deck/fonts/README.md): every slide this server draws, renders or
// exports as PDF uses them, as the page does.
const FONTS_DIR = path.resolve(import.meta.dirname, '../../vendor/deck/fonts')
for (const face of JSON.parse(fs.readFileSync(path.join(FONTS_DIR, 'fonts.json'), 'utf8')) as Array<{ file: string }>) {
  Deck.addFont(new Uint8Array(fs.readFileSync(path.join(FONTS_DIR, face.file))))
}

/** A DeckCraft command; the first of a batch carries the selection it started from (see deck/sync). */
export type Step = { selection?: unknown; id: string; params: unknown }

export type ToolOutcome = {
  result: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>
  isError: boolean
  steps: Step[]
  hash: string
}

/** DeckCraft's MCP tool definitions: name, description, JSON Schema input, annotations. */
export type ToolDefinition = {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: { title?: string; readOnlyHint?: boolean }
}

export const toolDefinitions = JSON.parse(Deck.toolDefinitions()) as ToolDefinition[]

/** DeckCraft's own instructions to agents, as its MCP server gives them. */
export const instructions = Deck.instructions()

export type SlideInfo = { index: number; id: number; title: string; hidden: boolean }
export type SlideCheck = { slide: number; shape?: number; name?: string; issue: string }
