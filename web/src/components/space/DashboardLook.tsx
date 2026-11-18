/**
 * A dashboard's look (the server's DashboardLook): the color scheme of its series, the scale its heatmaps
 * use, its font, the trend lines on headline numbers and the search bar on tables — and the Customize
 * panel people who can edit it change them in. Agents set the same look with create_dashboard and
 * update_dashboard.
 */
import { type ReactNode, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Palette } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { api, type DashboardLook, type Item, type PaletteName, type ScaleName } from '@/lib/api'
import { cn } from '@/lib/utils'

/**
 * The categorical schemes, in their published order (the skill's examples: Tableau10, Category10,
 * ColorBrewer Set2; Okabe–Ito for color-vision deficiency). `null` is the app's own validated --chart-1…8.
 */
export const PALETTES: Record<PaletteName, { label: string; colors: string[] | null }> = {
  artifacts: { label: 'Artifacts', colors: null },
  tableau10: { label: 'Tableau 10', colors: ['#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7'] },
  category10: { label: 'Category 10', colors: ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f'] },
  set2: { label: 'ColorBrewer Set 2', colors: ['#66c2a5', '#fc8d62', '#8da0cb', '#e78ac3', '#a6d854', '#ffd92f', '#e5c494', '#b3b3b3'] },
  'okabe-ito': { label: 'Okabe–Ito (colorblind safe)', colors: ['#0072b2', '#e69f00', '#009e73', '#d55e00', '#cc79a7', '#56b4e9', '#f0e442', '#000000'] },
}

/** Sequential scales, low to high (ColorBrewer Blues and Greens; viridis and cividis, perceptually uniform). `null`: the scheme's first color, light to dark. */
export const SCALES: Record<ScaleName, { label: string; colors: string[] | null }> = {
  scheme: { label: 'Scheme', colors: null },
  blues: { label: 'Blues', colors: ['#f7fbff', '#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#4292c6', '#2171b5', '#08519c', '#08306b'] },
  greens: { label: 'Greens', colors: ['#f7fcf5', '#e5f5e0', '#c7e9c0', '#a1d99b', '#74c476', '#41ab5d', '#238b45', '#006d2c', '#00441b'] },
  viridis: { label: 'Viridis', colors: ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'] },
  cividis: { label: 'Cividis', colors: ['#00224e', '#123570', '#3b496c', '#575d6d', '#707173', '#8a8678', '#a59c74', '#c3b369', '#e1cc55', '#fee838'] },
}

/** Sans families that read well in figures and tables; the default is the app's own Inter. */
const FONTS = ['IBM Plex Sans', 'Roboto', 'Source Sans 3', 'DM Sans', 'Manrope', 'Work Sans', 'Public Sans']
const DEFAULT = 'default'
const appColors = () => Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`)

type Patch = { palette?: PaletteName | null; scale?: ScaleName | null; font?: string | null; trends?: boolean; search?: boolean }

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className="text-[13px]">{label}</span>
      {children}
    </div>
  )
}

function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="flex shrink-0">
      {colors.map((c, i) => (
        <span key={i} className="size-3.5" style={{ background: c }} />
      ))}
    </span>
  )
}

export function DashboardCustomize({ item, look }: { item: Item; look: DashboardLook }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const palette = look.palette ?? 'artifacts'
  const scale = look.scale ?? 'scheme'

  async function save(patch: Patch) {
    setBusy(true)
    try {
      await api.patch(`/items/${item.id}/dashboard/look`, patch)
      await queryClient.invalidateQueries({ queryKey: ['dashboard', item.id] })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const section = 'mb-1 font-mono text-[10.5px] tracking-widest text-muted-foreground uppercase'
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="outline" className="rounded-none" title="Customize" />}>
        <Palette /> <span className="@max-[760px]/artifact:sr-only">Customize</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] gap-0 rounded-none p-0">
        <div className="space-y-1 px-4 py-3">
          <div className={section}>Color scheme</div>
          <div role="radiogroup" aria-label="Color scheme" className="space-y-0.5">
            {(Object.keys(PALETTES) as PaletteName[]).map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={palette === name}
                disabled={busy}
                onClick={() => palette !== name && save({ palette: name === 'artifacts' ? null : name })}
                className={cn('flex w-full items-center gap-3 border px-2 py-1.5 text-left text-[12.5px] hover:bg-muted/60', palette === name ? 'border-foreground' : 'border-transparent')}
              >
                <Swatches colors={PALETTES[name].colors ?? appColors()} />
                <span className="truncate">{PALETTES[name].label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1 border-t px-4 py-3">
          <div className={section}>Heatmap scale</div>
          <div role="radiogroup" aria-label="Heatmap scale" className="grid grid-cols-5 gap-1.5">
            {(Object.keys(SCALES) as ScaleName[]).map((name) => {
              const colors = SCALES[name].colors ?? [`color-mix(in oklab, ${(PALETTES[palette].colors ?? appColors())[0]} 8%, white)`, (PALETTES[palette].colors ?? appColors())[0]]
              return (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={scale === name}
                  disabled={busy}
                  title={SCALES[name].label}
                  onClick={() => scale !== name && save({ scale: name === 'scheme' ? null : name })}
                  className={cn('flex flex-col gap-1 border p-1 text-[11px] hover:bg-muted/60', scale === name ? 'border-foreground' : 'border-transparent')}
                >
                  <span className="h-3 w-full" style={{ background: `linear-gradient(to right, ${colors.join(', ')})` }} />
                  <span className="truncate text-muted-foreground">{SCALES[name].label}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="space-y-1 border-t px-4 py-3">
          <div className={section}>Text</div>
          <Row label="Font">
            <Select value={look.font ?? DEFAULT} onValueChange={(v) => save({ font: v === DEFAULT ? null : String(v) })} disabled={busy}>
              <SelectTrigger size="sm" aria-label="Font" className="w-40 justify-between rounded-none">
                <SelectValue>{(v: string) => <span style={v === DEFAULT ? undefined : { fontFamily: `'${v}'` }}>{v === DEFAULT ? 'Inter (default)' : v}</span>}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value={DEFAULT}>Inter (default)</SelectItem>
                {FONTS.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
                {look.font && !FONTS.includes(look.font) && <SelectItem value={look.font}>{look.font}</SelectItem>}
              </SelectContent>
            </Select>
          </Row>
        </div>
        <div className="space-y-1 border-t px-4 py-3">
          <div className={section}>Tiles</div>
          <Row label="Trend lines on headline numbers">
            <Switch checked={look.trends !== false} onCheckedChange={(v) => save({ trends: v })} disabled={busy} aria-label="Trend lines on headline numbers" />
          </Row>
          <Row label="Search bar on tables">
            <Switch checked={!!look.search} onCheckedChange={(v) => save({ search: v })} disabled={busy} aria-label="Search bar on tables" />
          </Row>
        </div>
      </PopoverContent>
    </Popover>
  )
}
