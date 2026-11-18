import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Model } from 'survey-core'
import { Survey } from 'survey-react-ui'
import 'survey-core/survey-core.css'
import 'survey-core/themes/adapters/shadcn-base-nova.css'
import 'survey-core/themes/adapters/icons/lucide'
import { ClipboardList, ExternalLink, Lock, MessageSquare, Sheet } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, type FormAnswer, type FormInfo, type FormResponses, type Item, type QuestionSummary, type Thread } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PlainPage } from '@/components/brand/PublicFrame'
import { FormCustomize, SidePanel, useLookStyle } from './FormLook'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

/** What a new comment would be on: a question. */
export type FormSelection = { name: string; title: string }
type View = 'form' | 'responses'

const answerText = (a: FormAnswer | undefined) =>
  a === undefined || a === null ? '' : Array.isArray(a) ? a.join(', ') : typeof a === 'boolean' ? (a ? 'Yes' : 'No') : typeof a === 'object' ? Object.entries(a).map(([k, v]) => `${k}: ${v}`).join('; ') : String(a)

/** A horizontal bar per answer: its label, the bar (24 px at most, rounded at its end), the count and share. */
function Bars({ counts, total, order }: { counts: Record<string, number>; total: number; order?: 'given' | 'most' }) {
  const entries = Object.entries(counts)
  if (order === 'most') entries.sort((a, b) => b[1] - a[1])
  const top = Math.max(1, ...entries.map(([, n]) => n))
  return (
    <ul className="space-y-1.5">
      {entries.map(([label, n]) => (
        <li key={label} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] items-center gap-3 text-[13px]">
          <span className="truncate" title={label}>
            {label}
          </span>
          <span className="h-3 rounded-r bg-muted/60">
            <span className="block h-full rounded-r" style={{ width: `${(n / top) * 100}%`, background: 'var(--chart-1)', minWidth: n ? 2 : 0 }} />
          </span>
          <span className="text-right text-muted-foreground tabular-nums">
            {n} · {total ? Math.round((n / total) * 100) : 0}%
          </span>
        </li>
      ))}
    </ul>
  )
}

function SummaryBody({ s }: { s: QuestionSummary }) {
  if (!s.answered) return <p className="text-[13px] text-muted-foreground">No answers yet.</p>
  if (s.type === 'matrix' && s.rows) {
    const columns = Object.keys(Object.values(s.rows)[0] ?? {})
    return (
      <div className="overflow-x-auto">
        <Table className="text-[13px]">
          <TableHeader>
            <TableRow>
              <TableHead className="h-8" />
              {columns.map((c) => (
                <TableHead key={c} className="h-8 text-right">
                  {c}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Object.entries(s.rows).map(([row, counts]) => (
              <TableRow key={row}>
                <TableCell className="py-1.5">{row}</TableCell>
                {columns.map((c) => (
                  <TableCell key={c} className="py-1.5 text-right tabular-nums">
                    {counts[c]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }
  if (s.type === 'ranking' && s.average_place) {
    const ranked = Object.entries(s.average_place).sort((a, b) => (a[1] ?? 99) - (b[1] ?? 99))
    return (
      <ol className="space-y-1 text-[13px]">
        {ranked.map(([c, p], i) => (
          <li key={c} className="flex items-center gap-3">
            <span className="grid size-5 place-items-center rounded-full bg-muted text-[11px] font-semibold">{i + 1}</span>
            <span className="flex-1">{c}</span>
            <span className="text-muted-foreground tabular-nums">average place {p ?? '—'}</span>
          </li>
        ))}
      </ol>
    )
  }
  if (s.type === 'rating' || s.type === 'nps') {
    return (
      <div className="space-y-3">
        <p className="flex items-baseline gap-4">
          <span>
            <span className="text-2xl font-semibold">{s.average}</span> <span className="text-xs text-muted-foreground">average</span>
          </span>
          {s.nps !== undefined && (
            <span>
              <span className="text-2xl font-semibold">{s.nps > 0 ? `+${s.nps}` : s.nps}</span> <span className="text-xs text-muted-foreground">NPS</span>
            </span>
          )}
        </p>
        {s.counts && <Bars counts={s.counts} total={s.answered} />}
      </div>
    )
  }
  if (s.type === 'number') {
    return (
      <p className="flex gap-6 text-[13px]">
        {(['average', 'min', 'max'] as const).map((k) => (
          <span key={k}>
            <span className="block text-xl font-semibold">{s[k] ?? '—'}</span>
            <span className="text-xs text-muted-foreground">{k}</span>
          </span>
        ))}
      </p>
    )
  }
  if (s.counts) {
    return (
      <div className="space-y-2">
        <Bars counts={s.counts} total={s.answered} order={s.type === 'yes_no' ? 'given' : 'most'} />
        {!!s.other?.length && <p className="text-xs text-muted-foreground">Other: {s.other.slice(-8).join(' · ')}</p>}
      </div>
    )
  }
  return (
    <ul className="max-h-56 space-y-1.5 overflow-y-auto text-[13px]">
      {[...(s.texts ?? [])].reverse().map((t, i) => (
        <li key={i} className="rounded-md bg-muted/50 px-3 py-2 leading-snug">
          {t}
        </li>
      ))}
    </ul>
  )
}

/**
 * A form or survey, drawn by SurveyJS Form Library in the app's own look (its shadcn adapter). Everyone
 * who can open it answers once and can change their answers; people with edit access also see a summary
 * per question and every response, and can keep them in a spreadsheet. Selecting a question is what a new
 * comment is on.
 */
export function FormView({ item, threads, activeThreadId, onFocusThread, onSelection, render, initialView, onReady, source }: {
  item: Item
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: FormSelection | null) => void
  /** Drawn for a screenshot: every question on one page, nothing to send. */
  render?: boolean
  initialView?: View
  onReady?: () => void
  /** On a public page: where its form comes from and its answers go (answers only when it is published). */
  source?: string
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const info = useQuery({ queryKey: ['form', item.id, item.updated_at, source], queryFn: () => api.get<FormInfo>(source ? `${source}/form` : `/items/${item.id}/form`), placeholderData: (p) => p })
  const lookStyle = useLookStyle(info.data)
  const look = info.data?.look ?? {}
  const logo = look.logo ?? info.data?.brand?.logo ?? null
  const side = !!(look.side || look.side_text)
  const [view, setView] = useState<View>(initialView ?? 'form')
  const canSee = !!info.data?.can_see_responses
  const answers = useQuery({ queryKey: ['responses', item.id, item.updated_at], queryFn: () => api.get<FormResponses>(`/items/${item.id}/responses`), enabled: canSee && view === 'responses' })
  const [editing, setEditing] = useState(false)
  // Just sent: the thank-you page stays until the reader chooses to change their answers.
  const [sent, setSent] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const mine = info.data?.mine ?? null
  // Published with no branding: only the form, without the bar of its question count.
  const plain = useContext(PlainPage) && !!source

  useEffect(() => {
    if (!info.data) return
    if (view === 'responses' ? answers.data : true) onReady?.()
  }, [info.data, answers.data, view, onReady])

  const open = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'question') by.set(t.anchor.name, [...(by.get(t.anchor.name) ?? []), t])
    return by
  }, [threads])

  const titles = useMemo(() => {
    const out = new Map<string, string>()
    // Pictures and videos between the questions are not questions: nothing to answer or count.
    for (const p of (info.data?.survey.pages ?? []) as Array<{ elements: Array<{ name: string; title: string; type: string }> }>) for (const e of p.elements) if (e.type !== 'image') out.set(e.name, e.title)
    return out
  }, [info.data])

  useEffect(() => onSelection(selected && titles.has(selected) ? { name: selected, title: titles.get(selected)! } : null), [selected, titles, onSelection])

  // Opening a question's comment in the panel selects it and brings it into view.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'question') return
    const name = t.anchor.name
    setSelected(name)
    requestAnimationFrame(() => document.querySelector(`[data-question="${name}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }, [activeThreadId, threads])

  // The reader's answers stand until they choose to change them; a closed form only shows them.
  const cannotAnswer = info.data?.can_answer === false
  const showOnly = !!info.data && (info.data.closed || cannotAnswer || (!!mine && !editing)) && !render && !sent
  // The model is rebuilt when the form, the reader's answers or the mode change — never while the
  // thank-you page is showing, and not on every render.
  const buildKey = useRef('')
  if (!sent) buildKey.current = `${JSON.stringify(info.data?.survey ?? null)}|${mine?.updated_at ?? ''}|${showOnly}|${!!render}|${logo ?? ''}`
  const survey = useMemo(() => {
    if (!info.data) return null
    const model = new Model(info.data.survey)
    if (logo) {
      model.logo = logo
      model.logoPosition = 'right'
      model.logoFit = 'contain'
      model.logoHeight = '56px'
      model.logoWidth = '200px'
    }
    if (render) {
      model.questionsOnPageMode = 'singlePage'
      model.showNavigationButtons = false
    }
    if (mine) model.data = mine.data
    if (showOnly) {
      model.readOnly = true
      model.showNavigationButtons = false
    }
    model.onAfterRenderQuestion.add((_, options) => {
      const el = options.htmlElement
      el.dataset.question = options.question.name
      // Choosing a question to comment on is a click on its title. Answering it (a click anywhere in
      // its answers, beside a choice too) is not, so filling in the form leaves no outline; a public
      // page has no comments, so nothing there is chosen.
      if (source) return
      el.addEventListener('click', (e) => {
        const header = (e.target as HTMLElement).closest('.sd-question__header')
        if (header && el.contains(header)) setSelected(options.question.name)
      })
    })
    model.onComplete.add((sender, options) => {
      options.showSaveInProgress('Sending…')
      api
        .post(source ? `${source}/form/responses` : `/items/${item.id}/responses`, { data: sender.data })
        .then(() => {
          options.showSaveSuccess('Sent.')
          setSent(true)
          setEditing(false)
          queryClient.invalidateQueries({ queryKey: ['form', item.id] })
        })
        .catch((err) => options.showSaveError((err as Error).message))
    })
    return model
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildKey.current, item.id])

  // Selected and commented questions are outlined in the form.
  useEffect(() => {
    document.querySelectorAll<HTMLElement>('[data-question]').forEach((el) => {
      const name = el.dataset.question!
      el.style.outline = open.has(name) ? '2px solid var(--color-amber-300)' : selected === name ? '2px solid color-mix(in oklab, var(--foreground) 25%, transparent)' : ''
      el.style.outlineOffset = '4px'
      el.style.borderRadius = 'var(--radius)'
    })
  })

  // Under the space page's row: its controls go there, what it says of itself into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  const formInfo = info.data
  useItemAbout(
    item.id,
    !formInfo
      ? null
      : formInfo.closed
        ? `Closed${source ? '' : ` · ${formInfo.responses} response${formInfo.responses === 1 ? '' : 's'}`}`
        : `${titles.size} question${titles.size === 1 ? '' : 's'}${source ? '' : ` · ${formInfo.responses} response${formInfo.responses === 1 ? '' : 's'}`}${formInfo.anonymous ? ' · anonymous' : ''}`,
  )
  if (info.isPending) return <div className="h-full" />
  if (info.isError) return <p className="p-8 text-sm text-destructive">{(info.error as Error).message}</p>
  const data = info.data!
  const questionCount = titles.size

  if (!questionCount) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <ClipboardList className="mx-auto size-8 text-violet-600" />
          <h2 className="mt-3 font-semibold">No questions on this form yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">@mention an agent in the chat to write the questions; everyone in the space can then answer here.</p>
        </div>
      </div>
    )
  }

  async function keepInSheet() {
    try {
      const out = await api.post<{ sheet: string; rows: number }>(`/items/${item.id}/responses/sheet`)
      await queryClient.invalidateQueries({ queryKey: ['space', item.space_id] })
      toast.success(`${out.rows} response${out.rows === 1 ? '' : 's'} in the sheet; new ones are added as they come.`)
      navigate(`/s/${item.space_id}/${out.sheet}`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <div className={cn('flex flex-col bg-muted/20', render ? 'min-h-svh' : 'h-full min-h-0')}>
      <ItemBar itemId={item.id} className={cn('flex shrink-0 items-center gap-4 border-b bg-background px-5 py-3', plain && 'hidden')}>
        {!inRow && (
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {data.closed ? (
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-3.5" /> Closed{source ? '' : ` · ${data.responses} response${data.responses === 1 ? '' : 's'}`}
              </span>
            ) : (
              // A public page does not tell visitors how many people answered.
              `${questionCount} question${questionCount === 1 ? '' : 's'}${source ? '' : ` · ${data.responses} response${data.responses === 1 ? '' : 's'}`}${data.anonymous ? ' · anonymous' : ''}`
            )}
          </p>
        )}
        {data.can_customize && !source && !render && view === 'form' && <FormCustomize item={item} info={data} />}
        {canSee && (
          <div className="flex shrink-0 rounded-lg bg-muted p-0.5" role="tablist">
            {(['form', 'responses'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={cn('rounded-md px-3 py-1 text-[13px] font-medium transition-colors', view === v ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {v === 'form' ? 'Form' : `Responses${data.responses ? ` · ${data.responses}` : ''}`}
              </button>
            ))}
          </div>
        )}
      </ItemBar>

      {/* A size container, so the side panel can be as tall as this scrolling area (100cqh). */}
      <div
        className={cn(!render && 'min-h-0 flex-1 overflow-y-auto [container-type:size]')}
        style={view === 'form' && look.background ? { backgroundImage: `url("${look.background}")`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundAttachment: 'local' } : undefined}
      >
        {view === 'form' ? (
          <div className={cn('mx-auto px-4 py-6', side ? 'max-w-6xl lg:grid lg:grid-cols-2 lg:items-start lg:gap-6' : 'max-w-3xl')} style={lookStyle}>
            {side && <SidePanel look={look} className={cn('mb-4 lg:sticky lg:top-6 lg:mb-0', render ? 'lg:h-[720px]' : 'lg:h-[calc(100cqh-3rem)]')} />}
            <div className="min-w-0">
              {mine && !editing && !render && (
                <div className="mb-4 flex items-center gap-3 rounded-xl border bg-background px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1">You sent your answers {timeAgo(mine.updated_at)}.</span>
                  {!data.closed && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSent(false)
                        setEditing(true)
                      }}
                    >
                      Change your answers
                    </Button>
                  )}
                </div>
              )}
              {data.closed && !mine && !render && <p className="mb-4 rounded-xl border bg-background px-4 py-3 text-sm text-muted-foreground">This form is closed: it takes no more answers.</p>}
              {cannotAnswer && !data.closed && !render && <p className="mb-4 rounded-xl border bg-background px-4 py-3 text-sm text-muted-foreground">Sign in to answer this form.</p>}
              {/* The app's base styles set every img to height auto; the logo keeps the 56px SurveyJS gives it. */}
              <div className="overflow-hidden rounded-xl border bg-background [&_.sd-logo\_\_image]:h-14 [&_.sd-logo\_\_image]:w-auto [&_.sd-logo\_\_image]:max-w-[200px]">
                {look.cover && <img src={look.cover} alt="" className="block h-40 w-full object-cover sm:h-56" />}
                {survey && <Survey model={survey} />}
              </div>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-4 px-5 py-6">
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                {data.responses} response{data.responses === 1 ? '' : 's'}
                {data.anonymous ? ', anonymous' : ''}
              </p>
              {!render &&
                (data.sheet ? (
                  <Button size="sm" variant="outline" onClick={() => navigate(`/s/${item.space_id}/${data.sheet}`)}>
                    <Sheet className="text-emerald-600" /> Open the responses sheet
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={keepInSheet}>
                    <Sheet className="text-emerald-600" /> Keep in a sheet
                  </Button>
                ))}
            </div>
            {answers.data?.summary.map((s, i) => {
              const t = open.get(s.name)
              return (
                <section
                  key={s.name}
                  data-question={s.name}
                  onClick={() => setSelected(s.name)}
                  className={cn('rounded-xl border bg-background px-5 py-4', selected === s.name && 'ring-2 ring-foreground/25', t && 'ring-2 ring-amber-300')}
                >
                  <div className="mb-3 flex items-start gap-3">
                    <h3 className="min-w-0 flex-1 text-sm font-medium">
                      <span className="text-muted-foreground">{i + 1}.</span> {s.title}
                    </h3>
                    <span className="shrink-0 text-xs text-muted-foreground">{s.answered} answered</span>
                    {t && (
                      <button
                        type="button"
                        aria-label="Open the comments on this question"
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
                        onClick={(e) => {
                          e.stopPropagation()
                          onFocusThread(t[0].id)
                        }}
                      >
                        <MessageSquare className="size-3" /> {t.length}
                      </button>
                    )}
                  </div>
                  <SummaryBody s={s} />
                </section>
              )
            })}
            {!!answers.data?.responses.length && (
              <section className="overflow-hidden rounded-xl border bg-background">
                <h3 className="border-b px-5 py-3 text-sm font-medium">Every response</h3>
                <div className="max-h-[28rem] overflow-auto">
                  <Table className="text-[13px]">
                    <TableHeader className="sticky top-0 bg-background">
                      <TableRow>
                        {!data.anonymous && <TableHead className="px-4">Who</TableHead>}
                        <TableHead className="px-4">Sent</TableHead>
                        {answers.data.questions.map((q) => (
                          <TableHead key={q.name} className="max-w-56 truncate px-4" title={q.title}>
                            {q.title}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...answers.data.responses].reverse().map((r) => (
                        <TableRow key={r.id}>
                          {!data.anonymous && <TableCell className="px-4 whitespace-nowrap">{r.who}</TableCell>}
                          <TableCell className="px-4 whitespace-nowrap text-muted-foreground">{timeAgo(r.at)}</TableCell>
                          {answers.data.questions.map((q) => (
                            <TableCell key={q.name} className="max-w-56 truncate px-4" title={answerText(r.data[q.name])}>
                              {answerText(r.data[q.name])}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </section>
            )}
            {data.sheet && !render && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ExternalLink className="size-3" /> The responses sheet updates with every new or changed response.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
