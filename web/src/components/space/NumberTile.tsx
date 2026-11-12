/**
 * A headline number on a dashboard or in a report: the figure, its change against what it is compared
 * with (green when the change is the better way, red when not), and its recent path under it. Its own
 * module, so a page can draw one without the dashboard's grid.
 */
import { TileChart } from '@/components/space/DashboardCharts'
import type { DashboardLook, ResolvedTile, TileData } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What every tile takes from the dashboard's look. */
export type Look = { look: DashboardLook; fontReady: number; animate: boolean }

export function NumberTile({ tile, data, look, figureClassName }: { tile: ResolvedTile; data: Extract<TileData, { kind: 'number' }>; look: Look; figureClassName?: string }) {
  const c = data.compare
  const delta = c && data.value !== null && c.value !== null && c.value !== 0 ? (data.value - c.value) / Math.abs(c.value) : null
  const good = delta === null || delta === 0 || !tile.better ? null : delta > 0 === (tile.better === 'higher')
  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className={cn('truncate text-[28px] leading-[34px] font-semibold tracking-[-0.02em] tabular-nums', figureClassName)}>{data.text || '—'}</p>
      {c && (
        <p className="mt-1 flex min-w-0 items-center gap-2 text-[12px] leading-5">
          {delta !== null && (
            <span
              className={cn(
                'shrink-0 px-1.5 font-medium tabular-nums',
                good === true ? 'bg-emerald-50 text-emerald-700' : good === false ? 'bg-rose-50 text-rose-700' : 'bg-muted text-muted-foreground',
              )}
            >
              {delta > 0 ? '▲' : delta < 0 ? '▼' : ''} {`${delta > 0 ? '+' : ''}${(delta * 100).toFixed(Math.abs(delta) < 0.1 ? 1 : 0)}%`}
            </span>
          )}
          <span className="truncate text-muted-foreground" title={`${tile.compare_label ?? 'Compared with'}: ${c.text}`}>
            {tile.compare_label ?? `vs ${c.text}`}
          </span>
        </p>
      )}
      {/* The trend line takes whatever height the tile has under the figure. */}
      {data.trend && look.look.trends !== false && (
        <div className="-mx-1 mt-1.5 min-h-9 flex-1">
          <TileChart tile={tile} data={data} {...look} />
        </div>
      )}
    </div>
  )
}
