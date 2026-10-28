/**
 * Targeted changes to one design file, so an agent changes what it means to and leaves the rest of
 * the file — including people's edits — as it is. Artboards and components are edited by CSS
 * selector; tokens.json by token path.
 */
import { JSDOM } from 'jsdom'
import { setInlineStyles } from '../../../shared/design-style.ts'

export type EditOp = {
  op: 'set_style' | 'set_text' | 'set_html' | 'replace' | 'insert' | 'remove' | 'set_attrs' | 'add_class' | 'remove_class' | 'replace_text' | 'set_token' | 'remove_token'
  selector?: string
  all?: boolean
  styles?: Record<string, string | null>
  text?: string
  html?: string
  position?: 'before' | 'after' | 'prepend' | 'append'
  attrs?: Record<string, string | null>
  classes?: string[]
  find?: string
  replace?: string
  token?: string
  value?: unknown
  type?: string
  mode?: string
  description?: string
}

const WHERE = { before: 'beforebegin', after: 'afterend', prepend: 'afterbegin', append: 'beforeend' } as const

function fail(i: number, op: EditOp, message: string): never {
  throw new Error(`Edit ${i + 1} (${op.op}${op.selector ? ` ${op.selector}` : op.token ? ` ${op.token}` : ''}): ${message}`)
}

function targets(doc: Document, op: EditOp, i: number) {
  if (!op.selector) fail(i, op, 'needs selector.')
  let found: Element[]
  try {
    found = [...doc.querySelectorAll(op.selector)]
  } catch {
    fail(i, op, 'is not a valid CSS selector.')
  }
  if (!found.length) {
    fail(i, op, i === 0
      ? 'matches nothing in this file. Read it again for the current markup.'
      : `matches nothing in this file as ${i === 1 ? 'edit 1' : `edits 1–${i}`} of this call left it (each edit sees the file after the ones before it; set_attrs class replaces all classes — use add_class to keep them). Read it again for the current markup.`)
  }
  if (found.length > 1 && !op.all) fail(i, op, `matches ${found.length} elements. Make the selector specific, or pass all: true.`)
  return found
}

function need<T>(v: T | undefined, i: number, op: EditOp, name: string): T {
  if (v === undefined) fail(i, op, `needs ${name}.`)
  return v
}

function applyDom(doc: Document, op: EditOp, i: number) {
  const els = targets(doc, op, i)
  for (const el of els) {
    const isRoot = el === doc.body || el === doc.documentElement || el === doc.head
    switch (op.op) {
      case 'set_style': {
        let next: string
        try {
          next = setInlineStyles(el.getAttribute('style') ?? '', need(op.styles, i, op, 'styles'))
        } catch (err) {
          fail(i, op, (err as Error).message)
        }
        if (next) el.setAttribute('style', next)
        else el.removeAttribute('style')
        break
      }
      case 'set_text':
        el.textContent = need(op.text, i, op, 'text')
        break
      case 'set_html':
        el.innerHTML = need(op.html, i, op, 'html')
        break
      case 'replace':
        if (isRoot) fail(i, op, 'cannot replace <html>, <head> or <body>; use set_html on body.')
        el.outerHTML = need(op.html, i, op, 'html')
        break
      case 'insert': {
        const pos = need(op.position, i, op, 'position (before, after, prepend or append)')
        if (isRoot && (pos === 'before' || pos === 'after')) fail(i, op, `cannot insert ${pos} <${el.tagName.toLowerCase()}>.`)
        el.insertAdjacentHTML(WHERE[pos], need(op.html, i, op, 'html'))
        break
      }
      case 'remove':
        if (isRoot) fail(i, op, 'cannot remove <html>, <head> or <body>.')
        el.remove()
        break
      case 'set_attrs':
        for (const [k, v] of Object.entries(need(op.attrs, i, op, 'attrs'))) {
          // On an instance an attribute is a prop value; on any other element on… is an event handler.
          if (/^on/i.test(k) && el.tagName !== 'X-COMPONENT') fail(i, op, `"${k}": designs are static; no event handlers.`)
          if (v === null) el.removeAttribute(k)
          else el.setAttribute(k, v)
        }
        break
      case 'add_class':
        el.classList.add(...need(op.classes, i, op, 'classes'))
        break
      case 'remove_class':
        el.classList.remove(...need(op.classes, i, op, 'classes'))
        break
    }
  }
  return els.length
}

/** Applies edits to an artboard or component file in order. Any failing edit fails them all. */
export function editHtml(content: string, ops: EditOp[]) {
  let text = content
  let dom: JSDOM | null = null
  const flush = () => {
    if (dom) text = `<!doctype html>\n${dom.window.document.documentElement.outerHTML}\n`
    dom = null
  }
  const changes: string[] = []
  ops.forEach((op, i) => {
    if (op.op === 'set_token' || op.op === 'remove_token') fail(i, op, 'token edits go to tokens.json.')
    if (op.op === 'replace_text') {
      flush()
      const find = need(op.find, i, op, 'find')
      const replace = need(op.replace, i, op, 'replace')
      const count = find ? text.split(find).length - 1 : 0
      if (!count) fail(i, op, `"${find.slice(0, 80)}" is not in the file. Read it again for the exact text.`)
      if (count > 1 && !op.all) fail(i, op, `"${find.slice(0, 80)}" occurs ${count} times. Include more text around it, or pass all: true.`)
      text = op.all ? text.split(find).join(replace) : text.replace(find, () => replace)
      changes.push(`replaced ${op.all ? count : 1} occurrence${count > 1 && op.all ? 's' : ''}`)
      return
    }
    dom ??= new JSDOM(text)
    const n = applyDom(dom.window.document, op, i)
    changes.push(`${op.op} ${op.selector}: ${n} element${n > 1 ? 's' : ''}`)
  })
  flush()
  return { content: text, changes }
}

/** Applies set_token / remove_token edits to tokens.json. */
export function editTokens(content: string, ops: EditOp[]) {
  const tokens = JSON.parse(content || '{}') as Record<string, unknown>
  const changes: string[] = []
  ops.forEach((op, i) => {
    if (op.op !== 'set_token' && op.op !== 'remove_token') fail(i, op, 'tokens.json takes set_token and remove_token.')
    const path = need(op.token, i, op, 'token (a dotted path like "color.accent")').split('.')
    let node = tokens as Record<string, unknown>
    for (const key of path.slice(0, -1)) {
      if (typeof node[key] !== 'object' || node[key] === null) {
        if (op.op === 'remove_token') fail(i, op, 'no such token.')
        node[key] = {}
      }
      node = node[key] as Record<string, unknown>
    }
    const last = path.at(-1)!
    if (op.op === 'remove_token') {
      if (!(last in node)) fail(i, op, 'no such token.')
      delete node[last]
      changes.push(`removed ${op.token}`)
      return
    }
    const token = (typeof node[last] === 'object' && node[last] !== null ? node[last] : {}) as Record<string, unknown>
    const value = need(op.value, i, op, 'value')
    if (op.mode) {
      const ext = (token.$extensions ?? {}) as Record<string, unknown>
      ext.modes = { ...((ext.modes as Record<string, unknown>) ?? {}), [op.mode]: value }
      token.$extensions = ext
      if (token.$value === undefined) fail(i, op, `set the token's main value before its ${op.mode} value.`)
    } else token.$value = value
    if (op.type) token.$type = op.type
    if (op.description !== undefined) token.$description = op.description
    node[last] = token
    changes.push(`set ${op.token}${op.mode ? ` (${op.mode})` : ''}`)
  })
  return { content: `${JSON.stringify(tokens, null, 2)}\n`, changes }
}
