// Copies the whiteboard's own font (Nunito, the font agents' text is measured and drawn in) from the
// @excalidraw/excalidraw package into public/excalidraw/fonts, with its licence (SIL Open Font License
// 1.1), so the board loads it from this site (window.EXCALIDRAW_ASSET_PATH = '/excalidraw/'). Excalidraw's
// other fonts, picked by people in its menu, load from Excalidraw's own CDN as they do by default.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const from = path.join(path.dirname(require.resolve('@excalidraw/excalidraw')), 'fonts', 'Nunito')
const to = path.join(here, '..', 'public', 'excalidraw', 'fonts')
fs.rmSync(to, { recursive: true, force: true })
fs.cpSync(from, path.join(to, 'Nunito'), { recursive: true })
fs.copyFileSync(path.join(here, 'fonts', 'Nunito-OFL.txt'), path.join(to, 'Nunito', 'OFL.txt'))
console.log(`Nunito copied to ${path.relative(process.cwd(), to)}`)
