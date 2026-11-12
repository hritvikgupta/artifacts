/**
 * The O*NET facts each role page quotes (web/src/lib/roles/onet.json) and the titles the roles search
 * matches (web/src/lib/roles/titles.json), from the O*NET 31.0 Database by the U.S. Department of
 * Labor, Employment and Training Administration (CC BY 4.0). For each role in web/src/lib/roles/list.ts:
 * its occupation's title and description, the job titles its workers report, the tasks its page lists
 * (the ones the role's work in web/src/lib/roles/work names, filled up to eight with those O*NET rates
 * most important), and the apps of web/src/lib/roles/apps.ts that O*NET lists as software it uses.
 * Text is O*NET's own, unchanged; we choose which of it to show.
 *
 * It also checks web/src/lib/roles/work: every role has an entry, with six requests, an artifact the page
 * can draw and no two artifacts of the same name, and every task it names is one of its occupation's
 * tasks; and web/src/lib/roles/sources.ts: every source a role names exists, and every source is named
 * somewhere.
 *
 * Run: node scripts/roles-onet.mjs [folder with the O*NET 31.0 CSV files]. Without a folder it
 * downloads them from onetcenter.org into the system's temporary folder first.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CATEGORIES } from '../src/lib/roles/list.ts'
import { APPS, EVERYONE } from '../src/lib/roles/apps.ts'
import { ROLE_SOURCES, SOURCES } from '../src/lib/roles/sources.ts'
import { WORK } from '../src/lib/roles/work/index.ts'

const VERSION = '31.0'
const FILES = ['occupation_data', 'task_statements', 'task_ratings', 'software_skills', 'sample_of_reported_titles']
const OUT = path.resolve(import.meta.dirname, '../src/lib/roles')
/** How many tasks a page lists at least, when its work does not name them. */
const SHOWN = 8
/** How many requests a role's page shows. */
const ASKS = 6
/** How many reported titles and apps of its own a role keeps. */
const TITLES = 8
const APPS_OF_ROLE = 8

async function csvFolder() {
  if (process.argv[2]) return path.resolve(process.argv[2])
  const dir = path.join(os.tmpdir(), `onet-${VERSION}`)
  fs.mkdirSync(dir, { recursive: true })
  for (const name of FILES) {
    const file = path.join(dir, `${name}.csv`)
    if (fs.existsSync(file)) continue
    const url = `https://www.onetcenter.org/dl_files/database/db_${VERSION.replace('.', '_')}_csv/${name}.csv`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    console.log(`roles-onet: downloaded ${name}.csv`)
  }
  return dir
}

/** Rows of a CSV file as objects keyed by its header (fields may be quoted, with "" for a quote). */
function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const endRow = () => {
    row.push(field)
    rows.push(row)
    row = []
    field = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else field += c
  }
  if (field || row.length) endRow()
  const [head, ...body] = rows
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])))
}

const group = (rows, key) => {
  const by = new Map()
  for (const r of rows) by.set(r[key], [...(by.get(r[key]) ?? []), r])
  return by
}

const dir = await csvFolder()
const read = (name) => readCsv(path.join(dir, `${name}.csv`))
const CODE = 'O*NET-SOC Code'
const occupations = new Map(read('occupation_data').map((r) => [r[CODE], r]))
const tasksOf = group(read('task_statements'), CODE)
const importance = new Map(read('task_ratings').filter((r) => r['Scale ID'] === 'IM').map((r) => [`${r[CODE]} ${r['Task ID']}`, Number(r['Data Value'])]))
const softwareOf = group(read('software_skills'), CODE)
const titlesOf = group(read('sample_of_reported_titles'), CODE)

/** What is wrong with the artifact a role's page opens on, by its kind (web/src/lib/roles/work/make.ts). */
function sampleProblems(s) {
  const p = []
  const table = (t, what) => {
    for (const row of t.rows) if (row.length !== t.head.length) p.push(`a row of ${what} has ${row.length} cells, not ${t.head.length}`)
  }
  const chart = (c) => {
    for (const series of c.series) if (series.values.length !== c.x.length) p.push(`the chart "${c.title}" has ${series.values.length} values for ${series.name}, not ${c.x.length}`)
  }
  const figures = (list, n, trends) => {
    if (list.length !== n) p.push(`${list.length} headline numbers, not ${n}`)
    for (const f of list) {
      if (Number.isNaN(amount(f.value)) || (f.was && Number.isNaN(amount(f.was)))) p.push(`the headline number "${f.label}" is not a number`)
      if (trends && !f.trend?.length) p.push(`the headline number "${f.label}" has no trend`)
    }
  }
  if (s.type === 'sheet') {
    if (!s.rows[s.mark]) p.push(`the sheet's selected row ${s.mark} is not one of its rows`)
    table(s, 'the sheet')
    if (s.more.head.length > s.head.length) p.push(`the sheet's second table is wider than its first`)
    table(s.more, "the sheet's second table")
  } else if (s.type === 'doc') {
    if (!s.body.length) p.push('the document has no words')
    if (!(s.pages >= 1)) p.push(`the document has ${s.pages} pages`)
  } else if (s.type === 'report') {
    figures(s.figures, 3)
    chart(s.chart)
    if (!s.body.length) p.push('the report has no words')
  } else if (s.type === 'slides') {
    if (!s.slides[s.at]) p.push(`slide ${s.at} is not one of the deck's`)
    if (!s.stats === !s.chart) p.push('the slide needs either headline numbers or a chart')
    if (s.chart) chart(s.chart)
  } else if (s.type === 'dashboard') {
    figures(s.figures, 4, true)
    chart(s.chart)
    table(s.table, "the dashboard's table")
  } else p.push(`the page cannot draw a ${s.type}`)
  return p
}

/** A headline number's value, as the page reads it ("$4.2m", "(3.1)", "12%"); the same reading as web/src/components/landing/RoleCharts.tsx. */
function amount(text) {
  const t = text.replace(/[−–]/g, '-').replace(/,/g, '')
  return Number(t.match(/-?\d+(\.\d+)?/)?.[0] ?? NaN)
}

const problems = []
const roles = {}
const titles = {}
const usedSources = new Set()
const slugs = new Set()
for (const category of CATEGORIES) {
  for (const role of category.roles) {
    const { slug, code } = role
    if (slugs.has(slug)) problems.push(`${slug}: listed twice`)
    slugs.add(slug)
    const occupation = occupations.get(code)
    const work = WORK[slug]
    if (!occupation) {
      problems.push(`${slug}: ${code} is not an O*NET ${VERSION} occupation`)
      continue
    }
    if (!work) {
      problems.push(`${slug}: no entry in work/`)
      continue
    }
    if (work.asks.length !== ASKS) problems.push(`${slug}: ${work.asks.length} requests, not ${ASKS}`)
    const { sample } = work
    for (const p of sampleProblems(sample)) problems.push(`${slug}: ${p}`)
    const files = [sample.file, ...work.asks.map((a) => a.file)]
    if (new Set(files).size !== files.length) problems.push(`${slug}: two of its artifacts have the same name`)
    const all = tasksOf.get(code) ?? []
    const byId = new Map(all.map((t) => [Number(t['Task ID']), t]))
    // Most important first; tasks O*NET has not rated yet come after, in O*NET's order.
    const ranked = all
      .map((t, i) => ({ t, i, im: importance.get(`${code} ${t['Task ID']}`) }))
      .sort((a, b) => (b.im ?? -1) - (a.im ?? -1) || a.i - b.i)
      .map(({ t }) => Number(t['Task ID']))
    const made = [sample.task, ...work.asks.map((a) => a.task)]
    for (const id of [...(work.tasks ?? []), ...made]) if (!byId.has(id)) problems.push(`${slug}: task ${id} is not one of ${code}'s tasks`)
    // The tasks the work is for, then the most important others up to SHOWN, in O*NET's order of importance.
    const listed = new Set(made)
    if (work.tasks) for (const id of work.tasks) listed.add(id)
    else for (const id of ranked) if (listed.size < SHOWN) listed.add(id)
    const order = work.tasks ?? ranked
    const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length + ranked.indexOf(id))
    const shown = [...listed].filter((id) => byId.has(id)).sort((a, b) => rank(a) - rank(b))
    for (const key of ROLE_SOURCES[slug] ?? []) {
      if (!SOURCES[key]) problems.push(`${slug}: no source "${key}"`)
      usedSources.add(key)
    }
    if (!ROLE_SOURCES[slug]) problems.push(`${slug}: no entry in sources.ts`)
    // The role's own apps: those O*NET lists as its software, hot technology in demand first, then hot, then the rest.
    const software = softwareOf.get(code) ?? []
    const weight = (s) => (s['Hot Technology'] === 'Y' ? 0 : 2) + (s['In Demand'] === 'Y' ? 0 : 1)
    const apps = [...new Set(software.toSorted((a, b) => weight(a) - weight(b)).flatMap((s) => Object.entries(APPS).filter(([id, app]) => app.onet?.test(s['Workplace Example']) && !EVERYONE.includes(id)).map(([id]) => id)))].slice(0, APPS_OF_ROLE)
    roles[slug] = {
      occupation: occupation.Title,
      description: occupation.Description,
      taskCount: all.length,
      shown,
      tasks: Object.fromEntries(shown.map((id) => [id, byId.get(id).Task])),
      apps,
    }
    titles[slug] = [...new Set((titlesOf.get(code) ?? []).map((t) => t['Reported Job Title']))].filter((t) => t.toLowerCase() !== role.name.toLowerCase()).slice(0, TITLES)
  }
}
for (const slug of Object.keys(WORK)) if (!slugs.has(slug)) problems.push(`work/: "${slug}" is not a role in list.ts`)
for (const slug of Object.keys(ROLE_SOURCES)) if (!slugs.has(slug)) problems.push(`sources.ts: "${slug}" is not a role in list.ts`)
for (const key of Object.keys(SOURCES)) if (!usedSources.has(key)) problems.push(`sources.ts: source "${key}" is not named by any role`)
for (const id of Object.keys(APPS)) if (!fs.existsSync(path.resolve(import.meta.dirname, `../public/apps/${id}.svg`))) problems.push(`apps.ts: no logo public/apps/${id}.svg`)
if (problems.length) {
  console.error(`roles-onet: ${problems.length} problems\n${problems.join('\n')}`)
  process.exit(1)
}

fs.writeFileSync(path.join(OUT, 'onet.json'), `${JSON.stringify({ version: VERSION, roles })}\n`)
fs.writeFileSync(path.join(OUT, 'titles.json'), `${JSON.stringify(titles)}\n`)
console.log(`roles-onet: ${slugs.size} roles in ${CATEGORIES.length} areas written from O*NET ${VERSION}`)
