/** Adds a link to a web page where the cursor is. */
import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { safeAddress } from '@shared/wiki-blocks'

/** "example.com" means https://example.com. */
const withScheme = (address: string) => (/^[a-z][a-z0-9+.-]*:/i.test(address) || address.startsWith('/') ? address : `https://${address}`)

export function LinkDialog({ onAdd, onClose }: { onAdd: (url: string, text: string) => void; onClose: () => void }) {
  const [address, setAddress] = useState('')
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)

  const add = (e: FormEvent) => {
    e.preventDefault()
    const url = withScheme(address.trim())
    if (!address.trim() || !safeAddress(url)) return setWrong(true)
    onAdd(url, text.trim())
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add a link</DialogTitle>
          <DialogDescription className="sr-only">A link to a web page, added where the cursor is.</DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="wiki-link-address">Address</Label>
            <Input id="wiki-link-address" autoFocus placeholder="https://" value={address} aria-invalid={wrong} onChange={(e) => (setAddress(e.target.value), setWrong(false))} />
            {wrong && <p className="text-xs text-destructive">Enter a web address, such as https://example.com</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wiki-link-text">Text</Label>
            <Input id="wiki-link-text" placeholder="The address itself" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit">Add link</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
