/**
 * Edits an element's `style="…"` text with PostCSS, keeping every value exactly as written (the
 * browser's CSSOM would rewrite #ffffff as rgb(255, 255, 255) and drop what it cannot parse).
 * Component templates may hold Mustache tags in a style (`{{#featured}}outline: …;{{/featured}}`,
 * `color: {{tone}}`); they are kept where they are while other properties change.
 */
import postcss, { type Comment, type Declaration, type Rule } from 'postcss'

type Node = { kind: 'decl'; prop: string; value: string; important: boolean } | { kind: 'tag'; text: string }

const TAG = /\{\{\{?[\s\S]*?\}\}\}?/g
const MARK = /\/\*folio-tag-(\d+)\*\//g

/** The style as an ordered list of declarations and Mustache tags. Throws when it is not valid CSS. */
function parse(style: string): Node[] {
  const tags: string[] = []
  // A tag between declarations becomes a comment node; one inside a value (color: {{tone}}) becomes
  // a word in that value. Both are put back exactly as written.
  let marked = ''
  let last = 0
  for (const m of style.matchAll(TAG)) {
    marked += style.slice(last, m.index)
    last = m.index + m[0].length
    const i = tags.push(m[0]) - 1
    const inValue = marked.lastIndexOf(':') > marked.lastIndexOf(';') && marked.lastIndexOf(':') > marked.lastIndexOf('*/')
    marked += inValue ? `__folio_tag_${i}__` : `/*folio-tag-${i}*/`
  }
  marked += style.slice(last)
  const restore = (s: string) => s.replace(MARK, (_, i: string) => tags[Number(i)]).replace(/__folio_tag_(\d+)__/g, (_, i: string) => tags[Number(i)])
  let rule: Rule
  try {
    rule = postcss.parse(`x{${marked}}`).first as Rule
  } catch (err) {
    throw new Error(`This element's style is not valid CSS, so it was left unchanged: ${(err as Error).message.replace(/^.*?:\d+:\d+:\s*/, '')}`)
  }
  return (rule.nodes ?? []).flatMap((n): Node[] => {
    if (n.type === 'comment') {
      const m = (n as Comment).text.match(/^folio-tag-(\d+)$/)
      return m ? [{ kind: 'tag', text: tags[Number(m[1])] }] : []
    }
    if (n.type !== 'decl') return []
    const d = n as Declaration
    const raw = (d.raws.value as { raw?: string } | undefined)?.raw ?? d.value
    return [{ kind: 'decl', prop: restore(d.prop).toLowerCase(), value: restore(raw).trim(), important: d.important }]
  })
}

function serialize(nodes: Node[]) {
  const hasTags = nodes.some((n) => n.kind === 'tag')
  const parts = nodes.map((n) => (n.kind === 'tag' ? n.text : `${n.prop}: ${n.value}${n.important ? ' !important' : ''}`))
  // Plain styles keep their usual "a: 1; b: 2" form; with tags every declaration ends in ";" so a
  // section can open or close between any two of them.
  if (!hasTags) return parts.join('; ')
  return nodes.map((n, i) => (n.kind === 'tag' ? n.text : `${parts[i]};`)).join(' ').replace(/\s+/g, ' ').trim()
}

export function parseInlineStyle(style: string): Array<{ prop: string; value: string; important: boolean }> {
  try {
    return parse(style).filter((n): n is Extract<Node, { kind: 'decl' }> => n.kind === 'decl')
  } catch {
    return []
  }
}

/** The style text with these properties set (a null or empty value removes the property). Throws, changing nothing, when the style cannot be read. */
export function setInlineStyles(style: string, changes: Record<string, string | null>) {
  const nodes = parse(style)
  for (const [rawProp, rawValue] of Object.entries(changes)) {
    const prop = rawProp.trim().toLowerCase()
    const value = rawValue?.trim() ?? ''
    // Only declarations outside {{#…}} / {{^…}} sections are the element's own value; ones inside a
    // section apply only when it renders, so they stay as written.
    let depth = 0
    const outside = nodes.map((n) => {
      if (n.kind === 'tag') depth = Math.max(0, depth + (/^\{\{[#^]/.test(n.text) ? 1 : /^\{\{\//.test(n.text) ? -1 : 0))
      return depth === 0
    })
    const matches = nodes.map((n, i) => (n.kind === 'decl' && n.prop === prop && outside[i] ? i : -1)).filter((i) => i >= 0)
    const at = matches[0] ?? -1
    // Later duplicates outside sections go; the first one is updated in place.
    for (const i of matches.slice(1).reverse()) nodes.splice(i, 1)
    if (!value) {
      if (at >= 0) nodes.splice(at, 1)
      continue
    }
    const important = /!important\s*$/i.test(value)
    const decl: Node = { kind: 'decl', prop, value: value.replace(/\s*!important\s*$/i, ''), important }
    if (at >= 0) nodes[at] = decl
    else nodes.push(decl)
  }
  return serialize(nodes)
}

export function inlineStyleValue(style: string, prop: string) {
  return parseInlineStyle(style).find((d) => d.prop === prop.toLowerCase())?.value ?? ''
}
