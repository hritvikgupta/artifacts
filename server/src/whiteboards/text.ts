/**
 * Text on a whiteboard, measured the way Excalidraw measures it in the browser: the same Nunito
 * font files (from the @excalidraw/excalidraw package the page draws with), the same canvas advance
 * widths (Skia here and in Chrome give the same numbers), the same line height and the same word
 * wrapping. So a label the server places sits where the page would have put it.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'

/** Excalidraw's id for Nunito, its line height and the space it keeps between a label and its box. */
export const FONT_FAMILY = 6
export const LINE_HEIGHT = 1.35
export const PADDING = 5

const require = createRequire(import.meta.url)
// The package's own fonts, as the page loads them: Latin, then Latin Extended.
const fonts = path.join(path.dirname(require.resolve('@excalidraw/excalidraw')), 'fonts', 'Nunito')
for (const file of ['Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2', 'Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2']) {
  GlobalFonts.registerFromPath(path.join(fonts, file), 'Nunito')
}

const ctx = createCanvas(8, 8).getContext('2d')
let current = ''

export function lineWidth(text: string, fontSize: number) {
  const font = `${fontSize}px Nunito`
  if (font !== current) {
    ctx.font = font
    current = font
  }
  return ctx.measureText(text).width
}

/** Excalidraw's normalizing: one kind of line end, a tab as eight spaces. */
export const normalize = (text: string) => text.replace(/\r\n?/g, '\n').replace(/\t/g, '        ')

/** Width and height of text as written (lines as they are). */
export function measure(text: string, fontSize: number) {
  const lines = normalize(text).split('\n').map((l) => l || ' ')
  return { width: Math.max(...lines.map((l) => lineWidth(l, fontSize))), height: lines.length * fontSize * LINE_HEIGHT }
}

// Excalidraw breaks a line at every whitespace and after a hyphen.
const tokens = (line: string) => line.normalize('NFC').split(/(\s)|(?<=-)(?=[^\s-])/u).filter(Boolean)

function wrapWord(word: string, fontSize: number, max: number) {
  const lines: string[] = []
  let line = ''
  let width = 0
  for (const ch of Array.from(word)) {
    const w = lineWidth(ch, fontSize)
    if (width + w <= max) {
      line += ch
      width += w
      continue
    }
    if (line) lines.push(line)
    line = ch
    width = w
  }
  if (line) lines.push(line)
  return lines
}

function trimLine(line: string, fontSize: number, max: number) {
  if (lineWidth(line, fontSize) <= max) return line
  const [, start = line.trimEnd(), spaces = ''] = line.match(/^(.+?)(\s+)$/) ?? []
  let out = start
  let width = lineWidth(out, fontSize)
  for (const ch of Array.from(spaces)) {
    const w = lineWidth(ch, fontSize)
    if (width + w > max) break
    out += ch
    width += w
  }
  return out
}

function wrapLine(line: string, fontSize: number, max: number) {
  const lines: string[] = []
  const parts = tokens(line)
  let current = ''
  let width = 0
  for (let i = 0; i < parts.length; ) {
    const token = parts[i]
    const test = current + token
    const testWidth = Array.from(token).length === 1 ? width + lineWidth(token, fontSize) : lineWidth(test, fontSize)
    if (/\s/.test(token) || testWidth <= max) {
      current = test
      width = testWidth
      i++
      continue
    }
    if (!current) {
      const pieces = wrapWord(token, fontSize, max)
      lines.push(...pieces.slice(0, -1))
      current = pieces.at(-1) ?? ''
      width = lineWidth(current, fontSize)
      i++
    } else {
      lines.push(current.trimEnd())
      current = ''
      width = 0
    }
  }
  if (current) lines.push(trimLine(current, fontSize, max))
  return lines
}

/** Text wrapped to a width, as Excalidraw wraps it. */
export function wrap(text: string, fontSize: number, max: number) {
  if (!Number.isFinite(max) || max < 0) return normalize(text)
  const out: string[] = []
  for (const line of normalize(text).split('\n')) {
    if (lineWidth(line, fontSize) <= max) out.push(line)
    else out.push(...wrapLine(line, fontSize, max))
  }
  return out.join('\n')
}
