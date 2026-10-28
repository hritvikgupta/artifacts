/**
 * Draws each blog post's cover (1200 × 630, also its link preview) in headless Chromium:
 * web/content/blog/covers/<slug>.png, from the post's title and category. Run it after adding a
 * post or changing a title (`npm run covers -w web`); the build refuses a post without a cover.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { parse as parseYaml } from 'yaml'

const WEB = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(WEB, 'content/blog')
const COVERS = path.join(SOURCE, 'covers')
// Fonts inline: a page set from a string cannot load files from disk.
const font = (file) => `data:font/woff2;base64,${fs.readFileSync(path.resolve(WEB, '../node_modules', file)).toString('base64')}`
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The brand orb, large: the same 7 × 7 dot sphere as the logo.
const orb = Array.from({ length: 49 }, (_, i) => [(i % 7) - 3, Math.floor(i / 7) - 3])
  .filter(([x, y]) => x * x + y * y <= 10)
  .map(([x, y]) => `<circle cx="${16 + x * 3.3}" cy="${16 + y * 3.3}" r="${Math.max(0.55, 1.35 * (1 - ((x + 1.5) ** 2 + (y + 1.5) ** 2) / 30) + 0.3)}" fill="#3764e0"/>`)
  .join('')

const html = ({ title, category }) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: R; src: url(${font('@fontsource-variable/rethink-sans/files/rethink-sans-latin-wght-normal.woff2')}); font-weight: 400 800; }
@font-face { font-family: I; src: url(${font('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')}); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; overflow: hidden; position: relative; background: #fff; font-family: I; color: #09090b; }
.dots { position: absolute; inset: 0; background-image: radial-gradient(circle, rgb(55 100 224 / 0.15) 1.3px, transparent 1.6px); background-size: 22px 22px; -webkit-mask-image: linear-gradient(110deg, transparent 45%, #000 85%); }
.orb { position: absolute; right: 64px; top: 50%; width: 330px; height: 330px; transform: translateY(-50%); }
.brand { position: absolute; left: 72px; top: 60px; display: flex; align-items: center; gap: 10px; font: 500 26px/1 R; letter-spacing: -0.01em; }
.brand svg { width: 38px; height: 38px; }
.brand span { color: #71717a; font-weight: 400; }
.kicker { position: absolute; left: 72px; top: 176px; font: 600 20px/1 I; letter-spacing: 0.06em; text-transform: uppercase; color: #3764e0; }
h1 { position: absolute; left: 72px; top: 214px; width: 690px; font: 400 58px/1.08 R; letter-spacing: -0.035em; text-wrap: balance; }
.url { position: absolute; left: 72px; bottom: 56px; font: 500 20px/1 R; color: #71717a; }
</style></head><body>
<div class="dots"></div>
<svg class="orb" viewBox="0 0 32 32">${orb}</svg>
<div class="brand"><svg viewBox="0 0 32 32">${orb}</svg>Artifacts <span>Blog</span></div>
<div class="kicker">${escape(category)}</div>
<h1>${escape(title)}</h1>
<div class="url">tryartifacts.com/blog</div>
</body></html>`

fs.mkdirSync(COVERS, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  for (const file of fs.readdirSync(SOURCE).filter((f) => f.endsWith('.md'))) {
    const meta = parseYaml(fs.readFileSync(path.join(SOURCE, file), 'utf8').match(/^---\n([\s\S]*?)\n---/)[1])
    await page.setContent(html(meta), { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().bottom > 560)
    if (overflow) throw new Error(`${file}: the title is too long for the cover`)
    const out = path.join(COVERS, file.replace(/\.md$/, '.png'))
    await page.screenshot({ path: out })
    console.log('cover:', path.relative(WEB, out))
  }
} finally {
  await browser.close()
}
