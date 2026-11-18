import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, flip, hide, type Middleware, offset, type Placement, type Rect, shift, useFloating } from '@floating-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { ASK_FOCUS_EVENT, takeAskFocus } from './askFocus'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { AGENT_KIND_LABEL, api, type ChatAnchor, type ChatMessage, type ChatPage, chatKey, type Item, type SpaceAgent, type SpaceDetail, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Where a selection is on a canvas: a box in CSS pixels from the canvas's top-left (as the slide, sheet and document editors report it). */
export type AskTarget = { x: number; y: number; w: number; h: number }

/** What the box is about: where it is (sent with the message), its name, and what it is, for the hint ("this card"). */
export type AskAbout = { anchor: ChatAnchor; label: string; what: string; placement?: Placement }

const STATUS: Record<SpaceAgent['status'], string> = { working: 'Working', online: 'Online', active: 'Online', offline: 'Offline' }

/** Chat or Comment, as last chosen (this browser). */
const MODE_KEY = 'artifacts.ask-mode'

/** The box's width: as wide as this, narrower where there is less room, never narrower than the least. */
const WIDEST = 440
const LEAST = 220

/**
 * What the box may cover: the item's area, less the side panels beside the selection (a view marks
 * them `data-ask-avoid`: an open record, card or event, a 3D object's settings), when what is left
 * is wide enough for the box; else the whole area.
 */
function roomFor(area: HTMLElement, target: Rect): Rect {
  const a = area.getBoundingClientRect()
  let left = a.left
  let right = a.right
  const middle = target.x + target.width / 2
  for (const el of area.querySelectorAll<HTMLElement>('[data-ask-avoid]')) {
    const r = el.getBoundingClientRect()
    if (!r.width || (middle >= r.left && middle <= r.right)) continue
    if (r.left >= middle) right = Math.min(right, r.left)
    else left = Math.max(left, r.right)
  }
  return right - left >= LEAST + 16 ? { x: left, y: a.top, width: right - left, height: a.height } : { x: a.left, y: a.top, width: a.width, height: a.height }
}


/** The agent asked last in this space, kept per browser (it may be gone by now). */
const remembered = (spaceId: string) => {
  try {
    return localStorage.getItem(`ask-agent:${spaceId}`)
  } catch {
    return null
  }
}
const remember = (spaceId: string, agentId: string) => {
  try {
    localStorage.setItem(`ask-agent:${spaceId}`, agentId)
  } catch {
    /* private window: the first agent is picked next time */
  }
}

/**
 * The box over a selection in an item, a card: write, then send it as a chat message or as a comment (the switch at
 * its foot). Chat: to one of the space's agents (its chip), an @mention in the item's chat with the selection attached
 * (`anchor`), so the agent knows what "this" is; the chat opens to show it working. Comment: a comment on the selection,
 * as the Comments panel makes one, so it can be made with that panel closed.
 */
export function AskBox({ detail, item, meId, about, boundary, getRect, chat, onSent, onCommented, onDismiss }: {
  detail: SpaceDetail
  item: Item
  meId: string
  about: AskAbout
  /** The item's area: the box stays inside it. */
  boundary: HTMLElement
  /** Where the selection is on screen now, or null when it can't be seen (asked again every frame). */
  getRect: () => DOMRect | null
  /** Asking an agent is open to this person here (the space's chat, with an agent in it); else the box comments only. */
  chat: boolean
  onSent: () => void
  /** A comment made: its thread. */
  onCommented: (threadId: string) => void
  onDismiss: () => void
}) {
  const { anchor, label, what } = about
  const { space, agents } = detail
  const queryClient = useQueryClient()
  const [agentId, setAgentId] = useState(() => {
    const last = remembered(space.id)
    return (agents.find((a) => a.id === last) ?? agents.find((a) => a.status !== 'offline') ?? agents[0])?.id ?? null
  })
  const agent = agents.find((a) => a.id === agentId) ?? agents[0]
  // Chat or Comment: as the person last chose (this browser), Comment where there is no chat.
  const [chosenMode, setChosenMode] = useState<'chat' | 'comment'>(() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'comment' ? 'comment' : 'chat'
    } catch {
      return 'chat'
    }
  })
  const mode = chat && agent ? chosenMode : 'comment'
  const chooseMode = (m: 'chat' | 'comment') => {
    setChosenMode(m)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      // No storage (a private window): the choice lasts for this page.
    }
    input.current?.focus()
  }
  // What is typed, for the selection it was typed on: a new selection starts a new question.
  const anchorKey = JSON.stringify(anchor)
  const [draft, setDraft] = useState({ on: anchorKey, text: '' })
  const text = draft.on === anchorKey ? draft.text : ''
  const setText = (t: string) => setDraft({ on: anchorKey, text: t })
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)

  // Placed over the selection (under it when there is no room above), kept inside the item's area,
  // and followed every frame, as selections move with scrolling, zooming and dragging. Once the
  // person has clicked or typed in the box it stays where it was until the selection changes, even
  // when the page stops showing its selection (a text selection goes when the field takes the focus).
  const box = useRef<HTMLDivElement>(null)
  const last = useRef<DOMRect | null>(null)
  const latest = useRef(getRect)
  latest.current = getRect
  const engaged = useRef(false)
  const reference = useMemo(
    () => ({
      contextElement: boundary,
      getBoundingClientRect: () => {
        const now = latest.current()
        if (now) last.current = now
        else if (!engaged.current) last.current = null
        return last.current ?? new DOMRect(-10000, -10000, 0, 0)
      },
    }),
    [boundary],
  )
  // The box fits the room beside the selection (narrower in a tight grid), then flips and shifts inside it.
  const fit: Middleware = {
    name: 'fit',
    fn: ({ rects, elements }) => {
      const room = roomFor(boundary, rects.reference)
      const width = `${Math.round(Math.max(LEAST, Math.min(WIDEST, room.width - 16)))}px`
      if (elements.floating.style.width === width) return {}
      elements.floating.style.width = width
      return { reset: { rects: true } }
    },
  }
  const room = ({ rects }: { rects: { reference: Rect } }) => roomFor(boundary, rects.reference)
  const { refs, floatingStyles, middlewareData } = useFloating({
    placement: about.placement ?? 'top-start',
    strategy: 'fixed',
    whileElementsMounted: (r, f, update) => autoUpdate(r, f, update, { animationFrame: true }),
    middleware: [
      offset(8),
      fit,
      flip((state) => ({ boundary: room(state), padding: 8 })),
      shift((state) => ({ boundary: room(state), padding: 8 })),
      hide({ boundary, strategy: 'referenceHidden' }),
    ],
  })
  useLayoutEffect(() => {
    refs.setPositionReference(reference)
  }, [reference, refs])
  const hidden = !!middlewareData.hide?.referenceHidden

  // A new selection lets the box follow it again.
  useEffect(() => {
    engaged.current = false
  }, [anchorKey])

  // "Ask an agent" in a menu: the cursor goes in the box once it is there.
  useEffect(() => {
    const take = () => {
      if (!input.current || !takeAskFocus()) return
      engaged.current = true
      // Again after the menu that asked has closed (it gives the focus back to its own button).
      const go = () => input.current?.focus()
      go()
      setTimeout(go, 180)
    }
    take()
    window.addEventListener(ASK_FOCUS_EVENT, take)
    return () => window.removeEventListener(ASK_FOCUS_EVENT, take)
  }, [anchorKey])

  async function send() {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      if (mode === 'comment') {
        const thread = await api.post<Thread>(`/items/${item.id}/threads`, { anchor, body })
        await queryClient.invalidateQueries({ queryKey: ['threads', item.space_id] })
        setText('')
        onCommented(thread.id)
        return
      }
      if (!agent) return
      const message = await api.post<ChatMessage>(`/spaces/${space.id}/messages`, {
        body: `@${agent.name} ${body}`,
        mentions: [{ kind: 'agent', id: agent.id }],
        item_id: item.id,
        anchor,
      })
      const key = chatKey(space.id, item.id)
      queryClient.setQueryData<ChatPage>(key, (page) => (page && !page.messages.some((m) => m.id === message.id) ? { ...page, messages: [...page.messages, message] } : page))
      remember(space.id, agent.id)
      setText('')
      onSent()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  const canSend = !!text.trim() && !sending
  return createPortal(
    <div
      ref={(el) => {
        box.current = el
        refs.setFloating(el)
      }}
      style={{ ...floatingStyles, visibility: hidden ? 'hidden' : undefined }}
      // Narrow (beside a side panel, in a tight grid) the agent shows as its face only.
      className="bui @container z-40 w-[min(400px,calc(100vw-32px))]"
      // Clicks here are not clicks on the item under it.
      onPointerDown={(e) => {
        engaged.current = true
        e.stopPropagation()
      }}
      onFocusCapture={() => {
        engaged.current = true
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="rounded-[16px] border border-line bg-white p-3 text-ink dark:bg-surface shadow-[0_16px_40px_-12px_rgba(0,0,0,0.22),0_2px_8px_rgba(0,0,0,0.06)] transition-[border-color] duration-150 focus-within:border-line-strong"
        style={{ animation: 'fade-up 220ms cubic-bezier(0.23,1,0.32,1) both' }}
      >
        <textarea
          ref={input}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            }
            if (e.key === 'Escape') onDismiss()
          }}
          placeholder={mode === 'comment' ? `Comment on ${what}…` : `Ask ${agent?.name ?? 'an agent'} about ${what}…`}
          title={label}
          aria-label={mode === 'comment' ? `Comment on ${label}` : `Ask ${agent?.name ?? 'an agent'} about ${label}`}
          className="block max-h-40 min-h-11 w-full resize-none bg-transparent px-0.5 text-[14px] leading-relaxed text-ink outline-none [field-sizing:content] placeholder:text-ink-3"
        />
        <div className="mt-2 flex items-center gap-1.5">
          {chat && agent && (
            <div className="flex shrink-0 rounded-full bg-hover p-0.5" role="radiogroup" aria-label="Send as">
              {(['chat', 'comment'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => chooseMode(m)}
                  className={cn('h-6 rounded-full px-2.5 text-[12px] font-medium transition-colors', mode === m ? 'bg-surface text-ink shadow-sm' : 'text-ink-3 hover:text-ink')}
                >
                  {m === 'chat' ? 'Chat' : 'Comment'}
                </button>
              ))}
            </div>
          )}
          {mode === 'chat' && agent && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex h-7 max-w-40 min-w-0 items-center gap-1.5 rounded-full bg-hover pr-2 pl-1 text-[12.5px] font-medium text-ink outline-none hover:bg-line focus-visible:bg-line data-popup-open:bg-line"
                aria-label={`Ask ${agent.name}; choose another agent`}
              >
                <AgentAvatar status={agent.status} className="size-5 rounded-full" />
                <span className="hidden truncate @min-[300px]:inline">{agent.name}</span>
                <ChevronDown className="size-3.5 shrink-0 text-ink-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6} className="w-64">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-[11.5px]">Ask an agent</DropdownMenuLabel>
                  {agents.map((a) => (
                    <DropdownMenuItem
                      key={a.id}
                      onClick={() => {
                        setAgentId(a.id)
                        input.current?.focus()
                      }}
                      className="gap-2 py-1.5"
                    >
                      <AgentAvatar status={a.status} className="size-6" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{a.name}</span>
                        <span className="block truncate text-[11.5px] text-muted-foreground">
                          {STATUS[a.status]} · {a.kind === 'artifact' ? 'Artifacts agent' : `${a.owner.id === meId ? 'Your' : `${a.owner.name}’s`} ${AGENT_KIND_LABEL[a.kind]}`}
                        </span>
                      </span>
                      {a.id === agent.id && <Check className="size-3.5 text-muted-foreground" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            type="button"
            title={mode === 'comment' ? 'Add the comment' : 'Send to the chat'}
            disabled={!canSend}
            onClick={() => void send()}
            className="ml-auto h-8 shrink-0 rounded-full px-4 text-[13px] font-medium transition-[background-color,color,transform] duration-200 enabled:active:scale-[0.97]"
            style={{ background: canSend ? 'var(--ink)' : 'var(--line-strong)', color: canSend ? 'var(--surface)' : 'var(--ink-2)' }}
          >
            {mode === 'comment' ? 'Comment' : 'Send'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
