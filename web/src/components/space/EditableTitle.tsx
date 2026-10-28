import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

/** Text that turns into an input on click, for people allowed to rename. */
export function EditableTitle({ value, editable, onSave, className }: {
  value: string
  editable: boolean
  onSave: (next: string) => Promise<void>
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])

  if (!editable || !editing) {
    return (
      <button
        type="button"
        disabled={!editable}
        onClick={() => setEditing(true)}
        className={cn('max-w-[40ch] truncate rounded px-1 text-left enabled:hover:bg-muted', className)}
        title={editable ? 'Rename' : value}
      >
        {value}
      </button>
    )
  }

  const commit = async () => {
    setEditing(false)
    const next = draft.trim()
    if (!next || next === value) return setDraft(value)
    try {
      await onSave(next)
    } catch (err) {
      toast.error((err as Error).message)
      setDraft(value)
    }
  }

  return (
    <input
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          setEditing(false)
        }
      }}
      className={cn('w-[40ch] rounded border bg-background px-1 outline-none focus:ring-2 focus:ring-ring', className)}
    />
  )
}
