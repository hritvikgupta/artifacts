/** What an agent makes for each role in ../list.ts, by area of work (see ./make.ts). */
import type { Work } from './make.ts'
import { BUILT } from './built.ts'
import { FINANCE } from './finance.ts'
import { HEALTH } from './health.ts'
import { LEGAL } from './legal.ts'
import { MARKETING } from './marketing.ts'
import { OPERATIONS } from './operations.ts'
import { PEOPLE } from './people.ts'
import { PUBLIC } from './public.ts'
import { SALES } from './sales.ts'
import { TECHNOLOGY } from './technology.ts'

export type { Ask, Block, Chart, DashboardSample, DocSample, Figure, ReportSample, Sample, SheetSample, SlidesSample, Table, Work } from './make.ts'

export const WORK: Record<string, Work> = { ...FINANCE, ...LEGAL, ...SALES, ...MARKETING, ...OPERATIONS, ...PEOPLE, ...TECHNOLOGY, ...BUILT, ...HEALTH, ...PUBLIC }
