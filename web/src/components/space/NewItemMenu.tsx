import { type ReactElement, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { AppWindow, Box, CalendarDays, Clapperboard, ClipboardList, Code2, Columns3, FileText, GanttChart, Workflow, LayoutDashboard, FileType2, MapPinned, Palette, Presentation, Sheet, ShoppingBag, SquareKanban, Table2, Vote } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { api, type Item } from '@/lib/api'

const TITLES = { sheet: 'Untitled spreadsheet', doc: 'Untitled document', slides: 'Untitled slides', design: 'Untitled design', map: 'Untitled map', compare: 'Untitled comparison', dashboard: 'Untitled dashboard', form: 'Untitled form', diagram: 'Untitled diagram', timeline: 'Untitled timeline', page: 'Untitled page', code: 'Untitled code', database: 'Untitled database', catalog: 'Untitled catalog', kanban: 'Untitled board', poll: 'Untitled poll', calendar: 'Untitled calendar', media: 'Untitled media', scene: 'Untitled 3D scene' } as const

/** The menu that adds a spreadsheet, document, deck, design, map, comparison, dashboard, form, diagram, timeline, database, product catalog, Kanban board, poll, calendar, media, 3D scene or PDF to a space, then opens it. */
export function NewItemMenu({ spaceId, trigger, align = 'start' }: { spaceId: string; trigger: ReactElement; align?: 'start' | 'end' }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const opened = async (item: Item) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['space', spaceId] }),
      queryClient.invalidateQueries({ queryKey: ['spaces'] }),
    ])
    navigate(`/s/${spaceId}/${item.id}`)
  }

  async function create(type: keyof typeof TITLES) {
    try {
      await opened(await api.post<Item>(`/spaces/${spaceId}/items`, { type, title: TITLES[type] }))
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

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} />
        <DropdownMenuContent align={align} className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-xs text-muted-foreground">Add to this space</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuItem onClick={() => create('sheet')}>
            <Sheet className="text-emerald-600" /> Spreadsheet
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('doc')}>
            <FileText className="text-blue-600" /> Document
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('slides')}>
            <Presentation className="text-orange-600" /> Slides
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('design')}>
            <Palette className="text-fuchsia-600" /> Design
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('map')}>
            <MapPinned className="text-sky-600" /> Map
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('compare')}>
            <Columns3 className="text-indigo-600" /> Comparison
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('dashboard')}>
            <LayoutDashboard className="text-teal-600" /> Dashboard
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('form')}>
            <ClipboardList className="text-violet-600" /> Form
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('diagram')}>
            <Workflow className="text-cyan-600" /> Diagram
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('timeline')}>
            <GanttChart className="text-pink-600" /> Timeline
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('database')}>
            <Table2 className="text-lime-600" /> Database
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('catalog')}>
            <ShoppingBag className="text-orange-500" /> Product catalog
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('kanban')}>
            <SquareKanban className="text-purple-600" /> Kanban
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('poll')}>
            <Vote className="text-violet-500" /> Poll
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('calendar')}>
            <CalendarDays className="text-red-500" /> Calendar
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('media')}>
            <Clapperboard className="text-red-500" /> Video, audio or picture
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('scene')}>
            <Box className="text-sky-500" /> 3D scene
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('page')}>
            <AppWindow className="text-amber-600" /> Page
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => create('code')}>
            <Code2 className="text-slate-600" /> Code
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => fileInput.current?.click()}>
            <FileType2 className="text-rose-600" /> Upload PDF…
          </DropdownMenuItem>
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
