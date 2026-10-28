/**
 * A working page as one HTML document: its index.html with the item's own stylesheets and scripts
 * written in (<link rel="stylesheet" href="style.css">, <script src="app.js">) and its own SVG files
 * as data URLs. The page runs in a sandboxed frame that can't fetch anything from Folio, so all of
 * it has to be inside. Works on any DOM Document (the browser's, or JSDOM's on the server).
 */

export const PAGE_ENTRY = 'index.html'

/** A reference in the page to one of the item's files: "style.css", "./js/app.js". */
const localPath = (ref: string | null, files: Record<string, string>) => {
  if (!ref || /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//') || ref.startsWith('/')) return null
  const path = ref.split(/[?#]/)[0].replace(/^\.\//, '')
  return Object.hasOwn(files, path) ? path : null
}

const svgUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(svg)))}`

/** `doc` is index.html parsed; it is changed in place and returned as HTML. */
export function composePage(doc: Document, files: Record<string, string>): string {
  for (const link of [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]) {
    const path = localPath(link.getAttribute('href'), files)
    if (!path) continue
    const style = doc.createElement('style')
    style.setAttribute('data-file', path)
    style.textContent = files[path]
    link.replaceWith(style)
  }
  for (const script of [...doc.querySelectorAll('script[src]')]) {
    const path = localPath(script.getAttribute('src'), files)
    if (!path) continue
    script.removeAttribute('src')
    script.setAttribute('data-file', path)
    // "</script" would end the inline script early; "<\/script" means the same inside JavaScript strings.
    script.textContent = files[path].replace(/<\/script/gi, '<\\/script')
  }
  for (const el of [...doc.querySelectorAll('img[src], image[href], source[src]')]) {
    const attr = el.hasAttribute('src') ? 'src' : 'href'
    const path = localPath(el.getAttribute(attr), files)
    if (path?.endsWith('.svg')) el.setAttribute(attr, svgUrl(files[path]))
  }
  return `<!doctype html>\n${doc.documentElement.outerHTML}`
}
