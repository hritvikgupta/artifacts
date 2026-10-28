import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { type ApiKey, api, atLeast, ROLE_LABEL, type Role, SHARE_ROLES, type SpaceSummary } from '@/lib/api'

/**
 * The spaces one agent key works in: each of the person's spaces, with the key's role there or Add.
 * The key's agent sees only these (what list_spaces returns); the same as adding it from a space's Share.
 */
export function KeySpaces({ agent, spaces }: { agent: ApiKey; spaces: SpaceSummary[] }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const roles = new Map(agent.spaces.map((s) => [s.space_id, s.role]))
  const run = async (spaceId: string, call: () => Promise<unknown>) => {
    setBusy(spaceId)
    try {
      await call()
      await queryClient.invalidateQueries({ queryKey: ['keys'] })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => setOpen(true)}>
        Spaces <span className="text-muted-foreground tabular-nums">{agent.spaces.length}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Spaces for {agent.name}</DialogTitle>
            <DialogDescription>This key sees and works only in the spaces added here, with the access you give it.</DialogDescription>
          </DialogHeader>
          <ul className="-mx-1 max-h-96 space-y-0.5 overflow-y-auto">
            {spaces.map((s) => {
              const role = roles.get(s.id)
              return (
                <li key={s.id} className="flex items-center gap-2.5 rounded-md px-1 py-1.5">
                  <SpaceMark space={s} />
                  <span className="min-w-0 flex-1 truncate text-sm">{s.title}</span>
                  {role ? (
                    <Select
                      value={role}
                      disabled={busy === s.id}
                      onValueChange={(v) => run(s.id, () => api.patch(`/spaces/${s.id}/agents/${agent.id}`, { role: v }))}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue>{(v: Role | 'remove') => (v === 'remove' ? 'Remove' : ROLE_LABEL[v])}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {SHARE_ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}
                        <SelectItem value="remove" className="text-destructive">Remove</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : atLeast(s.role, 'edit') ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === s.id}
                      onClick={() => run(s.id, () => api.post(`/spaces/${s.id}/agents`, { agent_id: agent.id, role: 'edit' }))}
                    >
                      Add
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Needs edit access</span>
                  )}
                </li>
              )
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
