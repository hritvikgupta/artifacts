/**
 * An element's text as a reader sees it, for labels: a <br> and the edges of block elements count as
 * spaces ("An office<br>for your agents" reads "An office for your agents", where textContent gives
 * "An officefor your agents"). Used by the browser and the server alike.
 */
const BLOCK = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BR', 'DD', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TD', 'TH', 'TR', 'UL'])

export function elementText(el: Element): string {
  const parts: string[] = []
  const walk = (node: Node) => {
    if (node.nodeType === 3) parts.push(node.nodeValue ?? '')
    if (node.nodeType !== 1) return
    const block = BLOCK.has((node as Element).tagName.toUpperCase())
    if (block) parts.push(' ')
    node.childNodes.forEach(walk)
    if (block) parts.push(' ')
  }
  el.childNodes.forEach(walk)
  return parts.join('').replace(/\s+/g, ' ').trim()
}
