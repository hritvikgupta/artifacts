import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, EditorContext, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import type { HocuspocusProvider } from '@hocuspocus/provider'

// --- Tiptap extensions (same node/mark set the server uses) ---
import { StarterKit } from '@tiptap/starter-kit'
import { Image } from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TextAlign } from '@tiptap/extension-text-align'
import { Typography } from '@tiptap/extension-typography'
import { Highlight } from '@tiptap/extension-highlight'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TableKit } from '@tiptap/extension-table'
import { FindAndReplace } from '@tiptap/extension-find-and-replace'
import { Selection } from '@tiptap/extensions'
import { Collaboration } from '@tiptap/extension-collaboration'
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret'
import { CommentMark } from '@shared/comment-mark'

// --- Tiptap UI template components ---
import { Spacer } from '@/components/tiptap-ui-primitive/spacer'
import { Toolbar, ToolbarGroup, ToolbarSeparator } from '@/components/tiptap-ui-primitive/toolbar'
import { ImageUploadNode } from '@/components/tiptap-node/image-upload-node/image-upload-node-extension'
import { HorizontalRule } from '@/components/tiptap-node/horizontal-rule-node/horizontal-rule-node-extension'
import '@/components/tiptap-node/blockquote-node/blockquote-node.scss'
import '@/components/tiptap-node/code-block-node/code-block-node.scss'
import '@/components/tiptap-node/horizontal-rule-node/horizontal-rule-node.scss'
import '@/components/tiptap-node/list-node/list-node.scss'
import '@/components/tiptap-node/image-node/image-node.scss'
import '@/components/tiptap-node/heading-node/heading-node.scss'
import '@/components/tiptap-node/paragraph-node/paragraph-node.scss'
import { HeadingDropdownMenu } from '@/components/tiptap-ui/heading-dropdown-menu'
import { ImageUploadButton } from '@/components/tiptap-ui/image-upload-button'
import { ListDropdownMenu } from '@/components/tiptap-ui/list-dropdown-menu'
import { BlockquoteButton } from '@/components/tiptap-ui/blockquote-button'
import { CodeBlockButton } from '@/components/tiptap-ui/code-block-button'
import { ColorHighlightPopover } from '@/components/tiptap-ui/color-highlight-popover'
import { LinkPopover } from '@/components/tiptap-ui/link-popover'
import { MarkButton } from '@/components/tiptap-ui/mark-button'
import { TextAlignButton } from '@/components/tiptap-ui/text-align-button'
import { UndoRedoButton } from '@/components/tiptap-ui/undo-redo-button'
import { SearchAndReplace, SearchAndReplaceButton } from '@/components/tiptap-ui/search-and-replace'

import { MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { atLeast, type Item, type Role, type Thread, type User } from '@/lib/api'
import { openChannel } from '@/lib/collab'
import { MAX_FILE_SIZE } from '@/lib/tiptap-utils'
import type { CommentDraft } from './CommentsPanel'
import './doc-view.scss'

type Props = {
  item: Item
  role: Role
  me: User
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onStartComment: (draft: CommentDraft) => void
}

/** Opens the document's live channel; the editor mounts once the first sync has arrived. */
export function DocView(props: Props) {
  const [state, setState] = useState<{ provider: HocuspocusProvider; synced: boolean } | null>(null)

  useEffect(() => {
    const provider = openChannel(`doc.${props.item.id}`, { onSynced: () => setState((s) => (s ? { ...s, synced: true } : s)) })
    setState({ provider, synced: false })
    return () => {
      provider.destroy()
      setState(null)
    }
  }, [props.item.id])

  if (!state?.synced) {
    return (
      <div className="doc-canvas">
        <div className="doc-page space-y-4">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </div>
      </div>
    )
  }
  return <DocEditor {...props} provider={state.provider} />
}

function DocEditor({ item, role, me, threads, activeThreadId, onFocusThread, onStartComment, provider }: Props & { provider: HocuspocusProvider }) {
  const canEdit = atLeast(role, 'edit')
  const canComment = atLeast(role, 'comment')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchButton = useRef<HTMLButtonElement>(null)

  const upload = useMemo(
    () => async (file: File, onProgress?: (e: { progress: number }) => void) => {
      const form = new FormData()
      form.append('file', file)
      onProgress?.({ progress: 30 })
      const res = await fetch(`/api/spaces/${item.space_id}/uploads`, { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Upload failed')
      onProgress?.({ progress: 100 })
      return data.url as string
    },
    [item.space_id],
  )

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: canEdit,
      editorProps: {
        attributes: { autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', 'aria-label': item.title, class: 'simple-editor' },
      },
      extensions: [
        StarterKit.configure({ horizontalRule: false, undoRedo: false, link: { openOnClick: !canEdit, enableClickSelection: true } }),
        HorizontalRule,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Highlight.configure({ multicolor: true }),
        Image,
        Typography,
        Superscript,
        Subscript,
        Selection,
        TableKit.configure({ table: { resizable: canEdit } }),
        FindAndReplace.configure({ searchDebounceMs: 300, injectCSS: false }),
        ImageUploadNode.configure({ accept: 'image/*', maxSize: MAX_FILE_SIZE, limit: 3, upload }),
        CommentMark,
        Collaboration.configure({ document: provider.document }),
        CollaborationCaret.configure({ provider, user: { name: me.name, color: me.color } }),
      ],
    },
    [provider, canEdit],
  )

  // Clicking highlighted text opens its thread.
  useEffect(() => {
    const dom = editor?.view.dom
    if (!dom) return
    const onClick = (e: MouseEvent) => {
      const id = (e.target as HTMLElement).closest('[data-thread-id]')?.getAttribute('data-thread-id')
      if (id) onFocusThread(id)
    }
    dom.addEventListener('click', onClick)
    return () => dom.removeEventListener('click', onClick)
  }, [editor, onFocusThread])

  // Resolved threads lose their highlight; the active one gets a stronger one.
  const highlightCss = useMemo(() => {
    const resolved = threads.filter((t) => t.resolved).map((t) => `.doc-view [data-thread-id="${t.id}"]`)
    const known = new Set(threads.map((t) => t.id))
    return [
      resolved.length ? `${resolved.join(',')}{background:transparent;border-bottom:0;cursor:text}` : '',
      activeThreadId && known.has(activeThreadId) ? `.doc-view [data-thread-id="${activeThreadId}"]{background:rgb(252 211 77 / .75)}` : '',
    ].join('\n')
  }, [threads, activeThreadId])

  // Scroll the active thread's text into view.
  useEffect(() => {
    if (!activeThreadId) return
    editor?.view.dom.querySelector(`[data-thread-id="${activeThreadId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [activeThreadId, editor])

  function startComment() {
    if (!editor) return
    const { from, to } = editor.state.selection
    const quote = editor.state.doc.textBetween(from, to, ' ').trim()
    if (!quote) return
    onStartComment({
      anchor: { kind: 'text', quote: quote.slice(0, 500) },
      onCreated: (thread) => {
        editor.chain().setTextSelection({ from, to }).setMark('comment', { threadId: thread.id }).setTextSelection(to).run()
      },
    })
  }

  return (
    <div className="doc-view flex h-full min-h-0 flex-col">
      <style>{highlightCss}</style>
      <EditorContext.Provider value={{ editor }}>
        {canEdit && (
          <Toolbar className="doc-toolbar">
            <Spacer />
            <ToolbarGroup>
              <UndoRedoButton action="undo" />
              <UndoRedoButton action="redo" />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <HeadingDropdownMenu modal={false} levels={[1, 2, 3, 4]} />
              <ListDropdownMenu modal={false} types={['bulletList', 'orderedList', 'taskList']} />
              <BlockquoteButton />
              <CodeBlockButton />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <MarkButton type="bold" />
              <MarkButton type="italic" />
              <MarkButton type="strike" />
              <MarkButton type="code" />
              <MarkButton type="underline" />
              <ColorHighlightPopover />
              <LinkPopover />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <MarkButton type="superscript" />
              <MarkButton type="subscript" />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <TextAlignButton align="left" />
              <TextAlignButton align="center" />
              <TextAlignButton align="right" />
              <TextAlignButton align="justify" />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <ImageUploadButton />
            </ToolbarGroup>
            <Spacer />
            <ToolbarGroup>
              <SearchAndReplaceButton
                ref={searchButton}
                aria-expanded={searchOpen}
                data-active-state={searchOpen ? 'on' : 'off'}
                onClick={() => setSearchOpen((v) => !v)}
              />
            </ToolbarGroup>
          </Toolbar>
        )}

        <SearchAndReplace
          className="doc-search"
          open={searchOpen}
          onOpen={() => setSearchOpen(true)}
          onClose={() => {
            setSearchOpen(false)
            searchButton.current?.focus()
          }}
          scrollIntoViewOptions={{ block: 'center' }}
        />

        {editor && canComment && (
          <BubbleMenu editor={editor} shouldShow={({ state }) => !state.selection.empty && state.doc.textBetween(state.selection.from, state.selection.to).trim().length > 0}>
            <Button size="sm" variant="outline" className="bg-background shadow-md" onMouseDown={(e) => e.preventDefault()} onClick={startComment}>
              <MessageSquarePlus /> Comment
            </Button>
          </BubbleMenu>
        )}

        <div className="doc-canvas">
          <div className="doc-page">
            <EditorContent editor={editor} role="presentation" className="simple-editor-content" />
          </div>
        </div>
      </EditorContext.Provider>
    </div>
  )
}
