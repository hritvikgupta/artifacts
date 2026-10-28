/** A form's responses sheet: made the first time it is asked for, then kept up to date with each response. */
import type { Actor } from '../auth.ts'
import { createSheetItem } from '../items.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'
import { formData, writeSheet } from './form.ts'

export async function linkSheet(item: Item, actor: Actor) {
  let data = formData(item)
  const existing = data.sheet ? getItem(data.sheet) : null
  if (!existing || existing.type !== 'sheet') {
    const sheet = await createSheetItem(item.space_id, actor, `${item.title} responses`, [{ name: 'Responses', rows: [] }])
    data = { ...data, sheet: sheet.id, sheet_rows: 0 }
    setItemData(item.id, { ...data })
  }
  return writeSheet({ ...item, data: data as unknown as Record<string, unknown> }, data)
}
