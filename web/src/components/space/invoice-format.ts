/** What an invoice page reads that is not drawn: money and days as people read them, the totals, moving a row, and the how-to's memory. */
/** The small grey label over a value. */
export const LABEL = 'text-[11px] text-muted-foreground'

export const money = (n: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
export const longDay = (d: string | number) => new Date(typeof d === 'number' ? d : `${d}T12:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export function totalsOf(d: { lines: Array<{ quantity: number; unit_price: number }>; discount_percent?: number; tax_percent?: number }) {
  const r = (n: number) => Math.round(n * 100) / 100
  const subtotal = r(d.lines.reduce((s, l) => s + l.quantity * l.unit_price, 0))
  const discount = r((subtotal * (d.discount_percent ?? 0)) / 100)
  const tax = r(((subtotal - discount) * (d.tax_percent ?? 0)) / 100)
  return { subtotal, discount, tax, total: r(subtotal - discount + tax) }
}
/** The ids in their new order with one moved a place up (-1) or down (1); null at either end. */
export function moved(list: Array<{ id: string }>, id: string, by: -1 | 1) {
  const ids = list.map((x) => x.id)
  const i = ids.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return null
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  return ids
}

/** Whether this viewer hid a how-to (kept in this browser only). */
export const guideHidden = (key: string) => {
  try {
    return localStorage.getItem(key) === 'hidden'
  } catch {
    return false
  }
}
export const keepGuide = (key: string, shown: boolean) => {
  try {
    localStorage.setItem(key, shown ? 'shown' : 'hidden')
  } catch {
    // Not kept: it shows as before next time.
  }
}
