/**
 * A database record's page: the notes and text under its fields, as a Notion page is under its
 * properties. A Tiptap editor (headings, lists, to-dos, quotes, code, links) kept as Markdown, which is
 * what agents read and write too. Saved a moment after typing stops; a change from someone else shows when
 * this editor is not being typed in.
 */
import { useEffect, useRef } from 'react'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'

const SAVE_AFTER = 700

export function RecordPage({ value, editable, onSave }: { value: string; editable: boolean; onSave: (markdown: string) => void }) {
  const saved = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    content: value,
    contentType: 'markdown',
    editorProps: { attributes: { class: 'record-page min-h-40 pb-16 text-[13.5px] leading-relaxed outline-none', 'aria-label': 'Page' } },
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: !editable, autolink: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: editable ? 'Write notes… # heading, - list, [] to-do' : '' }),
      Markdown,
    ],
    onUpdate: ({ editor: e }) => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        timer.current = null
        const md = e.getMarkdown()
        if (md === saved.current) return
        saved.current = md
        onSaveRef.current(md)
      }, SAVE_AFTER)
    },
  })

  // What is typed and not saved yet is saved when the page closes or another record opens.
  useEffect(
    () => () => {
      if (!timer.current || !editor) return
      clearTimeout(timer.current)
      const md = editor.getMarkdown()
      if (md !== saved.current) onSaveRef.current(md)
    },
    [editor],
  )

  // Someone else changed it: shown, unless this editor is being typed in.
  useEffect(() => {
    if (!editor || editor.isFocused || timer.current || value === saved.current) return
    saved.current = value
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
  }, [editor, value])

  useEffect(() => {
    editor?.setEditable(editable)
  }, [editor, editable])

  return <EditorContent editor={editor} />
}
