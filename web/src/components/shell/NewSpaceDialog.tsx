import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, type Space } from '@/lib/api'

export function NewSpaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const title = String(new FormData(e.currentTarget).get('title') ?? '')
    try {
      const space = await api.post<Space>('/spaces', { title })
      await queryClient.invalidateQueries({ queryKey: ['spaces'] })
      onOpenChange(false)
      navigate(`/s/${space.id}`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={create} className="space-y-5">
          <DialogHeader>
            <DialogTitle>New space</DialogTitle>
            <DialogDescription>One link for a piece of work: its spreadsheets, documents, decks, designs and PDFs, the people and agents on it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="new-space-title">Name</Label>
            <Input id="new-space-title" name="title" placeholder="Q4 launch plan" autoFocus required />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Create space</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
