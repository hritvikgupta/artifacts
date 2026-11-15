import { type ReactElement, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, type Item } from '@/lib/api'
import { ItemIcon, TYPE_LABEL } from './ItemIcon'

const TITLES = { workflow: 'Untitled workflow', sheet: 'Untitled spreadsheet', doc: 'Untitled document', slides: 'Untitled slides', design: 'Untitled design', map: 'Untitled map', compare: 'Untitled comparison', dashboard: 'Untitled dashboard', form: 'Untitled form', diagram: 'Untitled diagram', timeline: 'Untitled timeline', page: 'Untitled page', code: 'Untitled code', database: 'Untitled database', catalog: 'Untitled catalog', kanban: 'Untitled board', poll: 'Untitled poll', calendar: 'Untitled calendar', media: 'Untitled media', scene: 'Untitled 3D scene', weather: 'Untitled weather map', stock: 'Untitled stock chart', invoice: 'Untitled invoice', wiki: 'Untitled page', report: 'Untitled report', whiteboard: 'Untitled whiteboard' } as const
/** A working page made as a prototype or a website: the agent designs it with OpenDesign's templates for that kind. */
const DESIGNED = { prototype: 'Untitled prototype', website: 'Untitled website' } as const
type Kind = keyof typeof TITLES | keyof typeof DESIGNED | 'pdf'

/** The kinds, a tab each group, so the menu fits on a screen. */
const GROUPS: Array<{ id: string; label: string; kinds: Kind[] }> = [
  { id: 'office', label: 'Office', kinds: ['sheet', 'doc', 'wiki', 'report', 'slides', 'invoice', 'form', 'poll', 'pdf'] },
  { id: 'daily', label: 'Daily use', kinds: ['calendar', 'kanban', 'database', 'timeline', 'compare', 'catalog'] },
  { id: 'visual', label: 'Visual', kinds: ['whiteboard', 'design', 'diagram', 'dashboard', 'stock', 'media', 'scene'] },
  { id: 'maps', label: 'Maps', kinds: ['map', 'weather'] },
  { id: 'build', label: 'Build', kinds: ['workflow', 'prototype', 'website', 'page', 'code'] },
]
const LABEL: Partial<Record<Kind, string>> = { media: 'Video, audio or picture', pdf: 'Upload PDF…', prototype: 'Prototype', website: 'Website' }

const TAB_KEY = 'artifacts:new-item-tab'
const lastTab = () => {
  try {
    const id = localStorage.getItem(TAB_KEY)
    return GROUPS.some((g) => g.id === id) ? id! : GROUPS[0].id
  } catch {
    return GROUPS[0].id
  }
}

/** The menu that adds an item of any kind to a space (its kinds in tabs), or uploads a PDF, then opens it. */
export function NewItemMenu({ spaceId, trigger, align = 'start' }: { spaceId: string; trigger: ReactElement; align?: 'start' | 'end' }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [tab, setTab] = useState(lastTab)

  const opened = async (item: Item) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['space', spaceId] }),
      queryClient.invalidateQueries({ queryKey: ['spaces'] }),
    ])
    navigate(`/s/${spaceId}/${item.id}`)
  }

  async function create(kind: keyof typeof TITLES | keyof typeof DESIGNED) {
    try {
      const body = kind === 'prototype' || kind === 'website' ? { type: 'page', title: DESIGNED[kind], design_kind: kind } : { type: kind, title: TITLES[kind] }
      await opened(await api.post<Item>(`/spaces/${spaceId}/items`, body))
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function uploadPdf(file: File) {
    const form = new FormData()
    form.append('file', file)
    const id = toast.loading(`Uploading ${file.name}…`)
    try {
      const item = await api.post<Item>(`/spaces/${spaceId}/pdf`, form)
      toast.success('PDF added', { id })
      await opened(item)
    } catch (err) {
      toast.error((err as Error).message, { id })
    }
  }

  const chooseTab = (id: string) => {
    setTab(id)
    try {
      localStorage.setItem(TAB_KEY, id)
    } catch {
      // Not kept: the menu opens on Office next time.
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} />
        <DropdownMenuContent align={align} className="w-80">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-xs text-muted-foreground">Add to this space</DropdownMenuLabel>
          </DropdownMenuGroup>
          <Tabs value={tab} onValueChange={(v) => chooseTab(String(v))} className="px-1 pb-1">
            <TabsList className="w-full">
              {GROUPS.map((g) => (
                <TabsTrigger key={g.id} value={g.id} className="text-xs">
                  {g.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {GROUPS.find((g) => g.id === tab)!.kinds.map((kind) => (
            <DropdownMenuItem key={kind} onClick={() => (kind === 'pdf' ? fileInput.current?.click() : create(kind))}>
              <ItemIcon type={kind === 'prototype' || kind === 'website' ? 'page' : kind} /> {LABEL[kind] ?? TYPE_LABEL[kind as keyof typeof TYPE_LABEL]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) uploadPdf(f)
          e.target.value = ''
        }}
      />
    </>
  )
}
