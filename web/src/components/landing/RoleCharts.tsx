/**
 * The headline numbers and charts of a role page's report, deck or dashboard, drawn with the dashboard's
 * own tiles (NumberTile, TileChart) so they look as they do in a space. Loaded on their own by
 * RoleSample.tsx: they bring the chart library, which a page that opens on a sheet or a document never needs.
 */
import { TileChart } from '@/components/space/DashboardCharts'
import { type Look, NumberTile } from '@/components/space/NumberTile'
import type { ResolvedTile, TileData } from '@/lib/api'
import type { Chart, Figure } from '@/lib/roles/work'

/** "$4.2m" is 4,200,000, "(3.1)" is −3.1, "12%" is 12. The build reads values the same way (web/scripts/roles-onet.mjs). */
function amount(text: string) {
  const t = text.replace(/[−–]/g, '-').replace(/,/g, '')
  const n = Number(t.match(/-?\d+(\.\d+)?/)?.[0] ?? NaN)
  const scale = /\dk\b/i.test(t) ? 1e3 : /\dm\b/i.test(t) ? 1e6 : /\dbn\b/i.test(t) ? 1e9 : 1
  return (/^\(.*\)$/.test(t.trim()) ? -n : n) * scale
}

/** A value written with a chart's `fmt`. */
const write = (fmt: string, v: number) => fmt.replace('#', v.toLocaleString('en-US', { maximumFractionDigits: 2 }))

/** A chart as a dashboard tile and what the tile shows: percents as fractions, $4.2m as 4,200,000, so the axis reads as the sheet would. */
function chartTile(c: Chart): { tile: ResolvedTile; data: TileData } {
  const fmt = c.fmt ?? '#'
  const pct = fmt.endsWith('%')
  const scale = /#\s?k\b/i.test(fmt) ? 1e3 : /#\s?m\b/i.test(fmt) ? 1e6 : /#\s?bn\b/i.test(fmt) ? 1e9 : 1
  return {
    tile: { id: c.title, kind: c.kind, title: c.title, stacked: c.stacked, horizontal: c.horizontal, x: 0, y: 0, w: 12, h: 6 },
    data: { kind: 'chart', categories: c.x, series: c.series.map((s) => ({ name: s.name, values: s.values.map((v) => (pct ? v / 100 : v * scale)), text: s.values.map((v) => write(fmt, v)) })) },
  }
}

/** A headline number as a dashboard's number tile and what it shows. */
function figureTile(f: Figure): { tile: ResolvedTile; data: Extract<TileData, { kind: 'number' }> } {
  return {
    tile: { id: f.label, kind: 'number', title: f.label, better: f.better, compare_label: f.was ? (f.vs ?? `vs ${f.was}`) : undefined, x: 0, y: 0, w: 3, h: 2 },
    data: { kind: 'number', value: amount(f.value), text: f.value, compare: f.was ? { value: amount(f.was), text: f.was } : undefined, trend: f.trend },
  }
}

export function FigureTile({ figure, look, className }: { figure: Figure; look: Look; className?: string }) {
  const { tile, data } = figureTile(figure)
  return <NumberTile tile={tile} data={data} look={look} figureClassName={className} />
}

export function ChartTile({ chart, look }: { chart: Chart; look: Look }) {
  const { tile, data } = chartTile(chart)
  return <TileChart tile={tile} data={data} {...look} />
}
