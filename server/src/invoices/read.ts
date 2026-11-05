/** An invoice as the page and agents read it: its terms, totals, status and payment, its space's list, and what to fix. */
import type { Item } from '../spaces.ts'
import { invoiceData, paymentOf, statusOf, today, totals } from './invoice.ts'
import { listPlace } from './list.ts'

export function resolveInvoice(item: Item) {
  const data = invoiceData(item)
  const payment = paymentOf(item.id)
  return { data, totals: totals(data), status: statusOf(item), overdue: !payment && data.due < today(), payment, list: listPlace(item.space_id) }
}

/** What to fix before it goes to the client. `pub`: whether it is published, and whether it changed since. */
export function invoiceChecks(item: Item, pub: { published: boolean; changed?: boolean }): string[] {
  const { data, totals: sum, payment, list } = resolveInvoice(item)
  const out: string[] = []
  if (!data.from.company) out.push('No sender: give from.company (your company), and from.email for questions.')
  if (!data.client.company) out.push('No client: give client.company (and contact, email, address).')
  if (!data.lines.length) out.push('No price lines: add_lines, or the total is 0.')
  else if (sum.total === 0) out.push('The total is 0: check the quantities and unit prices.')
  if (!data.payment) out.push('No payment details: give payment (how to pay: bank, account, reference), or the client cannot pay.')
  if (!payment && data.due < today()) out.push(`It is overdue since ${data.due}.`)
  if (list?.problem) out.push(`The invoice list: ${list.problem}`)
  if (!payment) {
    if (!pub.published) out.push('Not published yet: the client reads it on its published page. When the person asks, publish it (publish_item) and give them the link to send.')
    else if (pub.changed) out.push('Changed since it was published: the client still sees the published version. When the person asks, publish the changes (publish_item).')
  }
  return out
}
