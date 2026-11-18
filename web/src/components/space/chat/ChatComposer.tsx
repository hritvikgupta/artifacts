import { useEffect, useRef, useState } from 'react'
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/react'
import { Extension } from '@tiptap/core'
import Mention from '@tiptap/extension-mention'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, ReactRenderer, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion'
import { type Candidate, MentionList, type MentionListHandle } from './MentionList'

export type Outgoing = { body: string; mentions: Array<{ kind: 'user' | 'agent'; id: string }> }

/**
 * The chat box, as in Slack: "@" lists the people and agents in the space, Enter sends, Shift+Enter
 * starts a new line. Built on Tiptap's mention extension, in Beautiful UI's chat composer: the field, then a row with the
 * hints and Send, which is dark once there is something to send.
 */
export function ChatComposer({ candidates, placeholder, hint = '@ to mention · Shift+Enter for a new line', disabled, onSend }: {
  candidates: Candidate[]
  placeholder: string
  /** The line under the field. */
  hint?: string
  disabled?: boolean
  onSend: (message: Outgoing) => Promise<void>
}) {
  // The editor is built once; these stay current for its callbacks.
  const latest = useRef({ candidates, onSend })
  latest.current = { candidates, onSend }
  const sending = useRef(false)
  // The Enter shortcut is made with the editor, before `send` can see it: it calls the latest one.
  const sendRef = useRef<() => Promise<void>>(async () => {})
  // While the @ list is open, Enter picks a name there instead of sending.
  const listOpen = useRef(false)
  const [hasText, setHasText] = useState(false)

  const editor = useEditor({
    immediatelyRender: false,
    editorProps: { attributes: { class: 'chat-composer min-h-[18px] max-h-48 overflow-y-auto text-[13px] leading-[1.4] text-ink outline-none', 'aria-label': 'Message' } },
    onUpdate: ({ editor }) => setHasText(!editor.isEmpty),
    extensions: [
      StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, horizontalRule: false, bulletList: false, orderedList: false, listItem: false }),
      Placeholder.configure({ placeholder }),
      Mention.configure({
        HTMLAttributes: { class: 'chat-mention' },
        renderText: ({ node }) => `@${node.attrs.label}`,
        suggestion: {
          char: '@',
          items: ({ query }) => {
            const q = query.toLowerCase()
            return latest.current.candidates
              .filter((c) => c.label.toLowerCase().includes(q))
              .sort((a, b) => Number(b.kind === 'agent') - Number(a.kind === 'agent') || a.label.localeCompare(b.label))
              .slice(0, 8)
          },
          render: () => {
            let renderer: ReactRenderer<MentionListHandle> | null = null
            let current: SuggestionProps<Candidate> | null = null
            let stopPlacing: (() => void) | null = null
            // The caret, as floating-ui's reference: where the "@" is now.
            const caret = { getBoundingClientRect: () => current?.clientRect?.() ?? new DOMRect() }
            // Placed above the caret (below when there is no room), kept inside the window, no taller than the room there.
            const place = () => {
              const el = renderer?.element as HTMLElement | undefined
              if (!el || !current?.clientRect?.()) return
              void computePosition(caret, el, {
                placement: 'top-start',
                strategy: 'fixed',
                middleware: [
                  offset(6),
                  flip({ padding: 8 }),
                  shift({ padding: 8 }),
                  size({ padding: 8, apply: ({ availableHeight }) => {
                    Object.assign(el.style, { maxHeight: `${Math.max(120, availableHeight)}px`, overflowY: 'auto' })
                  } }),
                ],
              }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px` }))
            }
            return {
              onStart: (props: SuggestionProps<Candidate>) => {
                listOpen.current = true
                current = props
                renderer = new ReactRenderer(MentionList, { props, editor: props.editor })
                const el = renderer.element as HTMLElement
                Object.assign(el.style, { position: 'fixed', zIndex: '60' })
                document.body.appendChild(el)
                // React draws the list after this returns: placing it again whenever its size changes keeps it in the window.
                stopPlacing = autoUpdate(caret, el, place, { elementResize: true })
              },
              onUpdate: (props: SuggestionProps<Candidate>) => {
                current = props
                renderer?.updateProps(props)
                place()
              },
              onKeyDown: (props: SuggestionKeyDownProps) => {
                if (props.event.key === 'Escape') {
                  listOpen.current = false
                  stopPlacing?.()
                  stopPlacing = null
                  renderer?.destroy()
                  renderer?.element.remove()
                  renderer = null
                  return true
                }
                return renderer?.ref?.onKeyDown(props.event) ?? false
              },
              onExit: () => {
                listOpen.current = false
                stopPlacing?.()
                stopPlacing = null
                renderer?.destroy()
                renderer?.element.remove()
                renderer = null
              },
            }
          },
        },
      }),
      // Before the editor's own Enter (a new paragraph); Shift+Enter still breaks the line.
      Extension.create({
        name: 'sendOnEnter',
        priority: 1000,
        addKeyboardShortcuts: () => ({
          Enter: () => {
            if (listOpen.current) return false
            void sendRef.current()
            return true
          },
          'Mod-Enter': () => {
            void sendRef.current()
            return true
          },
        }),
      }),
    ],
  })

  async function send() {
    if (!editor || sending.current) return
    const body = editor.getText({ blockSeparator: '\n' }).trim()
    if (!body) return
    const mentions: Outgoing['mentions'] = []
    editor.state.doc.descendants((node) => {
      if (node.type.name !== 'mention') return
      const [kind, ...rest] = String(node.attrs.id).split(':')
      const id = rest.join(':')
      if ((kind === 'user' || kind === 'agent') && !mentions.some((m) => m.kind === kind && m.id === id)) mentions.push({ kind, id })
    })
    sending.current = true
    try {
      await latest.current.onSend({ body, mentions })
      editor.commands.clearContent()
    } finally {
      sending.current = false
      editor.commands.focus()
    }
  }

  sendRef.current = send

  useEffect(() => {
    editor?.setEditable(!disabled)
  }, [editor, disabled])

  const canSend = hasText && !disabled
  return (
    <div
      role="presentation"
      onClick={() => editor?.commands.focus()}
      className="flex cursor-text flex-col gap-2 rounded-control border border-line bg-field p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.035)] transition-[border-color,box-shadow] duration-150 focus-within:border-line-strong focus-within:shadow-[0_1px_2px_rgba(0,0,0,0.025)]"
    >
      <EditorContent editor={editor} />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11.5px] text-ink-3">{hint}</span>
        <button
          type="button"
          aria-label="Send"
          title="Send"
          disabled={!canSend}
          onClick={(e) => {
            e.stopPropagation()
            void send()
          }}
          className="flex size-7 shrink-0 items-center justify-center rounded-[8px] transition-[background-color,color,transform] duration-200 enabled:active:scale-[0.96]"
          style={{ background: canSend ? 'var(--ink)' : 'var(--line-strong)', color: canSend ? 'var(--surface)' : 'var(--ink-2)' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      </div>
    </div>
  )
}
