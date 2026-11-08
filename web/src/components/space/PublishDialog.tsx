import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, ExternalLink, Globe, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { BrandSwatch } from '@/components/settings/Brands'
import { TYPE_LABEL } from '@/components/space/ItemIcon'
import { CopyLinkButton, RoundIcon, Row, Section } from '@/components/space/ShareDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { api, type DesignFrame, type Item, type ItemType, type PublishInfo, type SpaceDetail } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'

/** What the Download button gives on each kind's public page (kinds without one have no button). */
const DOWNLOAD: Partial<Record<ItemType, string>> = { doc: 'the document as a PDF', slides: 'the slides as a PDF', pdf: 'the PDF', sheet: 'the spreadsheet as an Excel file' }

/** One board or view on a design's canvas, to tick for publishing. */
function FrameRow({ frame, checked, last, onChange, disabled }: { frame: DesignFrame; checked: boolean; last: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const what = frame.frame > 0 ? `View at ${frame.width} wide` : frame.kind === 'component' ? 'Component' : frame.kind === 'page' ? 'Page' : 'Screen'
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-1.5 hover:bg-muted/50">
      <Checkbox checked={checked} disabled={disabled || (checked && last)} onCheckedChange={(v) => onChange(!!v)} aria-label={`Publish ${frame.title}${frame.frame > 0 ? ` at ${frame.width} wide` : ''}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{frame.title}{frame.frame > 0 && <span className="font-normal text-muted-foreground"> · {frame.width} wide</span>}</span>
        <span className="block text-xs text-muted-foreground">{what} · {frame.width} × {frame.height}</span>
      </span>
    </label>
  )
}

/** The item's publishing, kept fresh while it is open: whether it changed since it was published. */
export function usePublishInfo(item: Item | null, enabled: boolean) {
  return useQuery({
    queryKey: ['publish', item?.id],
    queryFn: () => api.get<PublishInfo>(`/items/${item!.id}/publish`),
    enabled: !!item && enabled,
    refetchInterval: item?.published ? 8000 : false,
  })
}

/**
 * Publish: the item on the web at its own address, for anyone, without signing in — the version
 * published here, in the space's brand, with no editor and no comments. Later edits stay in Folio
 * until Publish changes. Sharing (who works on it) is apart.
 */
export function PublishDialog({ detail, item, open, onOpenChange }: { detail: SpaceDetail; item: Item; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient()
  const noun = TYPE_LABEL[item.type].toLowerCase()
  const info = usePublishInfo(item, true)
  const [busy, setBusy] = useState(false)
  const run = (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    return fn()
      .then(() => {
        if (done) toast.success(done)
        return Promise.all([queryClient.invalidateQueries({ queryKey: ['publish', item.id] }), queryClient.invalidateQueries({ queryKey: ['space', detail.space.id] })])
      })
      .catch((err) => toast.error((err as Error).message))
      .finally(() => setBusy(false))
  }
  const p = info.data
  // With branding or without: chosen here before publishing, saved at once once it is published.
  const [plainPick, setPlainPick] = useState<boolean | null>(null)
  const plain = plainPick ?? !!p?.plain
  const choosePlain = (v: boolean) => {
    setPlainPick(v)
    if (p?.published) run(() => api.put(`/items/${item.id}/publish`, { plain: v }))
  }
  const url = p?.path ? `${location.origin}${p.path}` : null
  const brand = p?.brands.find((b) => b.id === p.brand_id) ?? null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[30rem]">
        <div className="shrink-0 border-b px-5 pt-4 pr-12 pb-3">
          <DialogTitle className="text-[15px] font-semibold">Publish</DialogTitle>
          <DialogDescription className="mt-1 truncate text-[13px]">{item.title}</DialogDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {!p ? (
            <div className="h-24" />
          ) : (
            <>
              {p.frames && (
                <Section title="What to publish">
                  <p className="pb-1 text-xs text-muted-foreground">The boards and views from the canvas that the public page shows, in canvas order.</p>
                  {(() => {
                    const frames = p.frames
                    const chosen = new Set(frames.filter((f) => f.chosen).map((f) => f.key))
                    const set = (key: string, on: boolean) => {
                      const next = frames.filter((f) => (f.key === key ? on : chosen.has(f.key))).map((f) => f.key)
                      return run(() => api.put(`/items/${item.id}/publish`, { frames: next }))
                    }
                    const boards = frames.filter((f) => !f.component)
                    const parts = frames.filter((f) => f.component)
                    return (
                      <div className="rounded-lg border px-2 py-1">
                        {boards.map((f) => <FrameRow key={f.key} frame={f} checked={chosen.has(f.key)} last={chosen.size === 1} disabled={busy} onChange={(v) => set(f.key, v)} />)}
                        {parts.length > 0 && <div className="px-1 pt-2 pb-0.5 text-[11px] font-medium text-muted-foreground">Components</div>}
                        {parts.map((f) => <FrameRow key={f.key} frame={f} checked={chosen.has(f.key)} last={chosen.size === 1} disabled={busy} onChange={(v) => set(f.key, v)} />)}
                      </div>
                    )
                  })()}
                </Section>
              )}

              <Section title="On the web">
                <Row
                  icon={<RoundIcon className={cn(p.published && 'bg-emerald-500/10 text-emerald-600')}><Globe /></RoundIcon>}
                  title={p.published ? 'Published' : 'Not published'}
                  detail={
                    p.published && p.published_at && url ? (
                      <>
                        <a href={url} target="_blank" rel="noopener noreferrer" className="block truncate font-mono text-[11.5px] text-foreground/80 hover:underline">{url.replace(/^https?:\/\//, '')}</a>
                        Public · published {timeAgo(p.published_at)}
                      </>
                    ) : (
                      `A public page of this ${noun} in your brand, with no editor and no comments.`
                    )
                  }
                >
                  <Switch
                    aria-label="Publish to the web"
                    checked={p.published}
                    disabled={busy}
                    onCheckedChange={(v) => run(() => (v ? api.put(`/items/${item.id}/publish`, { plain }) : api.del(`/items/${item.id}/publish`)), v ? 'Published' : 'Unpublished')}
                  />
                </Row>
                {p.published && (
                  <div className={cn('mt-2 flex items-center gap-3 rounded-lg border px-3 py-2.5', p.changed ? 'border-amber-300/70 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10' : 'bg-muted/40')}>
                    <span className={cn('size-2 shrink-0 rounded-full', p.changed ? 'bg-amber-500' : 'bg-emerald-500')} />
                    <span className="min-w-0 flex-1 text-[13px]">
                      {p.changed ? `You changed this ${noun} since it was published. The public page still shows the published version.` : 'The public page shows this version.'}
                    </span>
                    {p.changed && (
                      <Button size="sm" disabled={busy} onClick={() => run(() => api.post(`/items/${item.id}/publish/changes`), 'Changes published')}>
                        <RefreshCw /> Publish changes
                      </Button>
                    )}
                  </div>
                )}
              </Section>

              <Section title="How the page looks">
                <RadioGroup value={plain ? 'plain' : 'brand'} onValueChange={(v) => choosePlain(v === 'plain')} className="grid-cols-2 gap-2" aria-label="How the page looks">
                  {([
                    ['brand', 'With branding', 'Your logo, header and footer around the page.'],
                    ['plain', 'No branding', `Only the ${noun}, on a plain page.`],
                  ] as const).map(([value, title, detail]) => (
                    <label key={value} className={cn('flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/50', (value === 'plain') === plain && 'border-foreground/40 bg-muted/40')}>
                      <RadioGroupItem value={value} disabled={busy} className="mt-0.5" />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium">{title}</span>
                        <span className="block text-xs text-muted-foreground">{detail}</span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </Section>

              {p.published && (
                <Section title="On the page">
                  {DOWNLOAD[item.type] && (
                    <Row icon={<RoundIcon><Download /></RoundIcon>} title="Download button" detail={`Visitors can download ${DOWNLOAD[item.type]}.`}>
                      <Switch aria-label="Download button" checked={p.download} disabled={busy} onCheckedChange={(v) => run(() => api.put(`/items/${item.id}/publish`, { download: v }))} />
                    </Row>
                  )}
                  <Row icon={<RoundIcon><Copy /></RoundIcon>} title="Make a copy" detail={`Shows a Make a copy button on the page. Visitors with an Artifacts account can save their own copy of this ${noun} into one of their spaces; your original does not change.`}>
                    <Switch aria-label="Make a copy" checked={p.copy} disabled={busy} onCheckedChange={(v) => run(() => api.put(`/items/${item.id}/publish`, { copy: v }))} />
                  </Row>
                </Section>
              )}

              {!plain && <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-muted-foreground">Brand</h3>
                  <Link to="/settings#brands" className="text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => onOpenChange(false)}>
                    {p.brands.length ? 'Manage brands' : 'Add your brand'}
                  </Link>
                </div>
                {p.brands.length > 0 && (
                  <Select value={p.brand_id ?? 'none'} onValueChange={(v) => run(() => api.put(`/spaces/${detail.space.id}/brand`, { brand_id: v === 'none' ? null : v }))}>
                    <SelectTrigger size="sm" aria-label="Brand for this space" className="w-full justify-between">
                      <SelectValue>{(v: string) => <span className="truncate">{v === 'none' ? 'No brand' : (p.brands.find((b) => b.id === v)?.name ?? 'No brand')}</span>}</SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {p.brands.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                      <SelectItem value="none">No brand</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                {brand && <BrandSwatch view={brand.view} className="h-14 rounded-lg border" />}
                <p className="text-xs text-muted-foreground">
                  {brand ? `Every public page and shared link in “${detail.space.title}” shows it.` : 'Without a brand, the page shows the space’s name instead of a logo.'}
                </p>
              </section>}
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t bg-muted/40 px-5 py-3">
          {p?.published && url && (
            <>
              <CopyLinkButton url={url} />
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => window.open(url, '_blank', 'noopener')}>
                <ExternalLink /> Open
              </Button>
            </>
          )}
          <DialogClose render={<Button size="sm" className="ml-auto" />}>Done</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}
