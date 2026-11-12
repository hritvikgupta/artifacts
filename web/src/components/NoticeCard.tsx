import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronRight, X } from 'lucide-react'
import '@fontsource-variable/rethink-sans/wght.css'
import { buttonVariants } from '@/components/ui/button'
import { api, type Me } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { GUIDE, LANDING_NOTICE, type Notice, UPDATES } from '@/lib/notices'
import { cn } from '@/lib/utils'

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/**
 * A notice in the bottom-right corner: its picture, its label and day, the headline, numbered steps
 * when it has them, and its button. It slides in a moment after the page opens, outside the page's
 * own markup (so the landing page's static copy never holds it).
 */
function NoticeCard({ notice, onClose, onAction }: { notice: Notice; onClose: () => void; onAction: (e: React.MouseEvent) => void }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 1200)
    return () => clearTimeout(t)
  }, [])

  return createPortal(
    <aside
      aria-label={notice.label}
      aria-hidden={!shown}
      inert={!shown}
      className={cn(
        'fixed inset-x-4 bottom-4 z-40 max-h-[calc(100svh-2rem)] overflow-y-auto rounded-[28px] border bg-background p-2.5 text-foreground shadow-[0_18px_50px_-12px_rgba(15,23,42,0.28)] transition-[opacity,translate] duration-300 ease-out sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[22rem]',
        shown ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
      )}
    >
      <div className="relative overflow-hidden rounded-[20px] bg-linear-to-b from-[#a9c1f6] to-[#86a9f0] px-5 pt-7 pb-6">
        <img src={notice.image} alt={notice.imageAlt} className="w-full rounded-lg shadow-[0_10px_28px_-8px_rgba(29,63,174,0.45)] ring-1 ring-black/5" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 grid size-9 place-items-center rounded-xl bg-white/90 text-zinc-800 shadow-sm transition-colors hover:bg-white"
        >
          <X className="size-4.5" />
        </button>
      </div>
      <div className="px-3 pt-4 pb-3 font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif]">
        <p className="text-[15px] font-medium">
          <span className="text-[#3764e0]">{notice.label}</span>
          {notice.date && <span className="ml-2 text-muted-foreground">{day(notice.date)}</span>}
        </p>
        <h2 className="mt-1.5 text-[1.2rem] leading-snug font-semibold tracking-[-0.015em] text-balance">{notice.title}</h2>
        {notice.steps && (
          <ol className="mt-3 grid gap-2.5 text-sm text-muted-foreground">
            {notice.steps.map((step, i) => (
              <li key={step} className="flex gap-2.5">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#eef2fd] text-xs font-semibold text-[#1d3fae]">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        )}
        <a href={notice.action.href} onClick={onAction} className={cn(buttonVariants({ variant: 'outline', className: 'mt-4 h-11 rounded-full bg-muted/60 px-5 text-[15px]' }))}>
          {notice.action.label} <ChevronRight />
        </a>
      </div>
    </aside>,
    document.body,
  )
}

const LANDING_CLOSED_KEY = 'artifacts.notices.closed'

/** The landing page's card, until this browser closes it or follows it. */
export function LandingNotice() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    try {
      setOpen(!(JSON.parse(localStorage.getItem(LANDING_CLOSED_KEY) ?? '[]') as string[]).includes(LANDING_NOTICE.id))
    } catch {
      setOpen(true)
    }
  }, [])
  const close = () => {
    setOpen(false)
    try {
      const closed = JSON.parse(localStorage.getItem(LANDING_CLOSED_KEY) ?? '[]') as string[]
      localStorage.setItem(LANDING_CLOSED_KEY, JSON.stringify([...new Set([...closed, LANDING_NOTICE.id])]))
    } catch {
      // Storage off: closed for this visit only.
    }
  }
  // It waits below the first screen, so it never covers the hero.
  const [past, setPast] = useState(false)
  useEffect(() => {
    const check = () => setPast(window.scrollY > window.innerHeight * 0.8)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [])
  if (!open || !past) return null
  return <NoticeCard notice={LANDING_NOTICE} onClose={close} onAction={close} />
}

/** In the app: the guide for someone new, otherwise the newest update they have not closed. */
export function AppNotice() {
  const me = useMe().data
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  if (!me) return null
  const closed = me.closed_notices ?? []
  const notice = !closed.includes(GUIDE.id) ? GUIDE : UPDATES.find((u) => !closed.includes(u.id))
  if (!notice) return null

  const close = () => {
    queryClient.setQueryData<Me | null>(['me'], (m) => (m ? { ...m, closed_notices: [...m.closed_notices, notice.id] } : m))
    void api.post(`/me/notices/${notice.id}/close`, {}).catch(() => {})
  }
  return (
    <NoticeCard
      key={notice.id}
      notice={notice}
      onClose={close}
      onAction={(e) => {
        if (notice.action.href.startsWith('/') && !notice.action.href.startsWith('/blog')) {
          e.preventDefault()
          navigate(notice.action.href)
        }
        close()
      }}
    />
  )
}
