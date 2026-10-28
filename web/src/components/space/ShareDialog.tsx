import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Link2, Lock, Plus, RefreshCw, Users } from 'lucide-react'
import { toast } from 'sonner'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TYPE_LABEL } from '@/components/space/ItemIcon'
import { AGENT_KIND_LABEL, AGENT_STATUS_LABEL, type ApiKey, api, atLeast, type Item, type ItemShare, type Member, ROLE_LABEL, type Role, SHARE_ROLES, type SpaceDetail } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Copies a link, and says so for a moment. */
export function CopyLinkButton({ url, className }: { url: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      size="sm"
      variant="outline"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <Check /> : <Link2 />}
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  )
}

/** A role picker, the same width everywhere so the column lines up; its list opens below it. */
function RoleSelect({ value, onChange, remove, label }: { value: Role; onChange: (r: Role | 'remove') => void; remove?: boolean; label: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Role | 'remove')}>
      <SelectTrigger size="sm" aria-label={label} className="w-[8.5rem] shrink-0 justify-between">
        <SelectValue>{(v: Role) => ROLE_LABEL[v]}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false} className="min-w-[8.5rem]">
        {SHARE_ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}
        {remove && <SelectItem value="remove" className="text-destructive">Remove</SelectItem>}
      </SelectContent>
    </Select>
  )
}

/** A row of the dialog: a picture, two lines, and what is set on the right. */
export function Row({ icon, title, detail, children }: { icon: ReactNode; title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <div className="shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{title}</div>
        {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
      </div>
      {children}
    </div>
  )
}

export const RoundIcon = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('grid size-8 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-4', className)}>{children}</span>
)

function PersonRow({ person, role, onRole }: { person: Pick<Member, 'id' | 'name' | 'email' | 'color'>; role: Role; onRole?: (r: Role | 'remove') => void }) {
  return (
    <Row
      icon={
        <Avatar className="size-8">
          <AvatarFallback style={{ background: person.color, color: 'white' }} className="text-[11px] font-medium">{initials(person.name)}</AvatarFallback>
        </Avatar>
      }
      title={person.name}
      detail={person.email}
    >
      {onRole && role !== 'owner' ? (
        <RoleSelect value={role} onChange={onRole} remove label={`${person.name}’s access`} />
      ) : (
        <span className="w-[8.5rem] shrink-0 pr-2.5 text-right text-[13px] text-muted-foreground">{ROLE_LABEL[role]}</span>
      )}
    </Row>
  )
}

export const Section = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <section className="space-y-1">
    <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
    {children}
  </section>
)

/**
 * Share: the item open (its own link gives that item only, not the rest of the space) or the whole
 * space (its link makes people members). People given only an item choose nothing: they can pass on
 * its plain address, which opens for those who already have it.
 */
export function ShareDialog({ detail, item, open, onOpenChange }: { detail: SpaceDetail; item: Item | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const guest = !!detail.guest
  const [scope, setScope] = useState<'item' | 'space'>(item ? 'item' : 'space')
  // Each time it opens, it starts at the item open.
  useEffect(() => {
    if (open) setScope(item ? 'item' : 'space')
  }, [open, item])
  const shown = item && (scope === 'item' || guest) ? 'item' : 'space'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[30rem]">
        <div className="shrink-0 px-5 pt-4 pr-12 pb-3">
          <DialogTitle className="text-[15px] font-semibold">Share</DialogTitle>
          <DialogDescription className="mt-1 truncate text-[13px]">{shown === 'item' && item ? item.title : detail.space.title}</DialogDescription>
        </div>
        {item && !guest && (
          <Tabs value={shown} onValueChange={(v) => setScope(v as 'item' | 'space')} className="shrink-0 border-b px-5">
            <TabsList variant="line" className="h-9 gap-4 p-0">
              <TabsTrigger value="item" className="flex-none px-0">This {TYPE_LABEL[item.type].toLowerCase()}</TabsTrigger>
              <TabsTrigger value="space" className="flex-none px-0">Whole space</TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        {shown === 'item' && item ? <ItemSharing detail={detail} item={item} open={open} /> : <SpaceSharing detail={detail} open={open} onOpenChange={onOpenChange} />}
      </DialogContent>
    </Dialog>
  )
}

/** The dialog's body (scrolls) and its footer: Copy link, Reset link for the owner, Done. */
function Body({ children, url, onReset }: { children: ReactNode; url: string; onReset?: () => void }) {
  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">{children}</div>
      <div className="flex shrink-0 items-center gap-2 border-t bg-muted/40 px-5 py-3">
        <CopyLinkButton url={url} />
        {onReset && (
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={onReset}>
            <RefreshCw /> Reset link
          </Button>
        )}
        <DialogClose render={<Button size="sm" className="ml-auto" />}>Done</DialogClose>
      </div>
    </>
  )
}

function ItemSharing({ detail, item, open }: { detail: SpaceDetail; item: Item; open: boolean }) {
  const queryClient = useQueryClient()
  const isOwner = detail.role === 'owner'
  const noun = TYPE_LABEL[item.type].toLowerCase()
  const share = useQuery({ queryKey: ['item-share', item.id], queryFn: () => api.get<ItemShare>(`/items/${item.id}/share`), enabled: open && isOwner })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['item-share', item.id] })
  const run = (fn: () => Promise<unknown>) => fn().then(refresh).catch((err) => toast.error((err as Error).message))
  const base = `${location.origin}/s/${detail.space.id}/${item.id}`
  const url = isOwner && share.data ? `${base}?invite=${share.data.token}` : base
  const people = share.data?.members ?? []
  return (
    <Body
      url={url}
      onReset={isOwner && share.data ? () => run(async () => { await api.post(`/items/${item.id}/share/reset`); toast.success('New link made. The old one no longer opens it.') }) : undefined}
    >
      <Section title="General access">
        {isOwner ? (
          <Row icon={<RoundIcon><Link2 /></RoundIcon>} title="Anyone with the link" detail={`Signs in and gets only this ${noun}.`}>
            {share.data && <RoleSelect value={share.data.role} onChange={(r) => run(() => api.patch(`/items/${item.id}/share`, { share_role: r }))} label="Access through the link" />}
          </Row>
        ) : (
          <Row icon={<RoundIcon><Lock /></RoundIcon>} title="Only people who have it" detail={`The space’s owner can share this ${noun} with others.`} />
        )}
      </Section>
      {isOwner && (
        <Section title={<>People with only this {noun} <span className="tabular-nums">· {people.length}</span></>}>
          {people.length ? (
            people.map((p) => <PersonRow key={p.id} person={p} role={p.role} onRole={(r) => run(() => api.patch(`/items/${item.id}/members/${p.id}`, { role: r }))} />)
          ) : (
            <p className="py-1 text-[13px] text-muted-foreground">Nobody yet. They appear here once they open the link and sign in.</p>
          )}
          <Row
            icon={<RoundIcon><Users /></RoundIcon>}
            title={`The space’s ${detail.members.length === 1 ? 'member' : `${detail.members.length} members`} and agents`}
            detail="They have it through the space."
          />
        </Section>
      )}
    </Body>
  )
}

function SpaceSharing({ detail, open, onOpenChange }: { detail: SpaceDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient()
  const { space, role, members, agents } = detail
  const me = useMe().data!
  const canEdit = atLeast(role, 'edit')
  const myAgents = useQuery({ queryKey: ['keys'], queryFn: () => api.get<ApiKey[]>('/keys'), enabled: open && canEdit })
  const addable = (myAgents.data ?? []).filter((k) => !agents.some((a) => a.id === k.id))
  const [adding, setAdding] = useState<{ agent: string; role: Role }>({ agent: '', role: 'edit' })
  const isOwner = role === 'owner'
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['space', space.id] })
  const inviteUrl = space.share_token ? `${location.origin}/s/${space.id}?invite=${space.share_token}` : `${location.origin}/s/${space.id}`
  const run = (fn: () => Promise<unknown>) => fn().then(refresh).catch((err) => toast.error((err as Error).message))

  return (
    <Body url={inviteUrl} onReset={isOwner ? () => run(async () => { await api.post(`/spaces/${space.id}/share/reset`); toast.success('New link made. The old one no longer opens the space.') }) : undefined}>
      <Section title="General access">
        {isOwner ? (
          <Row icon={<RoundIcon><Link2 /></RoundIcon>} title="Anyone with the link" detail="Signs in and joins the space.">
            <RoleSelect value={space.share_role} onChange={(r) => run(() => api.patch(`/spaces/${space.id}`, { share_role: r }))} label="Access through the link" />
          </Row>
        ) : (
          <Row icon={<RoundIcon><Lock /></RoundIcon>} title="Only people in this space" detail="The space’s owner can invite others." />
        )}
      </Section>

      <Section title={<>Members <span className="tabular-nums">· {members.length}</span></>}>
        {members.map((m) => (
          <PersonRow key={m.id} person={m} role={m.role} onRole={isOwner ? (r) => run(() => api.patch(`/spaces/${space.id}/members/${m.id}`, { role: r })) : undefined} />
        ))}
      </Section>

      {/* The space's agents are for the people who can edit it. */}
      {canEdit && (
      <Section title={<>Agents <span className="tabular-nums">· {agents.length}</span></>}>
        {agents.map((a) => {
          // The built-in agent is in every space and works with each person's own access: nothing to set.
          const builtIn = a.kind === 'artifact'
          const manage = !builtIn && (isOwner || a.owner.id === me.id)
          return (
            <Row
              key={a.id}
              icon={<AgentAvatar status={a.status} className="size-8" />}
              title={a.name}
              detail={builtIn ? 'Artifacts agent · works with each person’s own access' : `${a.owner.id === me.id ? 'Your' : `${a.owner.name}’s`} ${AGENT_KIND_LABEL[a.kind]} · ${AGENT_STATUS_LABEL[a.status]}`}
            >
              {manage ? (
                <RoleSelect value={a.role} onChange={(v) => run(() => api.patch(`/spaces/${space.id}/agents/${a.id}`, { role: v }))} remove label={`${a.name}’s access`} />
              ) : (
                <span className="w-[8.5rem] shrink-0 pr-2.5 text-right text-[13px] text-muted-foreground">{builtIn ? 'Built in' : ROLE_LABEL[a.role]}</span>
              )}
            </Row>
          )
        })}
        {canEdit &&
          (addable.length ? (
            <div className="flex items-center gap-2 pt-1">
              <Select value={adding.agent || null} onValueChange={(v) => setAdding((x) => ({ ...x, agent: String(v) }))}>
                <SelectTrigger size="sm" className="min-w-0 flex-1" aria-label="Agent to add">
                  <SelectValue placeholder="Add one of your agents…">{(v: string) => addable.find((k) => k.id === v)?.name ?? 'Add one of your agents…'}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {addable.map((k) => (
                    <SelectItem key={k.id} value={k.id}>
                      {k.name} <span className="text-muted-foreground">· {AGENT_KIND_LABEL[k.kind]}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {adding.agent && <RoleSelect value={adding.role} onChange={(v) => v !== 'remove' && setAdding((x) => ({ ...x, role: v }))} label="Access for the agent" />}
              <Button
                size="sm"
                disabled={!adding.agent}
                onClick={() =>
                  run(async () => {
                    await api.post(`/spaces/${space.id}/agents`, { agent_id: adding.agent, role: adding.role })
                    setAdding({ agent: '', role: 'edit' })
                  })
                }
              >
                <Plus /> Add
              </Button>
            </div>
          ) : (
            <p className="py-1 text-[13px] text-muted-foreground">
              {myAgents.data?.length ? 'All your agents are in this space. ' : 'You have no agents yet. '}
              <Link to="/settings#agents" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => onOpenChange(false)}>
                {myAgents.data?.length ? 'Manage agents' : 'Make an agent key'}
              </Link>
            </p>
          ))}
      </Section>
      )}
    </Body>
  )
}
