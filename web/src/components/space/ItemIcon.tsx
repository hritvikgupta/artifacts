import { AppWindow, BookOpenText, FileChartColumn, Box, CalendarDays, ChartCandlestick, CloudSun, Clapperboard, ClipboardList, Code2, Columns3, FileText, ReceiptText, GanttChart, Workflow, LayoutDashboard, FileType2, MapPinned, Palette, Presentation, Sheet, ShoppingBag, SquareKanban, Table2, Vote } from 'lucide-react'
import type { ItemType } from '@/lib/api'
import { cn } from '@/lib/utils'

const ICONS = {
  sheet: { Icon: Sheet, className: 'text-emerald-600' },
  doc: { Icon: FileText, className: 'text-blue-600' },
  pdf: { Icon: FileType2, className: 'text-rose-600' },
  slides: { Icon: Presentation, className: 'text-orange-600' },
  design: { Icon: Palette, className: 'text-fuchsia-600' },
  map: { Icon: MapPinned, className: 'text-sky-600' },
  compare: { Icon: Columns3, className: 'text-indigo-600' },
  dashboard: { Icon: LayoutDashboard, className: 'text-teal-600' },
  form: { Icon: ClipboardList, className: 'text-violet-600' },
  diagram: { Icon: Workflow, className: 'text-cyan-600' },
  timeline: { Icon: GanttChart, className: 'text-pink-600' },
  code: { Icon: Code2, className: 'text-slate-600' },
  page: { Icon: AppWindow, className: 'text-amber-600' },
  database: { Icon: Table2, className: 'text-lime-600' },
  catalog: { Icon: ShoppingBag, className: 'text-orange-500' },
  kanban: { Icon: SquareKanban, className: 'text-purple-600' },
  poll: { Icon: Vote, className: 'text-violet-500' },
  calendar: { Icon: CalendarDays, className: 'text-red-500' },
  invoice: { Icon: ReceiptText, className: 'text-teal-600' },
  media: { Icon: Clapperboard, className: 'text-red-500' },
  scene: { Icon: Box, className: 'text-sky-500' },
  weather: { Icon: CloudSun, className: 'text-amber-500' },
  stock: { Icon: ChartCandlestick, className: 'text-green-600' },
  wiki: { Icon: BookOpenText, className: 'text-stone-600' },
  report: { Icon: FileChartColumn, className: 'text-blue-700' },
} as const

export const TYPE_LABEL: Record<ItemType, string> = { sheet: 'Spreadsheet', doc: 'Document', pdf: 'PDF', slides: 'Slides', design: 'Design', map: 'Map', compare: 'Comparison', dashboard: 'Dashboard', form: 'Form', diagram: 'Diagram', timeline: 'Timeline', code: 'Code', page: 'Page', database: 'Database', catalog: 'Product catalog', kanban: 'Kanban', poll: 'Poll', calendar: 'Calendar', media: 'Media', scene: '3D scene', weather: 'Weather map', stock: 'Stock chart', invoice: 'Invoice', wiki: 'Wiki', report: 'Report' }

export function ItemIcon({ type, className }: { type: ItemType; className?: string }) {
  const { Icon, className: color } = ICONS[type]
  return <Icon className={cn('size-4 shrink-0', color, className)} />
}
