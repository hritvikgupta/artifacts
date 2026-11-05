/** Everything under /api, one file per area. */
import { Hono } from 'hono'
import { auth } from './auth.ts'
import { brands } from './brands.ts'
import { chat } from './chat.ts'
import { codeRoutes } from './code.ts'
import { designs } from './designs.ts'
import { docs } from './docs.ts'
import { items } from './items.ts'
import { publicRoutes } from './public.ts'
import { sheetRoutes } from './sheets.ts'
import { slideRoutes } from './slides.ts'
import { spaces } from './spaces.ts'
import { threads } from './threads.ts'
import { uploads } from './uploads.ts'
import { weatherRoutes } from './weather.ts'
import { stockRoutes } from './stocks.ts'
import { proposalRoutes } from './proposals.ts'

export const api = new Hono()
for (const routes of [auth, spaces, items, uploads, docs, sheetRoutes, slideRoutes, designs, codeRoutes, threads, chat, brands, weatherRoutes, stockRoutes, proposalRoutes, publicRoutes]) api.route('/', routes)
