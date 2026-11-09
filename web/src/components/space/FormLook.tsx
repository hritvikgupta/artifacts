/**
 * A form's look (the server's FormLook): the picture or video beside its questions, the colour, font and
 * brand its card takes, and the Customize panel people who can edit it change them in. Agents set the
 * same look with create_form and update_form.
 */
import { type CSSProperties, type ReactNode, useContext, useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import { useQueryClient } from '@tanstack/react-query'
import { Palette, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { brandStyle, inkOn, useBrandFonts } from '@/components/brand/brand'
import { BrandFonts } from '@/components/brand/PublicFrame'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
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
  // On a page published in a brand with its own body font, that font, over the form's.
  const font = useContext(BrandFonts).body ?? look.font
  return {
    ...(info?.brand ? brandStyle(info.brand, false) : {}),
    ...(look.color ? ({ '--primary': look.color, '--primary-foreground': inkOn(look.color), '--ring': look.color } as CSSProperties) : {}),
    ...(font ? { fontFamily: `'${font}', ui-sans-serif, system-ui, sans-serif` } : {}),
    // The form's own text takes its font from this variable (the SurveyJS shadcn adapter reads it).
    ...((font || info?.brand) && ({ '--default-font-family': font ? `'${font}', ui-sans-serif, system-ui, sans-serif` : 'var(--brand-body)' } as CSSProperties)),
  }
}

/** The side picture or video, filling its share of the panel. */
function SideMedia({ url, alone }: { url: string; alone: boolean }) {
  const kind = mediaKind(url)
  if (kind === 'youtube') {
    return (
      <div className="aspect-video w-full shrink-0">
        <iframe src={url} title="Video" className="size-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
      </div>
    )
  }
  if (kind === 'video') return <video src={url} controls playsInline preload="metadata" className="block w-full shrink-0" />
  return <img src={url} alt="" className={cn('block min-h-0 w-full object-cover', alone ? 'lg:max-h-full' : 'max-h-80 lg:max-h-[60%]')} />
}

/**
 * The panel beside the questions (above them on narrow screens): the side picture or video and the side
 * words, the picture at the top (words under it), centre, or bottom (words above it) of the panel.
 */
export function SidePanel({ look, className, style }: { look: FormLook; className?: string; style?: CSSProperties }) {
  const position = look.side_position ?? 'top'
  const media = look.side ? <SideMedia url={look.side} alone={!look.side_text} /> : null
  const words = look.side_text ? (
    <div className="shrink-0 px-6 py-5 text-[15px] leading-relaxed text-foreground">
      <Markdown
        components={{
          h1: ({ children }) => <h2 className="mb-2 text-2xl font-semibold tracking-tight">{children}</h2>,
          h2: ({ children }) => <h3 className="mt-4 mb-1.5 text-lg font-semibold first:mt-0">{children}</h3>,
          h3: ({ children }) => <h4 className="mt-3 mb-1 font-semibold first:mt-0">{children}</h4>,
          p: ({ children }) => <p className="mb-2.5 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="mb-2.5 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
          ol: ({ children }) => <ol className="mb-2.5 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">
              {children}
            </a>
          ),
        }}
      >
        {look.side_text}
      </Markdown>
    </div>
  ) : null
  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border bg-background',
        position === 'center' ? 'lg:justify-center' : position === 'bottom' ? 'lg:justify-between' : 'lg:justify-start',
        className,
      )}
      style={style}
    >
      {position === 'bottom' ? (
        <>
          {words}
          {media}
        </>
      ) : (
        <>
          {media}
          {words}
        </>
      )}
    </div>
  )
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
  // The side words as typed, until they are saved; a change from elsewhere (an agent) replaces them.
  const [text, setText] = useState(look.side_text ?? '')
  useEffect(() => setText(look.side_text ?? ''), [look.side_text])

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
          {picture('background', 'Background')}
        </div>
        <div className="space-y-1.5 border-t px-4 py-3">
          <div className="mb-1 font-mono text-[10.5px] tracking-widest text-muted-foreground uppercase">Beside the questions</div>
          {picture('side', 'Picture or video')}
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
          <Row label="Picture at the">
            <ToggleGroup
              aria-label="Where the picture sits"
              value={[look.side_position ?? 'top']}
              onValueChange={(v) => v[0] && save({ side_position: v[0] === 'top' ? null : v[0] })}
              variant="outline"
              size="sm"
              disabled={busy}
            >
              {(['top', 'center', 'bottom'] as const).map((p) => (
                <ToggleGroupItem key={p} value={p} className="px-2.5 text-[12px] capitalize">
                  {p}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
          <form
            className="space-y-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              save({ side_text: text.trim() || null })
            }}
          >
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={'Words beside the questions: a heading, a few lines,\n- a list,\n[a link](https://example.com)'} className="text-[12.5px]" />
            <div className="flex justify-end">
              <Button size="sm" variant="outline" className="h-7" type="submit" disabled={busy || text.trim() === (look.side_text ?? '')}>
                Save the words
              </Button>
            </div>
          </form>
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
