/** The roles, with the titles people search by. The list itself is in ./list.ts. */
import { CATEGORIES, type Category, type Role } from './list.ts'
import TITLES from './titles.json'

export { CATEGORIES, type Category, type Role }

export const ROLES: Array<Role & { category: Category }> = CATEGORIES.flatMap((c) => c.roles.map((role) => ({ ...role, category: c })))

/** Other titles people in each role report, from O*NET (for search). */
export const ALSO_CALLED = TITLES as Record<string, string[]>

/** Roles whose name or a reported title contains every word typed, in list order. */
export function searchRoles(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return ROLES.filter((role) => {
    const text = [role.name, ...(ALSO_CALLED[role.slug] ?? [])].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
