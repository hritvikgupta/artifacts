/**
 * The artifact a role's page opens on, drawn the way Artifacts shows that kind: a sheet with its column
 * letters, row numbers and tabs; a document's first page; a report with its headline numbers, chart and
 * words; a deck with its slides down the side and its speaker notes; a dashboard of tiles. Reports,
 * slides and dashboards draw their numbers and charts with the dashboard's own tiles (RoleCharts.tsx),
 * so they look as they do in a space.
 */
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import { AlignLeft, Bold, ChevronDown, Italic, List, ListOrdered, Underline } from 'lucide-react'
import { ItemIcon } from '@/components/space/ItemIcon'
import type { Look } from '@/components/space/NumberTile'
import type { Block, Chart, DashboardSample, DocSample, Figure, ReportSample, Sample, SheetSample, SlidesSample, Table } from '@/lib/roles/work'
import { cn } from '@/lib/utils'

/** The frame every kind sits in: its icon and name over it, and a bar under it. */
function Frame({ sample, bar, barClassName, children }: { sample: Sample; bar: ReactNode; barClassName?: string; children: ReactNode }) {
  return (
    <figure className="overflow-hidden rounded-2xl border bg-white text-left font-sans shadow-[0_1px_2px_rgb(0_0_0/0.04),0_28px_56px_-28px_rgb(0_0_0/0.25)]">
      <figcaption className="flex h-12 items-center gap-2.5 border-b px-4 text-[15px] sm:px-5">
        <ItemIcon type={sample.type} className="size-4" />
        <span className="truncate">{sample.file}</span>
        <span className="ml-auto font-mono text-[11px] tracking-widest text-muted-foreground uppercase">Example</span>
      </figcaption>
      {children}
      <div className={cn('flex h-10 items-center gap-1 border-t bg-[#f8f9fb] px-4 text-[12.5px] text-zinc-500', barClassName)}>{bar}</div>
    </figure>
  )
}

/** Words with **bold** in them. */
function Inline({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-zinc-900">{part}</strong> : part))
}

/** A document's or a report's words. */
function Blocks({ blocks, heading }: { blocks: Block[]; heading: string }) {
  return blocks.map((b, i) =>
    'h' in b ? (
      <h4 key={i} className={cn('mt-5 mb-1.5 font-semibold text-zinc-900 first:mt-0', heading)}>
        {b.h}
      </h4>
    ) : 'p' in b ? (
      <p key={i} className="mb-3 text-pretty last:mb-0">
        <Inline text={b.p} />
      </p>
    ) : (
      <ul key={i} className={cn('mb-3 space-y-1 pl-5 last:mb-0 marker:text-zinc-400', b.numbered ? 'list-decimal' : 'list-disc')}>
        {b.list.map((item) => (
          <li key={item} className="pl-0.5">
            <Inline text={item} />
          </li>
        ))}
      </ul>
    ),
  )
}

/** The page fading out where the preview ends, the way a long page goes on below the fold. */
function Fade({ from, className }: { from: string; className?: string }) {
  return <div aria-hidden className={cn('pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t to-transparent', from, className)} />
}

/* ── Numbers and charts, as the dashboard's tiles draw them ───────────────────────────────────── */

/** The numbers and charts load after the page, on their own: they bring the chart library (RoleCharts.tsx). */
const FigureTile = lazy(() => import('./RoleCharts').then((m) => ({ default: m.FigureTile })))
const ChartTile = lazy(() => import('./RoleCharts').then((m) => ({ default: m.ChartTile })))

/** What every tile takes from the look: the app's own, drawn again once Inter has loaded so the labels are measured in it. */
function useLook(): Look {
  const [fontReady, setFontReady] = useState(0)
  useEffect(() => {
    let live = true
    void document.fonts.ready.then(() => live && setFontReady(1))
    return () => {
      live = false
    }
  }, [])
  return { look: {}, fontReady, animate: true }
}

/** A headline number; until its tile has loaded, the figure on its own, where the tile puts it. */
function FigureView({ figure, look, className }: { figure: Figure; look: Look; className?: string }) {
  return (
    <Suspense fallback={<p className={cn('truncate text-[28px] leading-[34px] font-semibold tracking-[-0.02em] tabular-nums', className)}>{figure.value}</p>}>
      <FigureTile figure={figure} look={look} className={className} />
    </Suspense>
  )
}

function ChartView({ chart, look }: { chart: Chart; look: Look }) {
  return (
    <Suspense fallback={null}>
      <ChartTile chart={chart} look={look} />
    </Suspense>
  )
}

/* ── Sheet ─────────────────────────────────────────────────────────────────────────────────────── */

/** A cell that holds a figure (an amount, a share, a multiple, a count) lines up on the right. */
const isFigure = (text: string) => /^[−+(]?[$£€]?[\d.,]+(%|x|k|m|bn| mi)?\)?$|^—$/.test(text)
/** Spreadsheet column letters: A, B, C… */
const column = (i: number) => String.fromCharCode(65 + i)
/** A table's columns that hold figures (every cell but its first column's is one, or a dash): they line up on the right, header and all. */
const figureColumns = (t: Table) => t.head.map((_, i) => i > 0 && t.rows.every((row) => isFigure(row[i])))

/** One row of the sheet: a table's header, a row of a table, or an empty row between and after them. */
type SheetRow = { kind: 'head' | 'row'; cells: string[]; right: boolean[]; total: boolean; marked: boolean } | { kind: 'empty' }

/** The sheet's rows from top to bottom: the main table, an empty row, the second table, and two empty rows under it. */
function sheetRows(sample: SheetSample): SheetRow[] {
  const table = (t: Table, mark = -1): SheetRow[] => {
    const right = figureColumns(t)
    return [
      { kind: 'head', cells: t.head, right, total: false, marked: false },
      ...t.rows.map((cells, r) => ({ kind: 'row' as const, cells, right, total: !!t.total && r === t.rows.length - 1, marked: r === mark })),
    ]
  }
  return [...table(sample, sample.mark), { kind: 'empty' }, ...table(sample.more), { kind: 'empty' }, { kind: 'empty' }]
}

/** A sheet as Artifacts shows one: column letters and row numbers, each table's header in the dark band its tables use, a selected row, and the tabs. */
function SheetPreview({ sample }: { sample: SheetSample }) {
  const width = sample.head.length
  return (
    <Frame
      sample={sample}
      barClassName="items-end px-3 text-[13px]"
      bar={sample.tabs.map((tab, i) => (
        <span key={tab} className={cn('px-3 pb-2', i === 0 ? 'rounded-b-md border-x border-b bg-white pt-1.5 font-medium text-foreground' : 'text-zinc-500')}>
          {tab}
        </span>
      ))}
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px] text-zinc-800 sm:min-w-[34rem] sm:text-[13px]">
          <thead>
            <tr className="bg-[#f8f9fb] text-[11px] text-zinc-500">
              <th className="w-9 border-r border-b border-zinc-200 font-normal" />
              {sample.head.map((_, i) => (
                <th key={i} className="h-6 border-r border-b border-zinc-200 text-center font-normal last:border-r-0">
                  {column(i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheetRows(sample).map((row, r) => {
              const marked = row.kind === 'row' && row.marked
              return (
                <tr key={r} className={cn(marked && 'bg-[#eef2fd]')}>
                  <td className={cn('border-r border-b border-zinc-200 bg-[#f8f9fb] text-center text-[11px] text-zinc-500', marked && 'bg-[#dfe6fb] text-[#1d3fae]')}>{r + 1}</td>
                  {Array.from({ length: width }, (_, i) => {
                    if (row.kind === 'empty' || i >= row.cells.length) return <td key={i} className="h-8 border-r border-b border-zinc-100 last:border-r-0" />
                    const cell = row.cells[i]
                    if (row.kind === 'head')
                      return (
                        <td key={i} className={cn('h-8 border-b border-[#1e2a3b] bg-[#1e2a3b] px-2 py-1.5 leading-tight font-semibold text-white sm:px-2.5 sm:whitespace-nowrap', row.right[i] && 'text-right')}>
                          {cell}
                        </td>
                      )
                    return (
                      <td
                        key={i}
                        className={cn(
                          'h-8 border-b border-zinc-200 px-2 py-1.5 leading-snug sm:px-2.5 sm:whitespace-nowrap',
                          row.right[i] && 'text-right tabular-nums',
                          row.total && 'border-t border-t-zinc-800 font-semibold',
                          marked && i === 0 && 'shadow-[inset_2px_0_0_#3764e0]',
                        )}
                      >
                        {cell}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Frame>
  )
}

/* ── Document ──────────────────────────────────────────────────────────────────────────────────── */

/** A document as Artifacts shows one: its formatting bar, and its first page on the desk under it. */
function DocPreview({ sample }: { sample: DocSample }) {
  const tool = 'grid size-7 place-items-center rounded-md'
  return (
    <Frame sample={sample} bar={<>Page 1 of {sample.pages}<span className="ml-auto">All changes saved</span></>}>
      <div className="flex h-10 items-center gap-0.5 border-b px-3 text-[13px] text-zinc-600" aria-hidden>
        <span className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5">
          Normal text <ChevronDown className="size-3.5 text-zinc-400" />
        </span>
        <span className="mx-2 h-5 w-px bg-zinc-200" />
        <span className={tool}><Bold className="size-4" /></span>
        <span className={tool}><Italic className="size-4" /></span>
        <span className={tool}><Underline className="size-4" /></span>
        <span className="mx-2 hidden h-5 w-px bg-zinc-200 sm:block" />
        <span className={cn(tool, 'max-sm:hidden')}><List className="size-4" /></span>
        <span className={cn(tool, 'max-sm:hidden')}><ListOrdered className="size-4" /></span>
        <span className={cn(tool, 'max-sm:hidden')}><AlignLeft className="size-4" /></span>
      </div>
      <div className="relative h-[27rem] overflow-hidden bg-[#eef0f3] px-3 pt-5 sm:h-[28.5rem] sm:px-10 sm:pt-7">
        <article className="mx-auto max-w-[36rem] bg-white px-6 pt-8 pb-12 text-[13px] leading-[1.65] text-zinc-700 shadow-[0_1px_3px_rgb(0_0_0/0.1),0_0_0_1px_rgb(0_0_0/0.03)] sm:px-12 sm:pt-11">
          {sample.kicker && <p className="text-[10.5px] font-semibold tracking-[0.14em] text-zinc-500 uppercase">{sample.kicker}</p>}
          <h3 className={cn('text-[21px] leading-tight font-semibold tracking-[-0.01em] text-balance text-zinc-900 sm:text-[23px]', sample.kicker && 'mt-2')}>{sample.title}</h3>
          {sample.meta && (
            <dl className="mt-4 grid grid-cols-[4.25rem_minmax(0,1fr)] gap-y-1 border-y border-zinc-200 py-2.5 text-[12.5px]">
              {sample.meta.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-zinc-500">{k}</dt>
                  <dd className="text-zinc-800">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-5">
            <Blocks blocks={sample.body} heading="text-[14px]" />
          </div>
        </article>
        <Fade from="from-[#eef0f3]" />
      </div>
    </Frame>
  )
}

/* ── Report ────────────────────────────────────────────────────────────────────────────────────── */

/** A report as Artifacts shows one: byline, title and the line on what it finds, its headline numbers, a chart and its words. */
function ReportPreview({ sample }: { sample: ReportSample }) {
  const look = useLook()
  return (
    <Frame sample={sample} bar={<>Report<span className="ml-auto">Reads its numbers from the space’s sheets</span></>}>
      <div className="relative h-[40rem] overflow-hidden sm:h-[35rem]">
        <article className="px-5 pt-7 sm:px-9 sm:pt-8">
          <p className="text-[12px] font-medium text-muted-foreground">{sample.byline}</p>
          <h3 className="mt-2 text-[23px] leading-[1.15] font-semibold tracking-[-0.022em] text-balance text-zinc-900 sm:text-[27px]">{sample.title}</h3>
          <p className="mt-2.5 max-w-[40rem] text-[14.5px] leading-relaxed text-pretty text-muted-foreground">{sample.dek}</p>
          {/* On a phone the three are rows, label and figure side by side, without the comparison. */}
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            {sample.figures.map((f) => (
              <div key={f.label} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-black/10 bg-black/[0.025] px-3.5 py-2 sm:block sm:py-3">
                <p className="min-w-0 truncate text-[12px] leading-snug font-medium text-muted-foreground">{f.label}</p>
                <div className="shrink-0 max-sm:[&_p+p]:hidden sm:mt-1.5">
                  <FigureView figure={f} look={look} className="text-[18px] leading-6 sm:text-[22px] sm:leading-7" />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <div className="min-w-0">
              <h4 className="text-[14px] leading-snug font-semibold text-zinc-900">{sample.chart.title}</h4>
              {sample.chart.note && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{sample.chart.note}</p>}
              <div className="mt-3 h-40">
                <ChartView chart={sample.chart} look={look} />
              </div>
            </div>
            <div className="min-w-0 text-[13.5px] leading-relaxed text-zinc-700">
              <Blocks blocks={sample.body} heading="text-[14px]" />
            </div>
          </div>
        </article>
        <Fade from="from-white" className="h-8" />
      </div>
    </Frame>
  )
}

/* ── Slides ────────────────────────────────────────────────────────────────────────────────────── */

/** A deck as Artifacts shows one: the slides down the side, the one open, and its speaker notes. */
function SlidesPreview({ sample }: { sample: SlidesSample }) {
  const look = useLook()
  const title = sample.slides[sample.at]
  return (
    <Frame sample={sample} bar={<>Slide {sample.at + 1} of {sample.slides.length}<span className="ml-auto">16:9</span></>}>
      <div className="flex bg-[#eef0f3] pb-5 sm:h-[29.5rem] sm:pb-0">
        <ol className="hidden w-[8.5rem] shrink-0 space-y-3 overflow-hidden border-r bg-[#f8f9fb] px-3 py-4 sm:block" aria-label="Slides">
          {sample.slides.map((t, i) => (
            <li key={t} className="flex gap-2">
              <span className={cn('w-3 pt-0.5 text-right text-[10.5px] tabular-nums', i === sample.at ? 'font-semibold text-[#1d3fae]' : 'text-zinc-400')}>{i + 1}</span>
              <div className={cn('aspect-video min-w-0 flex-1 overflow-hidden rounded-[3px] bg-white px-1.5 py-1 shadow-[0_0_0_1px_rgb(0_0_0/0.08)]', i === sample.at && 'shadow-[0_0_0_2px_#3764e0]', i === 0 && 'bg-[#1e2a3b]')}>
                <p className={cn('line-clamp-2 text-[6px] leading-[1.25] font-semibold', i === 0 ? 'mt-2 text-white' : 'text-zinc-800')}>{t}</p>
                {i > 0 && (
                  <div className="mt-1 space-y-[3px]">
                    <i className="block h-[2px] w-4/5 bg-zinc-200" />
                    <i className="block h-[2px] w-3/5 bg-zinc-200" />
                    <i className="block h-[2px] w-2/3 bg-zinc-200" />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
        <div className="flex min-w-0 flex-1 flex-col px-4 pt-5 sm:px-7 sm:pt-6">
          <div className="@container relative aspect-video w-full shrink-0 bg-white shadow-[0_1px_3px_rgb(0_0_0/0.12),0_0_0_1px_rgb(0_0_0/0.03)]">
            <div className="absolute inset-0 flex flex-col px-[5.5cqw] pt-[4.5cqw] pb-[3.5cqw]">
              <p className="text-[1.9cqw] font-semibold tracking-[0.14em] text-[#3764e0] uppercase">{sample.file}</p>
              <h3 className="mt-[1.2cqw] text-[4.6cqw] leading-[1.1] font-semibold tracking-[-0.02em] text-balance text-zinc-900">{title}</h3>
              {/* On a phone the slide is too small for two columns: its points take the width, larger. */}
              <div className="mt-[3.5cqw] grid min-h-0 flex-1 gap-[4cqw] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <ul className="space-y-[1.6cqw] text-[2.9cqw] leading-[1.35] text-zinc-700 sm:text-[2.35cqw]">
                  {sample.points.map((p) => (
                    <li key={p} className="flex gap-[1.4cqw]">
                      <span className="mt-[0.9cqw] size-[1cqw] shrink-0 bg-[#3764e0]" />
                      <span>
                        <Inline text={p} />
                      </span>
                    </li>
                  ))}
                </ul>
                {sample.stats ? (
                  <div className="flex flex-col justify-center gap-[2.4cqw] border-l border-zinc-200 pl-[3.5cqw] max-sm:hidden">
                    {sample.stats.map(([value, label]) => (
                      <div key={label}>
                        <p className="text-[5.4cqw] leading-none font-semibold tracking-[-0.02em] text-zinc-900 tabular-nums">{value}</p>
                        <p className="mt-[0.8cqw] text-[1.9cqw] leading-snug text-zinc-500">{label}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  sample.chart && (
                    <div className="flex min-h-0 flex-col max-sm:hidden">
                      <p className="text-[1.9cqw] font-medium text-zinc-500">{sample.chart.title}</p>
                      <div className="mt-[1cqw] min-h-0 flex-1">
                        <ChartView chart={sample.chart} look={look} />
                      </div>
                    </div>
                  )
                )}
              </div>
              <p className="mt-[2cqw] flex text-[1.6cqw] text-zinc-400">
                <span>Confidential</span>
                <span className="ml-auto tabular-nums">{sample.at + 1}</span>
              </p>
            </div>
          </div>
          <div className="mt-4 min-h-0 border-t border-zinc-300/70 pt-3">
            <p className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">Speaker notes</p>
            <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-zinc-700">{sample.notes}</p>
          </div>
        </div>
      </div>
    </Frame>
  )
}

/* ── Dashboard ─────────────────────────────────────────────────────────────────────────────────── */

/** A dashboard as Artifacts shows one: the line over it and the sheet it reads, then its tiles, square, on the grey of the grid. */
function DashboardPreview({ sample }: { sample: DashboardSample }) {
  const look = useLook()
  const { table } = sample
  const right = figureColumns(table)
  const tile = 'flex min-w-0 flex-col overflow-hidden border bg-white'
  const tileTitle = 'truncate px-3 pt-2.5 text-[13px] leading-[18px] font-medium text-zinc-900'
  return (
    <Frame sample={sample} bar={<>Live from {sample.source}<span className="ml-auto">Updated when the sheet changes</span></>}>
      <div className="flex h-10 items-center gap-3 border-b px-4 text-[12.5px] text-muted-foreground">
        <p className="min-w-0 flex-1 truncate">{sample.subtitle}</p>
        <p className="hidden shrink-0 items-center gap-1.5 sm:flex">
          Data from
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <ItemIcon type="sheet" className="size-3.5" /> {sample.source}
          </span>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 bg-[#f4f4f5] p-2 sm:grid-cols-12">
        {sample.figures.map((f) => (
          <div key={f.label} className={cn(tile, 'h-[8.5rem] sm:col-span-3')}>
            <h4 className={tileTitle}>{f.label}</h4>
            <div className="min-h-0 flex-1 px-3 pt-1 pb-2">
              <FigureView figure={f} look={look} className="text-[21px] leading-7 sm:text-[24px] sm:leading-[30px]" />
            </div>
          </div>
        ))}
        <div className={cn(tile, 'col-span-2 h-[15rem] sm:col-span-6')}>
          <h4 className={tileTitle}>{sample.chart.title}</h4>
          {sample.chart.note && <p className="truncate px-3 text-[11.5px] leading-4 text-muted-foreground">{sample.chart.note}</p>}
          <div className="min-h-0 flex-1 px-3 pt-2 pb-2.5">
            <ChartView chart={sample.chart} look={look} />
          </div>
        </div>
        <div className={cn(tile, 'col-span-2 h-[15rem] max-sm:hidden sm:col-span-6')}>
          <h4 className={tileTitle}>{table.title}</h4>
          <div className="mt-2 min-h-0 flex-1 overflow-hidden">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="h-[30px] border-y">
                  {table.head.map((h, i) => (
                    <th key={h} className={cn('px-3 text-left align-middle text-[11px] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase', right[i] && 'text-right')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, r) => (
                  <tr key={r} className="h-[29px] border-b last:border-b-0">
                    {row.map((cell, i) => (
                      <td key={i} className={cn('px-3 align-middle whitespace-nowrap', right[i] && 'text-right tabular-nums', i === 0 && 'max-w-[9rem] truncate')}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Frame>
  )
}

export function RoleSample({ sample }: { sample: Sample }) {
  if (sample.type === 'doc') return <DocPreview sample={sample} />
  if (sample.type === 'report') return <ReportPreview sample={sample} />
  if (sample.type === 'slides') return <SlidesPreview sample={sample} />
  if (sample.type === 'dashboard') return <DashboardPreview sample={sample} />
  return <SheetPreview sample={sample} />
}
