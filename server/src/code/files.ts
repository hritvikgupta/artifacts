/**
 * The files of a code item or a working page, live: one Yjs document per item (code.<id>, stored
 * in doc_state as a doc is), a Y.Text per file in the map "files". People edit it in CodeMirror
 * (y-codemirror.next); agents through these functions, over a Hocuspocus direct connection, so every
 * open editor shows the change at once and nobody's typing is overwritten: a change replaces only
 * the characters that differ.
 */
import { HTTPException } from 'hono/http-exception'
import * as Y from 'yjs'
import type { Actor } from '../auth.ts'
import { hocuspocus, savePeopleTyping } from '../collab.ts'
import { db, now } from '../db.ts'
import { type Item, markItemEdited } from '../spaces.ts'
import { FILES, type Files, filesOf, saveVersion, unifiedDiff, versionFiles } from './versions.ts'

export const codeChannel = (itemId: string) => `code.${itemId}`

/** A path inside the item: folders with "/", no leading "/", no "..". */
const PATH = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/
const MAX_PATH = 200
const MAX_FILE = 512 * 1024
const MAX_TOTAL = 5 * 1024 * 1024
const MAX_FILES = 200

export type CodeEdit =
  | { op: 'write'; path: string; content: string }
  | { op: 'replace'; path: string; find: string; replace: string; all?: boolean }
  | { op: 'delete'; path: string }
  | { op: 'rename'; path: string; to: string }

export function checkPath(path: string) {
  if (path.length > MAX_PATH || !PATH.test(path) || path.split('/').some((part) => part === '.' || part === '..')) {
    throw new HTTPException(400, { message: `"${path}" is not a file path here: letters, digits, "_", "-" and "." in names, "/" between folders, no leading "/" or "..".` })
  }
}

function checkSizes(files: Files) {
  const paths = Object.keys(files)
  if (paths.length > MAX_FILES) throw new HTTPException(400, { message: `At most ${MAX_FILES} files.` })
  let total = 0
  for (const p of paths) {
    const size = Buffer.byteLength(files[p])
    if (size > MAX_FILE) throw new HTTPException(400, { message: `${p} is ${Math.round(size / 1024)} KB; a file can be up to ${MAX_FILE / 1024} KB.` })
    total += size
  }
  if (total > MAX_TOTAL) throw new HTTPException(400, { message: `The files come to ${Math.round(total / 1e6)} MB; up to ${MAX_TOTAL / 1e6} MB in all.` })
}

const authorOf = (actor: Actor) => ({ userId: actor.user.id, agent: actor.agent })

/** Stores the first files of a new item before anyone opens it, as version 1. */
export function createCodeState(itemId: string, files: Files, actor: Actor, message: string) {
  for (const p of Object.keys(files)) checkPath(p)
  checkSizes(files)
  const ydoc = new Y.Doc()
  const map = ydoc.getMap<Y.Text>(FILES)
  for (const [p, content] of Object.entries(files)) map.set(p, new Y.Text(content))
  db.prepare('INSERT OR REPLACE INTO doc_state (item_id, state, updated_at) VALUES (?, ?, ?)').run(itemId, Buffer.from(Y.encodeStateAsUpdate(ydoc)), now())
  saveVersion(itemId, filesOf(ydoc), message, authorOf(actor))
}

async function withCode<T>(itemId: string, fn: (doc: Y.Doc) => T | Promise<T>): Promise<T> {
  const conn = await hocuspocus.openDirectConnection(codeChannel(itemId), {} as never)
  try {
    return await fn(conn.document as unknown as Y.Doc)
  } finally {
    await conn.disconnect()
  }
}

/** The files as they are now, people's unsaved typing included. */
export function readFiles(itemId: string): Promise<Files> {
  return withCode(itemId, filesOf)
}

/** What `edits` make of `files`; an edit that can't apply says why, before anything changes. */
function applyEdits(files: Files, edits: CodeEdit[], keep: string[]): Files {
  const next = { ...files }
  for (const e of edits) {
    checkPath(e.path)
    const has = Object.hasOwn(next, e.path)
    if (e.op === 'write') {
      next[e.path] = e.content
    } else if (e.op === 'replace') {
      if (!has) throw new HTTPException(400, { message: `There is no file ${e.path}; write creates one.` })
      if (!e.find) throw new HTTPException(400, { message: 'replace needs the exact text to find.' })
      const count = next[e.path].split(e.find).length - 1
      if (count === 0) throw new HTTPException(400, { message: `The text to find is not in ${e.path} (it must match exactly, spaces and line breaks included). Read the file again: it may have changed.` })
      if (count > 1 && !e.all) throw new HTTPException(400, { message: `The text to find is in ${e.path} ${count} times; give more of the surrounding lines so it matches once, or all: true to change every one.` })
      next[e.path] = e.all ? next[e.path].split(e.find).join(e.replace) : next[e.path].replace(e.find, () => e.replace)
    } else if (e.op === 'delete') {
      if (!has) throw new HTTPException(400, { message: `There is no file ${e.path}.` })
      if (keep.includes(e.path)) throw new HTTPException(400, { message: `${e.path} can't be deleted: the page starts there.` })
      delete next[e.path]
    } else {
      if (!has) throw new HTTPException(400, { message: `There is no file ${e.path}.` })
      checkPath(e.to)
      if (Object.hasOwn(next, e.to)) throw new HTTPException(400, { message: `${e.to} already exists.` })
      if (keep.includes(e.path)) throw new HTTPException(400, { message: `${e.path} can't be renamed: the page starts there.` })
      next[e.to] = next[e.path]
      delete next[e.path]
    }
  }
  checkSizes(next)
  return next
}

/** Changes a live text to `to` by replacing only the part between what stays the same at both ends. */
function retext(text: Y.Text, to: string) {
  const from = text.toString()
  if (from === to) return
  let start = 0
  const max = Math.min(from.length, to.length)
  while (start < max && from[start] === to[start]) start++
  let end = 0
  while (end < max - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++
  text.delete(start, from.length - start - end)
  text.insert(start, to.slice(start, to.length - end))
}

/**
 * Applies an agent's or a person's edits to the live files in one change, saves a version with
 * `message`, and returns it with the diff. `keep` names files that must stay (a page's index.html).
 */
export async function editFiles(item: Item, actor: Actor, edits: CodeEdit[], message: string, keep: string[] = []) {
  if (!edits.length) throw new HTTPException(400, { message: 'No edits given.' })
  // Saved while the document is open, so storing it on close finds the version already there.
  const result = await withCode(item.id, (doc) => {
    savePeopleTyping(item.id, doc)
    const before = filesOf(doc)
    const next = applyEdits(before, edits, keep)
    const map = doc.getMap<Y.Text>(FILES)
    doc.transact(() => {
      for (const p of Object.keys(before)) if (!Object.hasOwn(next, p)) map.delete(p)
      for (const [p, content] of Object.entries(next)) {
        const text = map.get(p)
        if (text) retext(text, content)
        else map.set(p, new Y.Text(content))
      }
    })
    const after = filesOf(doc)
    return { before, after, version: saveVersion(item.id, after, message.trim() || 'Changed the files', authorOf(actor)) }
  })
  markItemEdited(item.id)
  if (actor.agent && (item.type === 'page' || item.type === 'report')) showAgent(item.id, actor.agent, Object.keys({ ...result.before, ...result.after }).filter((p) => result.before[p] !== result.after[p]))
  return result
}

/** Where an agent's change shows while the open pages build it: the files it wrote, then nothing. */
const AGENT_COLOR = '#1971c2'
const shown = new Map<string, ReturnType<typeof setTimeout>>()
let changes = 0
function showAgent(itemId: string, name: string, wrote: string[]) {
  const doc = hocuspocus.documents.get(codeChannel(itemId)) as unknown as { awareness?: { setLocalState(s: unknown): void } } | undefined
  if (!doc?.awareness || !wrote.length) return
  // `change` tells one change from the next; the open pages show the page being built once each.
  doc.awareness.setLocalState({ user: { name, color: AGENT_COLOR, agent: true }, wrote, change: ++changes })
  clearTimeout(shown.get(itemId))
  shown.set(
    itemId,
    setTimeout(() => {
      shown.delete(itemId)
      doc.awareness?.setLocalState(null)
    }, 8000),
  )
}

/** Puts the files back as they were in `version`, as a new version. */
export async function restoreFiles(item: Item, actor: Actor, version: number, keep: string[] = []) {
  const target = versionFiles(item.id, version)
  if (!target) throw new HTTPException(404, { message: `There is no version ${version} (the last 200 are kept).` })
  const now = await readFiles(item.id)
  const edits: CodeEdit[] = [
    ...Object.keys(now).filter((p) => !Object.hasOwn(target, p) && !keep.includes(p)).map((path) => ({ op: 'delete' as const, path })),
    ...Object.entries(target).filter(([p, c]) => now[p] !== c).map(([path, content]) => ({ op: 'write' as const, path, content })),
  ]
  if (!edits.length) return { version: null, before: now, after: now }
  return editFiles(item, actor, edits, `Restored version ${version}`, keep)
}

/** The diff of an edit, for a tool's answer. */
export function editDiff(before: Files, after: Files) {
  return unifiedDiff(before, after, { from: 'before', to: 'after' })
}
