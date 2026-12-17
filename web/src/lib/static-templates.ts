import { COMPUTER_DEFAULT, handlesOf, outputsOf, refName } from '@shared/workflow-blocks'
import type { BlockState } from '@shared/workflow-blocks'
import type { WorkflowView } from '@/lib/api'

type RawTemplate = {
  slug: string
  title: string
  description: string
  area: string
  roles: string[]
  apps: string[]
  workflow: {
    description?: string
    blocks: Record<string, BlockState>
    edges: unknown[]
    variables?: Record<string, unknown>
    computer?: unknown
  }
  items: Array<{ id: string; type: 'database'; title: string }>
}

const modules = import.meta.glob('../../../server/src/templates/library/*.json', { eager: true }) as Record<string, { default: RawTemplate }>
const TEMPLATES = Object.values(modules).map((module) => module.default).sort((a, b) => a.title.localeCompare(b.title))

export function staticTemplateCards() {
  return TEMPLATES.map((template) => {
    const blocks = Object.values(template.workflow.blocks)
    return {
      slug: template.slug,
      title: template.title,
      description: template.description,
      area: template.area,
      roles: template.roles,
      apps: template.apps,
      steps: blocks.filter((block) => block.type !== 'note').length,
      items: template.items.map((item) => ({ type: item.type, title: item.title })),
    }
  })
}

export function staticTemplatePreview(slug: string): WorkflowView | null {
  const template = TEMPLATES.find((item) => item.slug === slug)
  if (!template) return null
  const card = staticTemplateCards().find((item) => item.slug === slug)!
  const d = template.workflow
  return {
    ...card,
    computer: () => d.computer ?? COMPUTER_DEFAULT,
    vm: { provider: null, running: [] },
    description: d.description ?? template.description,
    blocks: Object.fromEntries(Object.entries(d.blocks).map(([id, block]) => [
      id, { ...block, reference: refName(block.name ?? ''), outputs: outputsOf(block), handles: handlesOf(block) },
    ])),
    edges: d.edges,
    variables: d.variables ?? {},
    workflows: [],
    skills: [],
    items: template.items.map((item) => ({ id: item.id, title: item.title, type: item.type })),
    schedule: null,
    webhooks: {},
    appTriggers: {},
    runs: [],
  } as unknown as WorkflowView
}
