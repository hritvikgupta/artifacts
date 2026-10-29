/**
 * A form's look (the server's FormLook): the picture or video beside its questions, the colour, font and
 * brand its card takes, and the Customize panel people who can edit it change them in. Agents set the
 * same look with create_form and update_form.
 */
import { type CSSProperties, type ReactNode, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Palette, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { brandStyle, inkOn, useBrandFonts } from '@/components/brand/brand'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { api, type FormInfo, type FormLook, type Item } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What a link shows, as the server decides it (forms/form.ts mediaKind). */
export function mediaKind(url: string): 'youtube' | 'video' | 'image' {
  if (/^https:\/\/www\.youtube\.com\/embed\//.test(url)) return 'youtube'
  if (/^https:\/\/[^?#]+\.(mp4|webm)([?#]|$)/i.test(url)) return 'video'
  return 'image'
}

/** The colour, font and brand the form's card takes; its fonts are loaded as the page needs them. */
export function useLookStyle(info: FormInfo | undefined): CSSProperties {
  useBrandFonts(info?.brand?.font_href)
  useBrandFonts(info?.font_href)
  const look = info?.look ?? {}
  return {
    ...(info?.brand ? brandStyle(info.brand, false) : {}),
    ...(look.color ? ({ '--primary': look.color, '--primary-foreground': inkOn(look.color), '--ring': look.color } as CSSProperties) : {}),
    ...(look.font ? { fontFamily: `'${look.font}', ui-sans-serif, system-ui, sans-serif` } : {}),
    // The form's own text takes its font from this variable (the SurveyJS shadcn adapter reads it).
    ...((look.font || info?.brand) && ({ '--default-font-family': look.font ? `'${look.font}', ui-sans-serif, system-ui, sans-serif` : 'var(--brand-body)' } as CSSProperties)),
  }
}

/** The picture or video beside the questions: beside them on wide screens, above them on narrow ones. */
export function SideMedia({ url }: { url: string }) {
  const kind = mediaKind(url)
  const frame = 'overflow-hidden rounded-xl border bg-background'
  if (kind === 'youtube') {
    return (
      <div className={cn(frame, 'aspect-video')}>
        <iframe src={url} title="Video" className="size-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
      </div>
    )
  }
  if (kind === 'video') return <video src={url} controls playsInline preload="metadata" className={cn(frame, 'block w-full')} />
  return <img src={url} alt="" className={cn(frame, 'block max-h-80 w-full object-cover lg:max-h-[calc(100svh-10rem)]')} />
}

const COLORS = ['#3764e0', '#7c3aed', '#0f766e', '#b4441c', '#be123c', '#18181b']
const FONTS = ['Inter', 'DM Sans', 'Source Sans 3', 'Space Grotesk', 'Lora', 'Merriweather', 'Playfair Display', 'Fraunces']
const DEFAULT = 'default'

type Patch = Partial<Record<keyof FormLook, string | boolean | null>>

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className="text-[13px]">{label}</span>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  )
}

/** A picture in the look: its thumbnail, a button to upload one, and one to take it off. */
function PictureRow({ label, url, busy, onFile, onRemove }: { label: string; url?: string; busy: boolean; onFile: (f: File) => void; onRemove: () => void }) {
  return (
    <Row label={label}>
      {url && (mediaKind(url) === 'image' ? <img src={url} alt="" className="size-7 rounded border object-cover" /> : <span className="text-[12px] text-muted-foreground">Video</span>)}
      <label className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'h-7 cursor-pointer', busy && 'pointer-events-none opacity-50')}>
        <Upload /> {url ? 'Change' : 'Upload'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) onFile(f)
          }}
        />
      </label>
      {url && (
        <Button size="icon-sm" variant="ghost" className="size-7" aria-label={`Remove the ${label.toLowerCase()}`} disabled={busy} onClick={onRemove}>
          <Trash2 />
        </Button>
      )}
    </Row>
  )
}

/** Customize: the form's pictures, colour, font and brand, for people who can edit it. */
export function FormCustomize({ item, info }: { item: Item; info: FormInfo }) {
  const queryClient = useQueryClient()
  const look = info.look ?? {}
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState('')

  async function save(patch: Patch) {
    setBusy(true)
    try {
      await api.patch(`/items/${item.id}/form/look`, patch)
      await queryClient.invalidateQueries({ queryKey: ['form', item.id] })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function upload(key: 'cover' | 'logo' | 'side' | 'background', file: File) {
    const form = new FormData()
    form.append('file', file)
    setBusy(true)
    try {
      const { url } = await api.post<{ url: string }>(`/spaces/${item.space_id}/uploads`, form)
      await save({ [key]: url })
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }
  const picture = (key: 'cover' | 'logo' | 'side' | 'background', label: string) => (
    <PictureRow label={label} url={look[key]} busy={busy} onFile={(f) => upload(key, f)} onRemove={() => save({ [key]: null })} />
  )

  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="outline" className="h-8" />}>
        <Palette /> Customize
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] gap-0 p-0">
        <div className="space-y-1.5 px-4 py-3">
          <div className="mb-1 font-mono text-[10.5px] tracking-widest text-muted-foreground uppercase">Pictures</div>
          {picture('cover', 'Cover')}
          {picture('logo', 'Logo')}
          {picture('side', 'Beside the questions')}
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (link.trim()) save({ side: link.trim() }).then(() => setLink(''))
            }}
          >
            <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="or a YouTube, .mp4 or picture link" className="h-7 text-[12.5px]" />
            <Button size="sm" variant="outline" className="h-7" type="submit" disabled={busy || !link.trim()}>
              Use
            </Button>
          </form>
          {picture('background', 'Background')}
        </div>
        <div className="space-y-1.5 border-t px-4 py-3">
          <div className="mb-1 font-mono text-[10.5px] tracking-widest text-muted-foreground uppercase">Style</div>
          <Row label="Colour">
            <div role="radiogroup" aria-label="Colour" className="flex gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={look.color === c}
                  aria-label={c}
                  disabled={busy}
                  onClick={() => save({ color: look.color === c ? null : c })}
                  style={{ background: c }}
                  className={cn('size-5 rounded-full ring-offset-2 ring-offset-background', look.color === c ? 'ring-2 ring-foreground' : 'ring-1 ring-black/10')}
                />
              ))}
            </div>
          </Row>
          <Row label="Font">
            <Select value={look.font ?? DEFAULT} onValueChange={(v) => save({ font: v === DEFAULT ? null : String(v) })} disabled={busy}>
              <SelectTrigger size="sm" aria-label="Font" className="w-40 justify-between">
                <SelectValue>{(v: string) => <span style={v === DEFAULT ? undefined : { fontFamily: `'${v}'` }}>{v === DEFAULT ? 'Default' : v}</span>}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value={DEFAULT}>Default</SelectItem>
                {FONTS.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label="The space's brand">
            <Switch checked={!!look.brand} onCheckedChange={(v) => save({ brand: v })} disabled={busy} aria-label="Use the space's brand" />
          </Row>
          {look.brand && !info.brand && <p className="text-[12px] text-muted-foreground">This space has no brand yet: pick one under Publish.</p>}
        </div>
      </PopoverContent>
    </Popover>
  )
}
