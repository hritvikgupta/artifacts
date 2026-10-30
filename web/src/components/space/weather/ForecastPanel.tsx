import { ArrowUp, Droplets, Gauge, MessageSquare, Plus, Sun, Trash2, Wind, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { colorAt, compass, type Day, type Forecast, iconUrl, pressureText, rainText, SCALES, symbolName, temp, tempText, type Units, windText } from './weather'

/** A time where the place is: "14:00", "Sat 1". */
const at = (iso: string, tz: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { timeZone: tz, ...opts }).format(new Date(iso))

/** A day of the place's own calendar: its date read as a date, whatever the viewer's time zone. */
function dayName(d: Day, i: number) {
  if (i === 0) return 'Today'
  if (i === 1) return 'Tomorrow'
  return at(`${d.date}T12:00:00Z`, 'UTC', { weekday: 'short', day: 'numeric' })
}

function Icon({ symbol, className }: { symbol: string | null; className?: string }) {
  if (!symbol) return <span className={cn('inline-block', className)} />
  return <img src={iconUrl(symbol)} alt={symbolName(symbol)} title={symbolName(symbol)} className={cn('inline-block', className)} draggable={false} />
}

/**
 * A place's forecast, as on a news channel's weather: the weather now, the next 48 hours, and ten days with
 * each day's low and high on one bar across all ten (coloured by temperature). Times are the place's own.
 */
export function ForecastPanel({ title, where, note, forecast, error, units, onClose, onRemove, onAdd, comments, onComments }: {
  title: string
  where?: string
  note?: string
  forecast: Forecast | undefined
  error?: string
  units: Units
  onClose: () => void
  /** An editor's: take the place off the map. */
  onRemove?: () => void
  /** An editor's, for a spot: put it on the map. */
  onAdd?: () => void
  comments?: number
  onComments?: () => void
}) {
  const f = forecast
  const lows = f?.days.map((d) => d.low).filter((v): v is number => v !== null) ?? []
  const highs = f?.days.map((d) => d.high).filter((v): v is number => v !== null) ?? []
  const min = Math.min(...lows), max = Math.max(...highs)
  const bar = (d: Day) => {
    if (d.low === null || d.high === null || !(max > min)) return null
    const left = ((d.low - min) / (max - min)) * 100
    const width = Math.max(4, ((d.high - d.low) / (max - min)) * 100)
    const c = (v: number) => {
      const [r, g, b] = colorAt(SCALES.temperature.stops, v)
      return `rgb(${r},${g},${b})`
    }
    return <span className="absolute inset-y-0 rounded-full" style={{ left: `${left}%`, width: `${width}%`, background: `linear-gradient(to right, ${c(d.low)}, ${c(d.high)})` }} />
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-start gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold">{title}</h3>
          {where && <p className="truncate text-xs text-muted-foreground">{where}</p>}
        </div>
        {comments ? (
          <button type="button" onClick={onComments} aria-label="Open the comments on this place" className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-1 text-[11px] font-medium text-amber-900">
            <MessageSquare className="size-3" /> {comments}
          </button>
        ) : null}
        {onAdd && (
          <button type="button" onClick={onAdd} className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted">
            <Plus className="size-3.5" /> Add to map
          </button>
        )}
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label="Remove this place from the map" title="Remove from the map" className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <Trash2 className="size-3.5" />
          </button>
        )}
        <button type="button" onClick={onClose} aria-label="Close the forecast" className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {note && <p className="border-b px-4 py-2.5 text-[13px] leading-relaxed">{note}</p>}
        {error ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">The forecast could not be loaded: {error}</p>
        ) : !f ? (
          <div className="space-y-3 px-4 py-5">
            <div className="h-16 animate-pulse rounded-lg bg-muted" />
            <div className="h-24 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : (
          <>
            <section className="px-4 pt-4 pb-3">
              <div className="flex items-center gap-3">
                <Icon symbol={f.now.symbol} className="size-16" />
                <div>
                  <p className="text-4xl leading-none font-semibold tabular-nums">{tempText(f.now.temp, units)}</p>
                  <p className="mt-1 text-sm">{symbolName(f.now.symbol)}</p>
                  {f.now.feels !== null && <p className="text-xs text-muted-foreground">Feels like {tempText(f.now.feels, units)}</p>}
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
                <div className="flex items-center gap-2">
                  <Wind className="size-4 shrink-0 text-muted-foreground" />
                  <dt className="sr-only">Wind</dt>
                  <dd className="flex items-center gap-1 tabular-nums">
                    {windText(f.now.wind, units)}
                    {f.now.wind_dir !== null && (
                      <span className="inline-flex items-center gap-0.5 text-muted-foreground" title={`From the ${compass(f.now.wind_dir)}`}>
                        <ArrowUp className="size-3" style={{ transform: `rotate(${f.now.wind_dir + 180}deg)` }} />
                        {compass(f.now.wind_dir)}
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <Droplets className="size-4 shrink-0 text-muted-foreground" />
                  <dt className="sr-only">Humidity</dt>
                  <dd className="tabular-nums">{f.now.humidity === null ? '–' : `${Math.round(f.now.humidity)}% humidity`}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <Gauge className="size-4 shrink-0 text-muted-foreground" />
                  <dt className="sr-only">Pressure</dt>
                  <dd className="tabular-nums">{pressureText(f.now.pressure, units)}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <Sun className="size-4 shrink-0 text-muted-foreground" />
                  <dt className="sr-only">UV and cloud</dt>
                  <dd className="tabular-nums">
                    {f.now.clouds === null ? '–' : `${Math.round(f.now.clouds)}% cloud`}
                    {f.now.uv !== null && f.now.uv >= 1 && ` · UV ${Math.round(f.now.uv)}`}
                  </dd>
                </div>
              </dl>
            </section>

            {f.hours.length > 0 && (
              <section className="border-t py-3">
                <h4 className="px-4 text-xs font-medium text-muted-foreground">Next 48 hours</h4>
                <ol className="mt-2 flex gap-1 overflow-x-auto px-3 pb-1 [scrollbar-width:thin]">
                  {f.hours.map((h, i) => (
                    <li key={h.time} className="flex w-12 shrink-0 flex-col items-center gap-0.5 rounded-md py-1 text-center">
                      <span className="text-[11px] text-muted-foreground tabular-nums">{i === 0 ? 'Now' : at(h.time, f.tz, { hour: 'numeric' })}</span>
                      <Icon symbol={h.symbol} className="size-8" />
                      <span className="text-[13px] font-medium tabular-nums">{tempText(h.temp, units)}</span>
                      <span className={cn('text-[10px] tabular-nums', h.rain ? 'text-sky-700 dark:text-sky-300' : 'text-transparent')}>{h.rain ? rainText(h.rain, units) : '0'}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <section className="border-t py-3">
              <h4 className="px-4 text-xs font-medium text-muted-foreground">{f.days.length} days</h4>
              <ol className="mt-1">
                {f.days.map((d, i) => (
                  <li key={d.date} className="grid grid-cols-[4.5rem_2rem_2.25rem_minmax(0,1fr)_2.25rem_3.5rem] items-center gap-1.5 px-4 py-1.5 text-[13px]">
                    <span className="truncate">{dayName(d, i)}</span>
                    <Icon symbol={d.symbol} className="size-7" />
                    <span className="text-right text-muted-foreground tabular-nums">{tempText(d.low, units)}</span>
                    <span className="relative h-1.5 rounded-full bg-muted">{bar(d)}</span>
                    <span className="font-medium tabular-nums">{tempText(d.high, units)}</span>
                    <span className={cn('text-right text-[11px] tabular-nums', d.rain ? 'text-sky-700 dark:text-sky-300' : 'text-muted-foreground')}>{d.rain ? rainText(d.rain, units) : '–'}</span>
                  </li>
                ))}
              </ol>
            </section>

            <p className="border-t px-4 py-3 text-[11px] text-muted-foreground">
              Updated {at(f.updated, f.tz, { hour: 'numeric', minute: '2-digit', weekday: 'short' })} (local time). Data from MET Norway.
              {Number.isFinite(min) && Number.isFinite(max) && ` Ten-day range ${Math.round(temp(min, units)!)}° to ${Math.round(temp(max, units)!)}°.`}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
