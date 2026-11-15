/**
 * The shape of a workflow block, as Sim defines it (github.com/simstudioai/sim, Apache-2.0, commit
 * 50dd74c0: apps/sim/blocks/types.ts, lib/workflows/subblocks/visibility.ts). A block is its type,
 * name, description and colour, its fields ("sub-blocks", each with a type that decides how the side
 * panel shows it) and the outputs later blocks read as <blockname.field>.
 *
 * Two changes from Sim's: `icon` is the icon's name (the page draws it; the server has no React), and
 * only the fields and types Artifacts' blocks use are kept.
 */

export type SubBlockType =
  | 'short-input'
  | 'long-input'
  | 'dropdown'
  | 'combobox'
  | 'slider'
  | 'table'
  | 'code'
  | 'switch'
  | 'condition-input'
  | 'router-input'
  | 'eval-input'
  | 'time-input'
  | 'schedule-info'
  | 'input-format'
  | 'response-format'
  | 'variables-input'
  | 'skill-input'
  | 'file-upload'
  | 'model-fallback-list'
  | 'workflow-selector'
  | 'input-mapping'
  /** An Agent's artifacts: the kinds of item it creates, the items it updates (ArtifactEntry[]). */
  | 'artifact-input'
  /** Sim's text: words shown in the panel, not a value (a trigger's setup instructions, as HTML). */
  | 'text'
  /** The App block's fields: an app's tools picked, its trigger event, the event's settings. */
  | 'app-tools'
  | 'app-event'
  | 'app-event-config'
  /** The App block's picks: the app's own things, by name from the person's account, with their ids. */
  | 'app-picks'

/** Sim's SubBlockCondition: a field shows only when another field's value matches. */
export interface SubBlockCondition {
  field: string
  value: string | number | boolean | Array<string | number | boolean> | undefined
  not?: boolean
  and?: SubBlockCondition
}

export type SubBlockOption = { label: string; id: string }

export interface SubBlockConfig {
  id: string
  title?: string
  type: SubBlockType
  /** basic (default view), advanced (behind "Show advanced"), trigger (a trigger block's own field). */
  mode?: 'basic' | 'advanced' | 'both' | 'trigger'
  placeholder?: string
  description?: string
  required?: boolean | SubBlockCondition
  hidden?: boolean
  /** Set only by agents (over MCP, or the agent in the app): not shown to people in the panel or on the card. */
  agentOnly?: boolean
  hideFromPreview?: boolean
  defaultValue?: unknown
  /** The value a new block starts with. */
  value?: (params: Record<string, unknown>) => unknown
  options?: SubBlockOption[] | ((params?: { values: Record<string, unknown> }) => SubBlockOption[])
  condition?: SubBlockCondition | ((values?: Record<string, unknown>) => SubBlockCondition)
  dependsOn?: string[]
  language?: 'json' | 'javascript'
  /** file-upload: more than one file. */
  multiple?: boolean
  min?: number
  max?: number
  step?: number
  rows?: number
  columns?: string[]
  searchable?: boolean
  /** Shown, not edited (Sim's readOnly). */
  readOnly?: boolean
  /** A secret: shown masked (Sim's password). */
  password?: boolean
  /** A copy button beside the value (Sim's showCopyButton). */
  showCopyButton?: boolean
  /** The field shows the trigger's webhook URL (Sim's useWebhookUrl). */
  useWebhookUrl?: boolean
}

export type PrimitiveValueType = 'string' | 'number' | 'boolean' | 'json' | 'array' | 'file' | 'file[]' | 'any'

export interface OutputFieldDefinition {
  type: PrimitiveValueType
  description?: string
  hiddenFromDisplay?: boolean
  /** A group of fields (an Agent's answer field that is an object): its own fields, read as <block.field.inner>. */
  properties?: Record<string, OutputFieldDefinition>
}

export type BlockCategory = 'blocks' | 'triggers'

export interface BlockConfig {
  type: string
  name: string
  description: string
  longDescription?: string
  bestPractices?: string
  docsLink?: string
  category: BlockCategory
  bgColor: string
  /** The icon's name in the page's icon set (web/src/components/space/workflow/icons.tsx). */
  icon: string
  hideFromToolbar?: boolean
  triggerAllowed?: boolean
  canvasPresentation?: { defaultTitle: string; typeLabel?: string }
  subBlocks: SubBlockConfig[]
  outputs: Record<string, OutputFieldDefinition>
}

/** Sim's evaluateSubBlockCondition (lib/workflows/subblocks/visibility.ts), unchanged. */
export function evaluateSubBlockCondition(
  condition: SubBlockCondition | ((values?: Record<string, unknown>) => SubBlockCondition) | undefined,
  values: Record<string, unknown>,
): boolean {
  if (!condition) return true
  const actual = typeof condition === 'function' ? condition(values) : condition
  const fieldValue = values[actual.field]
  const valueMatch = Array.isArray(actual.value)
    ? fieldValue != null && (actual.not ? !actual.value.includes(fieldValue as string) : actual.value.includes(fieldValue as string))
    : actual.not
      ? fieldValue !== actual.value
      : fieldValue === actual.value
  const andMatch = !actual.and
    ? true
    : (() => {
        const andFieldValue = values[actual.and!.field]
        const andValueMatch = Array.isArray(actual.and!.value)
          ? andFieldValue != null && (actual.and!.not ? !actual.and!.value.includes(andFieldValue as string) : actual.and!.value.includes(andFieldValue as string))
          : actual.and!.not
            ? andFieldValue !== actual.and!.value
            : andFieldValue === actual.and!.value
        return andValueMatch
      })()
  return valueMatch && andMatch
}
