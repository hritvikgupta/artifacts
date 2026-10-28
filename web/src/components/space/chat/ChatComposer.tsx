import { useEffect, useRef } from 'react'
import { computePosition, flip, offset, shift } from '@floating-ui/react'
import { Extension } from '@tiptap/core'
import Mention from '@tiptap/extension-mention'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, ReactRenderer, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { type Candidate, MentionList, type MentionListHandle } from './MentionList'

export type Outgoing = { body: string; mentions: Array<{ kind: 'user' | 'agent'; id: string }> }

/**
 * The chat box, as in Slack: "@" lists the people and agents in the space, Enter sends, Shift+Enter
 * starts a new line. Built on Tiptap's mention extension.
 */
export function ChatComposer({ candidates, placeholder, disabled, onSend }: {
  candidates: Candidate[]
  placeholder: string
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

  const editor = useEditor({
    immediatelyRender: false,
    editorProps: { attributes: { class: 'chat-composer min-h-9 max-h-48 overflow-y-auto px-3 py-2 text-sm outline-none', 'aria-label': 'Message' } },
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
            const place = (props: SuggestionProps<Candidate>) => {
              const rect = props.clientRect?.()
              const el = renderer?.element as HTMLElement | undefined
              if (!rect || !el) return
              void computePosition({ getBoundingClientRect: () => rect }, el, { placement: 'top-start', strategy: 'fixed', middleware: [offset(6), flip(), shift({ padding: 8 })] }).then(
                ({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px` }),
              )
            }
            return {
              onStart: (props: SuggestionProps<Candidate>) => {
                listOpen.current = true
                renderer = new ReactRenderer(MentionList, { props, editor: props.editor })
                const el = renderer.element as HTMLElement
                Object.assign(el.style, { position: 'fixed', zIndex: '60' })
                document.body.appendChild(el)
                place(props)
              },
              onUpdate: (props: SuggestionProps<Candidate>) => {
                renderer?.updateProps(props)
                place(props)
              },
              onKeyDown: (props: SuggestionKeyDownProps) => {
                if (props.event.key === 'Escape') {
                  listOpen.current = false
                  renderer?.destroy()
                  renderer?.element.remove()
                  renderer = null
                  return true
                }
                return renderer?.ref?.onKeyDown(props.event) ?? false
              },
              onExit: () => {
                listOpen.current = false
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

  return (
    <div className="rounded-xl border bg-background shadow-xs transition-shadow focus-within:border-ring/60 focus-within:ring-3 focus-within:ring-ring/15">
      <EditorContent editor={editor} />
      <div className="flex items-center justify-between px-2 pb-1.5">
        <span className="pl-1 text-[11px] text-muted-foreground">
          <kbd className="font-sans">@</kbd> to mention · <kbd className="font-sans">Enter</kbd> to send · <kbd className="font-sans">Shift+Enter</kbd> new line
        </span>
        <Button size="icon-xs" className="rounded-md" disabled={disabled} aria-label="Send" onClick={() => void send()}>
          <ArrowUp />
        </Button>
      </div>
    </div>
  )
}
