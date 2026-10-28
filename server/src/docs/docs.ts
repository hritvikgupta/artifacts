/**
 * Agent-side access to Word-style documents. Reads and edits go through a Hocuspocus direct
 * connection, so a change lands in the live Yjs document and every open editor shows it at once.
 * The document is addressed in top-level blocks (heading, paragraph, list, table…), numbered from 0.
 */
import { TiptapTransformer } from '@hocuspocus/transformer'
import { MarkdownManager } from '@tiptap/markdown'
import type { JSONContent } from '@tiptap/core'
import * as Y from 'yjs'
import { hocuspocus } from '../collab.ts'
import { db, now } from '../db.ts'
import { docExtensions } from './schema.ts'

const FIELD = 'default'
const markdown = new MarkdownManager({ extensions: docExtensions })
const transformer = TiptapTransformer.extensions(docExtensions)

export const docName = (itemId: string) => `doc.${itemId}`

function parse(md: string): JSONContent[] {
  return markdown.parse(md).content ?? []
}

/** Builds Yjs block elements for markdown, ready to insert into a live document. */
function blocksFor(md: string): Array<Y.XmlElement | Y.XmlText> {
  const temp = transformer.toYdoc({ type: 'doc', content: parse(md) }, FIELD)
  return temp
    .getXmlFragment(FIELD)
    .toArray()
    .map((node) => (node as Y.XmlElement | Y.XmlText).clone())
}

/** Stores the first version of a new document before anyone opens it. */
export function createDocState(itemId: string, md: string) {
  const ydoc = transformer.toYdoc({ type: 'doc', content: parse(md || '') }, FIELD)
  db.prepare('INSERT OR REPLACE INTO doc_state (item_id, state, updated_at) VALUES (?, ?, ?)').run(
    itemId, Buffer.from(Y.encodeStateAsUpdate(ydoc)), now(),
  )
}

async function withDoc<T>(itemId: string, fn: (doc: Y.Doc) => T | Promise<T>): Promise<T> {
  const conn = await hocuspocus.openDirectConnection(docName(itemId), {} as never)
  try {
    return await fn(conn.document as unknown as Y.Doc)
  } finally {
    await conn.disconnect()
  }
}

export type DocBlock = { index: number; type: string; markdown: string }

export function blocksOf(doc: Y.Doc): DocBlock[] {
  const json = transformer.fromYdoc(doc, FIELD) as JSONContent
  return (json.content ?? []).map((node, index) => ({
    index,
    type: node.type ?? 'unknown',
    markdown: markdown.serialize({ type: 'doc', content: [node] }).trim(),
  }))
}

/** The document as Tiptap JSON, as it is now (people's edits included). */
export function docJson(itemId: string) {
  return withDoc(itemId, (doc) => transformer.fromYdoc(doc, FIELD) as JSONContent)
}

export function readDoc(itemId: string) {
  return withDoc(itemId, (doc) => {
    const blocks = blocksOf(doc)
    return { blocks, markdown: blocks.map((b) => b.markdown).join('\n\n') }
  })
}

export type DocEdit =
  | { op: 'append'; markdown: string }
  | { op: 'insert_after'; index: number; markdown: string }
  | { op: 'replace_block'; index: number; markdown: string }
  | { op: 'delete_block'; index: number }
  | { op: 'replace_all'; markdown: string }
  | { op: 'replace_text'; find: string; replace: string }

/** Every text run in document order (paragraphs, headings, list items, table cells). */
function textRuns(doc: Y.Doc): Y.XmlText[] {
  const out: Y.XmlText[] = []
  const walk = (node: Y.XmlElement | Y.XmlFragment) => {
    for (const child of node.toArray()) {
      if (child instanceof Y.XmlText) out.push(child)
      else if (child instanceof Y.XmlElement) walk(child)
    }
  }
  walk(doc.getXmlFragment(FIELD))
  return out
}

type Delta = Array<{ insert: string | object; attributes?: Record<string, unknown> }>
const plainOf = (text: Y.XmlText) => (text.toDelta() as Delta).map((d) => (typeof d.insert === 'string' ? d.insert : '\u0000')).join('')

/** Formatting (bold, links, comment highlights…) in effect at a character. */
function attributesAt(text: Y.XmlText, index: number) {
  let pos = 0
  for (const d of text.toDelta() as Delta) {
    const len = typeof d.insert === 'string' ? d.insert.length : 1
    if (index < pos + len) return d.attributes ?? {}
    pos += len
  }
  return {}
}

export function editDoc(itemId: string, edit: DocEdit) {
  return withDoc(itemId, (doc) => {
    const fragment = doc.getXmlFragment(FIELD)
    const count = fragment.length
    if (edit.op === 'replace_text') {
      // Changes only the matched words, so formatting and comment highlights around them stay.
      for (const text of textRuns(doc)) {
        const at = plainOf(text).indexOf(edit.find)
        if (at < 0) continue
        const attrs = attributesAt(text, at)
        doc.transact(() => {
          text.delete(at, edit.find.length)
          text.insert(at, edit.replace, attrs)
        })
        return { blocks: blocksOf(doc).length, replaced: true }
      }
      throw new Error(`"${edit.find}" was not found inside a single paragraph, heading, list item or table cell.`)
    }
    const checkIndex = (i: number) => {
      if (!Number.isInteger(i) || i < 0 || i >= count) throw new Error(`Block ${i} does not exist; the document has blocks 0–${count - 1}.`)
    }
    doc.transact(() => {
      switch (edit.op) {
        case 'append':
          fragment.insert(count, blocksFor(edit.markdown))
          break
        case 'insert_after':
          if (edit.index !== -1) checkIndex(edit.index)
          fragment.insert(edit.index + 1, blocksFor(edit.markdown))
          break
        case 'replace_block':
          checkIndex(edit.index)
          fragment.delete(edit.index, 1)
          fragment.insert(edit.index, blocksFor(edit.markdown))
          break
        case 'delete_block':
          checkIndex(edit.index)
          fragment.delete(edit.index, 1)
          break
        case 'replace_all':
          fragment.delete(0, count)
          fragment.insert(0, blocksFor(edit.markdown))
          break
      }
    })
    return { blocks: blocksOf(doc).length }
  })
}

/** Marks the first occurrence of `quote` (inside one paragraph or heading) with a comment thread. */
export function markQuote(itemId: string, quote: string, threadId: string) {
  return withDoc(itemId, (doc) => {
    const fragment = doc.getXmlFragment(FIELD)
    const texts: Y.XmlText[] = []
    const walk = (node: Y.XmlElement | Y.XmlFragment) => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlText) texts.push(child)
        else if (child instanceof Y.XmlElement) walk(child)
      }
    }
    walk(fragment)
    for (const text of texts) {
      const at = plainOf(text).indexOf(quote)
      if (at >= 0) {
        doc.transact(() => text.format(at, quote.length, { comment: { threadId } }))
        return true
      }
    }
    return false
  })
}

/** Removes a thread's highlight (when the thread is deleted). */
export function unmarkThread(itemId: string, threadId: string) {
  return withDoc(itemId, (doc) => {
    const walk = (node: Y.XmlElement | Y.XmlFragment) => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlText) {
          let pos = 0
          for (const d of child.toDelta() as Array<{ insert: string | object; attributes?: Record<string, { threadId?: string }> }>) {
            const len = typeof d.insert === 'string' ? d.insert.length : 1
            if (d.attributes?.comment?.threadId === threadId) child.format(pos, len, { comment: null })
            pos += len
          }
        } else if (child instanceof Y.XmlElement) walk(child)
      }
    }
    doc.transact(() => walk(doc.getXmlFragment(FIELD)))
  })
}
