import type { ItemType } from '@/lib/api'

export type Example = { slug: string; title: string; type: ItemType; line: string }
export type Team = { id: string; name: string; blurb: string; examples: Example[] }

/** Each kind of artifact has its own colour on its card. */
export const COLOR: Record<ItemType, string> = {
  sheet: 'text-emerald-700', dashboard: 'text-blue-600', stock: 'text-orange-700', map: 'text-sky-700', invoice: 'text-yellow-700', pdf: 'text-rose-600',
  database: 'text-lime-700', kanban: 'text-purple-600', slides: 'text-amber-700', wiki: 'text-stone-600', page: 'text-cyan-700', design: 'text-fuchsia-700',
  media: 'text-red-600', calendar: 'text-indigo-600', poll: 'text-violet-600', form: 'text-pink-700', timeline: 'text-teal-700', diagram: 'text-green-700',
  code: 'text-slate-600', scene: 'text-blue-900', doc: 'text-red-900', catalog: 'text-orange-900', compare: 'text-emerald-950', weather: 'text-violet-900', report: 'text-blue-800', whiteboard: 'text-yellow-700', workflow: 'text-emerald-800',
}

/** In the All view these follow the dashboard, in this order. */
export const BESIDE_DASHBOARD = ['northwind-peer-stocks', 'northwind-office-map', 'northwind-invoice']

/** One real published page for each kind of artifact, all made through the MCP tools. Northwind is a made-up company. */
export const TEAMS: Team[] = [
  {
    id: 'finance',
    name: 'Finance',
    blurb: 'The model, the board view on it, the invoice and the annual report.',
    examples: [
      { slug: 'northwind-operating-model', title: 'FY2026 operating model', type: 'sheet', line: 'Eight tabs of live formulas and charts, from assumptions to cash.' },
      { slug: 'northwind-cash-dashboard', title: 'Cash and runway dashboard', type: 'dashboard', line: 'The board view, read live from the model.' },
      { slug: 'northwind-annual-report', title: 'Annual Report 2026', type: 'pdf', line: 'An eight-page report to read and comment on.' },
      { slug: 'northwind-invoice', title: 'Client invoice', type: 'invoice', line: 'Numbered, totalled and ready to send.' },
    ],
  },
  {
    id: 'sales',
    name: 'Sales',
    blurb: 'A CRM, the pipeline on top of it, and the kickoff deck.',
    examples: [
      { slug: 'northwind-sales-crm', title: 'Sales CRM', type: 'database', line: '36 companies, 108 contacts and 47 deals, all linked.' },
      { slug: 'northwind-pipeline', title: 'Deal pipeline', type: 'kanban', line: 'The CRM as a board, stage by stage.' },
      { slug: 'northwind-sales-kickoff', title: 'FY2027 sales kickoff', type: 'slides', line: 'A ten-slide deck with charts and tables.' },
    ],
  },
  {
    id: 'marketing',
    name: 'Marketing',
    blurb: 'One product launch, from the hub to the page, the film and the calendar.',
    examples: [
      { slug: 'northwind-launch-hub', title: 'Flow 3.0 launch hub', type: 'wiki', line: 'One page that pulls the whole launch together.' },
      { slug: 'northwind-launch-page', title: 'Flow 3.0 launch page', type: 'page', line: 'A full web page with a working savings calculator.' },
      { slug: 'northwind-launch-design', title: 'Launch campaign design', type: 'design', line: 'Heroes, social posts and phone screens.' },
      { slug: 'northwind-launch-film', title: 'Launch film', type: 'media', line: 'A real film to review, chapter by chapter.' },
      { slug: 'northwind-content-calendar', title: 'Marketing calendar', type: 'calendar', line: 'Every post, webinar and event through 2027.' },
      { slug: 'northwind-hero-poll', title: 'Hero design vote', type: 'poll', line: '64 people pick the launch design.' },
      { slug: 'northwind-beta-form', title: 'Pilot request form', type: 'form', line: 'A form anyone can fill in.' },
    ],
  },
  {
    id: 'product',
    name: 'Product',
    blurb: 'What the team is building, how it fits together, and where it runs.',
    examples: [
      { slug: 'northwind-roadmap', title: 'Product roadmap', type: 'timeline', line: 'Five themes, owners, progress and what waits on what.' },
      { slug: 'northwind-architecture', title: 'System architecture', type: 'diagram', line: 'How an order moves through the product.' },
      { slug: 'northwind-rate-shopping', title: 'Carrier rate shopping', type: 'code', line: 'A tested module with its version history.' },
      { slug: 'northwind-warehouse-3d', title: 'Memphis distribution center', type: 'scene', line: 'A 3D warehouse you can turn and click.' },
    ],
  },
  {
    id: 'research',
    name: 'Research',
    blurb: 'The market, the shortlists, real products and live data.',
    examples: [
      { slug: 'northwind-market-report', title: 'State of Mid-Market Distribution', type: 'doc', line: 'A real document with contents, charts and tables.' },
      { slug: 'northwind-office-kit', title: 'Boston office kit', type: 'catalog', line: '20 real products with prices, photos and ratings.' },
      { slug: 'northwind-chair-compare', title: 'Task chair comparison', type: 'compare', line: 'Four real chairs side by side, with a verdict.' },
      { slug: 'northwind-office-map', title: 'Where we open next', type: 'map', line: 'Eight cities with a pin and a card each.' },
      { slug: 'northwind-peer-stocks', title: 'Peer stock chart', type: 'stock', line: 'Live prices for listed peers.' },
      { slug: 'northwind-site-weather', title: 'Weather at our sites', type: 'weather', line: 'Live forecasts for every site.' },
    ],
  },
]
