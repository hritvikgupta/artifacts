import { kindDocsPathOf } from '../../../shared/site.ts'
import type { ItemType } from './api.ts'

/**
 * What each kind of artifact is called. Plain data, so the site's build scripts (the pricing page's
 * Markdown, llms.txt) read the same names and count as the app.
 */
export const TYPE_LABEL: Record<ItemType, string> = { sheet: 'Spreadsheet', doc: 'Document', pdf: 'PDF', slides: 'Slides', design: 'Design', map: 'Map', compare: 'Comparison', dashboard: 'Dashboard', form: 'Form', diagram: 'Diagram', timeline: 'Timeline', code: 'Code', page: 'Page', database: 'Database', catalog: 'Product catalog', kanban: 'Kanban', poll: 'Poll', calendar: 'Calendar', media: 'Media', scene: '3D scene', weather: 'Weather map', stock: 'Stock chart', invoice: 'Invoice', wiki: 'Wiki', report: 'Report', whiteboard: 'Whiteboard', workflow: 'Workflow' }

/** The docs page on one kind of artifact (web/scripts/docs.mjs makes one per kind, at its label's slug). */
export const kindDocsPath = (type: ItemType) => kindDocsPathOf(TYPE_LABEL[type])
