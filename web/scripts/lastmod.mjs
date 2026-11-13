/**
 * When each file of the repository last changed, from git: a page's <lastmod> in the sitemap is the
 * newest date among the files it is made from (web/scripts/blog.mjs), so it moves only when the page
 * does.
 *
 * The production image is built without .git (deploy.sh sends the tree without it), so deploy.sh first
 * runs this file, which writes the dates to web/.lastmod.json, and the build there reads that file. A
 * file git has no date for (one not committed yet) has none, and a page none of whose files has a
 * date gets no <lastmod>.
 *
 *   node web/scripts/lastmod.mjs     writes web/.lastmod.json
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SAVED = path.join(ROOT, 'web/.lastmod.json')

/** Each file's last commit date (YYYY-MM-DD), by its path from the repository's root. */
function fromGit() {
  const log = execFileSync('git', ['log', '--format=@%cs', '--name-only', '--no-renames'], { cwd: ROOT, maxBuffer: 512 * 1024 * 1024, encoding: 'utf8' })
  const dates = {}
  let date = ''
  // Newest commits first: a file's first appearance is its last change.
  for (const line of log.split('\n')) {
    if (line.startsWith('@')) date = line.slice(1)
    else if (line && !(line in dates)) dates[line] = date
  }
  return dates
}

let dates = null
function lastEdits() {
  if (dates) return dates
  if (fs.existsSync(path.join(ROOT, '.git'))) dates = fromGit()
  else if (fs.existsSync(SAVED)) dates = JSON.parse(fs.readFileSync(SAVED, 'utf8'))
  else dates = {}
  return dates
}

/** The newest last-change date among `files` (paths from the repository's root), or null when none has one. */
export function lastEdited(files) {
  const known = files.map((f) => lastEdits()[f]).filter(Boolean).sort()
  return known.at(-1) ?? null
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = fromGit()
  fs.writeFileSync(SAVED, JSON.stringify(all))
  console.log(`lastmod: ${Object.keys(all).length} files dated in ${path.relative(ROOT, SAVED)}`)
}
