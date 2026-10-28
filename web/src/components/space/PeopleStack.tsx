import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { AGENT_STATUS_LABEL, type SpaceAgent } from '@/lib/api'
import { initials } from '@/lib/format'
import type { Presence } from '@/hooks/useSpaceChannel'

/** Who is here, as in Google Docs: the people with the space open, then the agents that are around. */
export function PeopleStack({ people, agents, itemTitles }: { people: Presence[]; agents: SpaceAgent[]; itemTitles: Map<string, string> }) {
  const around = agents.filter((a) => a.status !== 'offline')
  if (!people.length && !around.length) return null
  return (
    <AvatarGroup>
      {people.slice(0, 5).map((p) => (
        <Tooltip key={p.user.id}>
          <TooltipTrigger render={<span />}>
            <Avatar className="size-7 ring-2 ring-background">
              <AvatarFallback style={{ background: p.user.color, color: 'white' }} className="text-[11px] font-medium">
                {initials(p.user.name)}
              </AvatarFallback>
            </Avatar>
          </TooltipTrigger>
          <TooltipContent>
            {p.user.name}
            {p.itemId && itemTitles.get(p.itemId) ? ` · on ${itemTitles.get(p.itemId)}` : ''}
          </TooltipContent>
        </Tooltip>
      ))}
      {around.slice(0, 3).map((a) => (
        <Tooltip key={a.id}>
          <TooltipTrigger render={<span className="inline-flex" />}>
            <AgentAvatar status={a.status} ring />
          </TooltipTrigger>
          <TooltipContent>
            {a.name} · {a.owner.name}’s agent · {AGENT_STATUS_LABEL[a.status]}
          </TooltipContent>
        </Tooltip>
      ))}
    </AvatarGroup>
  )
}
