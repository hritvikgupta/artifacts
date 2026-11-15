/**
 * The workflow panel's forms, read from and written back to what a workflow stores. People fill in
 * rows; the block keeps the same value as before (a Condition's expression, an Agent's JSON Schema),
 * which the server, the MCP tools and agents read and write as they always did. A stored value the
 * rows cannot show exactly (an expression or schema an agent wrote by hand) is reported as such, and
 * the panel shows it as it is instead of changing it.
 */

/** A tag as the server reads one (shared/workflow-blocks REF): <blockname.path>. */
export const TAG = String.raw`<[a-zA-Z0-9_][a-zA-Z0-9_ -]*(?:\.[a-zA-Z0-9_-]+|\[\d+\])*>`
const STR = String.raw`"(?:[^"\\]|\\.)*"`
// No leading zero: 02134 is text (a zip code), not a number.
const NUM = String.raw`-?(?:0|[1-9]\d*)(?:\.\d+)?`
const LIT = `(?:${TAG}|${STR}|${NUM}|true|false|null)`
const ONE_TAG = new RegExp(`^${TAG}$`)
const ONE_NUM = new RegExp(`^${NUM}$`)

// ---- Condition: rules ----

export type RuleOp = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'notContains' | 'empty' | 'notEmpty' | 'isTrue' | 'isFalse'
/** One test: a value from an earlier block (its tag), how it is compared, and what with (text, a number, or another value). */
export type Rule = { left: string; op: RuleOp; right: string }
export type Rules = { join: 'and' | 'or'; rules: Rule[] }

/** The comparisons, in words; `right` when it compares with something. */
export const OPS: Array<{ id: RuleOp; label: string; right: boolean }> = [
  { id: 'eq', label: 'is', right: true },
  { id: 'ne', label: 'is not', right: true },
  { id: 'gt', label: 'is greater than', right: true },
  { id: 'gte', label: 'is at least', right: true },
  { id: 'lt', label: 'is less than', right: true },
  { id: 'lte', label: 'is at most', right: true },
  { id: 'contains', label: 'contains', right: true },
  { id: 'notContains', label: 'does not contain', right: true },
  { id: 'empty', label: 'is empty', right: false },
  { id: 'notEmpty', label: 'is not empty', right: false },
  { id: 'isTrue', label: 'is true', right: false },
  { id: 'isFalse', label: 'is false', right: false },
]
/** The comparisons that make sense for a value of each type (the rest are still offered for a value of unknown type). */
export function opsFor(type: string | undefined): RuleOp[] {
  if (type === 'number') return ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'empty', 'notEmpty']
  if (type === 'boolean') return ['isTrue', 'isFalse']
  if (type === 'string') return ['eq', 'ne', 'contains', 'notContains', 'empty', 'notEmpty']
  if (type === 'array' || type === 'json' || type === 'object' || type === 'file[]') return ['contains', 'notContains', 'empty', 'notEmpty', 'eq', 'ne']
  return OPS.map((o) => o.id)
}
export const defaultOp = (type: string | undefined): RuleOp => opsFor(type)[0]

const CMP = { eq: '==', ne: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const
const CMP_OP = Object.fromEntries(Object.entries(CMP).map(([k, v]) => [v, k])) as Record<string, RuleOp>

/** What is compared with, as code: a value (its tag), a number, true or false, or else text. */
export function literal(right: string): string {
  const t = right.trim()
  if (ONE_TAG.test(t) || ONE_NUM.test(t) || t === 'true' || t === 'false') return t
  return JSON.stringify(right)
}
function unliteral(code: string): string {
  return code.startsWith('"') ? (JSON.parse(code) as string) : code
}

function ruleCode(r: Rule): string {
  const l = r.left
  switch (r.op) {
    case 'contains':
      return `String(${l}).toLowerCase().includes(String(${literal(r.right)}).toLowerCase())`
    case 'notContains':
      return `!String(${l}).toLowerCase().includes(String(${literal(r.right)}).toLowerCase())`
    case 'empty':
      return `String(${l} ?? "").trim() === ""`
    case 'notEmpty':
      return `String(${l} ?? "").trim() !== ""`
    case 'isTrue':
      return `${l} === true`
    case 'isFalse':
      return `${l} === false`
    default:
      return `${l} ${CMP[r.op]} ${literal(r.right)}`
  }
}

/** The expression the Condition stores for these rules ("" when no rule has a value yet). */
export function rulesToCode({ join, rules }: Rules): string {
  const parts = rules.filter((r) => r.left).map(ruleCode)
  if (parts.length <= 1) return parts[0] ?? ''
  return parts.map((p) => `(${p})`).join(join === 'and' ? ' && ' : ' || ')
}

const RULE_PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => Rule]> = [
  [new RegExp(`^(${TAG}) (===|!==|==|!=|>=|<=|>|<) (${LIT})$`), (m) => {
    // === true / === false read as "is true" / "is false"; any other === as "is".
    if (m[2] === '===' && (m[3] === 'true' || m[3] === 'false')) return { left: m[1], op: m[3] === 'true' ? 'isTrue' : 'isFalse', right: '' }
    return { left: m[1], op: CMP_OP[m[2].replace(/^(=|!)==$/, '$1=')], right: unliteral(m[3]) }
  }],
  [new RegExp(`^(!?)String\\((${TAG})\\)\\.toLowerCase\\(\\)\\.includes\\(String\\((${LIT})\\)\\.toLowerCase\\(\\)\\)$`), (m) => ({ left: m[2], op: m[1] ? 'notContains' : 'contains', right: unliteral(m[3]) })],
  [new RegExp(`^String\\((${TAG}) \\?\\? ""\\)\\.trim\\(\\) (===|!==) ""$`), (m) => ({ left: m[1], op: m[2] === '===' ? 'empty' : 'notEmpty', right: '' })],
]

function ruleOf(code: string): Rule | null {
  for (const [re, make] of RULE_PATTERNS) {
    const m = code.match(re)
    if (m) return make(m)
  }
  return null
}

/** The expression split at its top-level && or ||, outside text, brackets and tags; null when it mixes both. */
function splitTop(code: string): { join: 'and' | 'or'; parts: string[] } | null {
  const parts: string[] = []
  let join: 'and' | 'or' | null = null
  let depth = 0
  let start = 0
  for (let i = 0; i < code.length; i++) {
    const c = code[i]
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < code.length && code[i] !== c; i++) if (code[i] === '\\') i++
      continue
    }
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (depth === 0 && (code.startsWith(' && ', i) || code.startsWith(' || ', i))) {
      const j = code[i + 1] === '&' ? 'and' : 'or'
      if (join && join !== j) return null
      join = j
      parts.push(code.slice(start, i))
      start = i + 4
      i += 3
    }
  }
  parts.push(code.slice(start))
  return { join: join ?? 'and', parts }
}

/** Whether a whole part is wrapped in one pair of brackets: "(a) && (b)" is two parts, "(a) && b" is not one. */
function unwrap(part: string): string {
  const t = part.trim()
  if (!t.startsWith('(') || !t.endsWith(')')) return t
  let depth = 0
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (c === '"') {
      for (i++; i < t.length && t[i] !== '"'; i++) if (t[i] === '\\') i++
      continue
    }
    if (c === '(') depth++
    else if (c === ')' && --depth === 0 && i < t.length - 1) return t
  }
  return t.slice(1, -1).trim()
}

/** The rules of a stored expression; one empty rule for none; null when the rules cannot show it exactly. */
export function codeToRules(code: string): Rules | null {
  const t = code.trim()
  if (!t) return { join: 'and', rules: [{ left: '', op: 'eq', right: '' }] }
  const split = splitTop(t)
  if (!split) return null
  const rules = split.parts.map((p) => ruleOf(split.parts.length > 1 ? unwrap(p) : p.trim()))
  if (rules.some((r) => !r)) return null
  const out = { join: split.join, rules: rules as Rule[] }
  // Only what writes back the same: anything else is shown as written.
  return rulesToCode(out) === t || rulesToCode(out).replace(/ (==|!=) /g, ' $1= ') === t ? out : null
}

/** A field name as tags can read it (<agent.field>): letters, digits, _ and -, spaces made _. */
export const fieldName = (name: string) => name.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '')

/** Two stored values that say the same (JSON compared as JSON, anything else as text). */
export function sameValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => {
    if (typeof v !== 'string') return JSON.stringify(v ?? '')
    try {
      return JSON.stringify(JSON.parse(v))
    } catch {
      return JSON.stringify(v.trim())
    }
  }
  return norm(a) === norm(b)
}
