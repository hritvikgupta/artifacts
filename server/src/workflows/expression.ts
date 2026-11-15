/**
 * A Condition block's expression, evaluated. Sim's conditions are JavaScript expressions run in a
 * sandbox (`Boolean(expression)` with `context` set to the output of the block that leads into the
 * condition). Artifacts parses them with jsep (a JavaScript expression parser) and evaluates the tree
 * itself, so what Sim's docs say works in a condition works here ("comparisons, logical operators,
 * string/array methods, math, and Date comparisons", optional chaining) and nothing else runs: no
 * assignment, no `new`, no functions of its own, no globals beyond the read-only ones below.
 */
import jsep from 'jsep'

/** Methods a value may call, by its kind: the ones that read and return, never the ones that change it. */
const METHODS: Record<string, Set<string>> = {
  string: new Set(['at', 'charAt', 'charCodeAt', 'concat', 'endsWith', 'includes', 'indexOf', 'lastIndexOf', 'localeCompare', 'match', 'normalize', 'padEnd', 'padStart', 'replace', 'replaceAll', 'search', 'slice', 'split', 'startsWith', 'substring', 'toLowerCase', 'toString', 'toUpperCase', 'trim', 'trimEnd', 'trimStart']),
  array: new Set(['at', 'concat', 'flat', 'includes', 'indexOf', 'join', 'lastIndexOf', 'slice', 'toString']),
  number: new Set(['toFixed', 'toPrecision', 'toString']),
}

/** Read-only globals: Math, JSON, Date.now/parse, the number and type helpers, Object.keys/values/entries, Array.isArray. */
const pick = <T extends object>(o: T, keys: Array<keyof T>) => Object.fromEntries(keys.map((k) => [k, o[k]]))
const GLOBALS: Record<string, unknown> = {
  Math: pick(Math, ['abs', 'ceil', 'floor', 'round', 'trunc', 'sign', 'min', 'max', 'pow', 'sqrt', 'cbrt', 'log', 'log10', 'log2', 'exp', 'PI', 'E']),
  JSON: pick(JSON, ['parse', 'stringify']),
  Date: pick(Date, ['now', 'parse', 'UTC']),
  Number: Object.assign((v: unknown) => Number(v), pick(Number, ['isFinite', 'isInteger', 'isNaN', 'parseFloat', 'parseInt'])),
  String: (v: unknown) => String(v),
  Boolean: (v: unknown) => Boolean(v),
  parseInt: (v: string, radix?: number) => Number.parseInt(v, radix),
  parseFloat: (v: string) => Number.parseFloat(v),
  isNaN: (v: unknown) => Number.isNaN(Number(v)),
  isFinite: (v: unknown) => Number.isFinite(Number(v)),
  Object: pick(Object, ['keys', 'values', 'entries']),
  Array: pick(Array, ['isArray']),
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
}
const BLOCKED = new Set(['__proto__', 'prototype', 'constructor', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'])
const bad = (why: string) => new Error(why)

function kindOf(v: unknown) {
  return typeof v === 'string' ? 'string' : Array.isArray(v) ? 'array' : typeof v === 'number' ? 'number' : null
}

function read(object: unknown, key: string | number): unknown {
  if (BLOCKED.has(String(key))) throw bad(`Cannot read "${String(key)}".`)
  if (object === null || object === undefined) throw bad(`Cannot read properties of ${object} (reading '${String(key)}')`)
  if (key === 'length' && (typeof object === 'string' || Array.isArray(object))) return object.length
  if (typeof object === 'string' && typeof key === 'number') return object[key]
  return Object.hasOwn(Object(object), key) ? (object as Record<string | number, unknown>)[key] : undefined
}

/** A member expression's object and key; `optional` when `?.` stopped at a null or undefined. */
function member(m: jsep.MemberExpression, scope: Record<string, unknown>): { object: unknown; key: string | number } | { short: true } {
  const object = evaluate(m.object, scope)
  if ((m as { optional?: boolean }).optional && (object === null || object === undefined)) return { short: true }
  const key = m.computed ? evaluate(m.property, scope) : (m.property as jsep.Identifier).name
  if (typeof key !== 'string' && typeof key !== 'number') throw bad('A property name must be text or a number.')
  return { object, key }
}

function evaluate(node: jsep.Expression, scope: Record<string, unknown>): unknown {
  switch (node.type) {
    case 'Literal':
      return (node as jsep.Literal).value
    case 'Identifier': {
      const name = (node as jsep.Identifier).name
      if (name === 'true') return true
      if (name === 'false') return false
      if (name === 'null') return null
      if (name === 'undefined') return undefined
      if (Object.hasOwn(scope, name)) return scope[name]
      if (Object.hasOwn(GLOBALS, name)) return GLOBALS[name]
      throw bad(`${name} is not defined`)
    }
    case 'ThisExpression':
      throw bad('"this" is not available in a condition.')
    case 'ArrayExpression':
      return (node as jsep.ArrayExpression).elements.map((e) => (e ? evaluate(e, scope) : undefined))
    case 'MemberExpression': {
      const m = member(node as jsep.MemberExpression, scope)
      return 'short' in m ? undefined : read(m.object, m.key)
    }
    case 'CallExpression': {
      const c = node as jsep.CallExpression
      const args = () => c.arguments.map((a) => evaluate(a, scope))
      if (c.callee.type === 'Identifier') {
        const fn = evaluate(c.callee, scope)
        if (typeof fn !== 'function' || !Object.values(GLOBALS).includes(fn)) throw bad(`${(c.callee as jsep.Identifier).name} is not a function`)
        return (fn as (...a: unknown[]) => unknown)(...args())
      }
      if (c.callee.type !== 'MemberExpression') throw bad('Only methods of text, lists and numbers, and Math, JSON, Date, Number, Object and Array helpers can be called.')
      const m = member(c.callee as jsep.MemberExpression, scope)
      if ('short' in m) return undefined
      const target = m.object
      const name = String(m.key)
      // A helper of one of the globals (Math.max, JSON.parse, Date.now, Object.keys, Number.isFinite…).
      if (Object.values(GLOBALS).includes(target)) {
        const fn = read(target, name)
        if (typeof fn !== 'function') throw bad(`${name} is not a function`)
        return (fn as (...a: unknown[]) => unknown).apply(target, args())
      }
      if ((c as { optional?: boolean }).optional && (target === null || target === undefined)) return undefined
      if (target === null || target === undefined) throw bad(`Cannot read properties of ${target} (reading '${name}')`)
      const kind = kindOf(target)
      if (!kind || !METHODS[kind].has(name)) throw bad(`.${name}() is not available in a condition. On text: ${[...METHODS.string].join(', ')}. On lists: ${[...METHODS.array].join(', ')}. On numbers: ${[...METHODS.number].join(', ')}.`)
      return (target as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args())
    }
    case 'UnaryExpression': {
      const u = node as jsep.UnaryExpression
      if (u.operator === 'typeof' && u.argument.type === 'Identifier' && !Object.hasOwn(scope, (u.argument as jsep.Identifier).name) && !Object.hasOwn(GLOBALS, (u.argument as jsep.Identifier).name)) return 'undefined'
      const v = evaluate(u.argument, scope)
      if (u.operator === '!') return !v
      if (u.operator === '-') return -(v as number)
      if (u.operator === '+') return +(v as number)
      if (u.operator === '~') return ~(v as number)
      if (u.operator === 'typeof') return typeof v
      throw bad(`"${u.operator}" is not available in a condition.`)
    }
    case 'BinaryExpression': {
      const b = node as jsep.BinaryExpression
      if (b.operator === '&&') return evaluate(b.left, scope) && evaluate(b.right, scope)
      if (b.operator === '||') return evaluate(b.left, scope) || evaluate(b.right, scope)
      if (b.operator === '??') return evaluate(b.left, scope) ?? evaluate(b.right, scope)
      const l = evaluate(b.left, scope) as never
      const r = evaluate(b.right, scope) as never
      switch (b.operator) {
        case '===': return l === r
        case '!==': return l !== r
        case '==': return l == r
        case '!=': return l != r
        case '<': return l < r
        case '<=': return l <= r
        case '>': return l > r
        case '>=': return l >= r
        case '+': return (l as number) + (r as number)
        case '-': return (l as number) - (r as number)
        case '*': return (l as number) * (r as number)
        case '/': return (l as number) / (r as number)
        case '%': return (l as number) % (r as number)
        case '**': return (l as number) ** (r as number)
        case 'in': {
          if (r === null || typeof r !== 'object') throw bad(`Cannot use 'in' operator to search for '${String(l)}' in ${String(r)}`)
          return Object.hasOwn(r, l)
        }
        default: throw bad(`"${b.operator}" is not available in a condition.`)
      }
    }
    case 'ConditionalExpression': {
      const c = node as jsep.ConditionalExpression
      return evaluate(c.test, scope) ? evaluate(c.consequent, scope) : evaluate(c.alternate, scope)
    }
    case 'Compound':
      throw bad('Write one expression, without ";" or ",".')
    default:
      throw bad(`"${node.type}" is not available in a condition.`)
  }
}

jsep.addBinaryOp('**', 11, true)
jsep.addBinaryOp('in', 7)

/** The expression's value; throws, saying why, on anything not allowed or not valid. */
export function evaluateExpression(code: string, scope: Record<string, unknown>): unknown {
  let tree: jsep.Expression
  try {
    tree = jsep(code)
  } catch (err) {
    throw bad((err as Error).message)
  }
  return evaluate(tree, scope)
}
