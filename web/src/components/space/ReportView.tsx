import type { CodeViewProps } from './CodeView'
import { PageView } from './PageView'

/**
 * A report: a page of HTML, CSS and JavaScript that shows the space's live data. It runs like a working page
 * (Report), its files are a live code item (Code), and its sources — the sheets, tables and items it reads —
 * are listed with what they give the page now (Data).
 */
export function ReportView(props: CodeViewProps) {
  return <PageView {...props} report />
}
