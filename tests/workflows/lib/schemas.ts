/**
 * Response Formats the tests read, edit and run: what the panel makes, what agents write over MCP (the
 * guides' own examples), what workflows in use hold (03's choices), and every kind of JSON Schema a person
 * or an agent may write: nested groups to any depth, lists of groups, choices, nulls, extra keywords,
 * optional fields, odd key orders, the { name, schema, strict } wrapper, anyOf / $ref / const.
 */
export const SCHEMAS: Record<string, unknown> = {
  flat: {
    type: 'object',
    properties: { name: { type: 'string' }, company: { type: 'string' }, need: { type: 'string' }, score: { type: 'number', description: '1 to 5' } },
    required: ['name', 'company', 'need', 'score'],
    additionalProperties: false,
  },
  choices03: {
    type: 'object',
    properties: {
      email_subject: { type: 'string', description: "The email's subject" },
      kind: { type: 'string', enum: ['money_out', 'money_in', 'failed', 'pending', 'reversed', 'alert', 'not_a_transaction'] },
      amount: { type: 'number' },
      method: { type: 'string', enum: ['Card', 'UPI', 'Bank transfer', 'Wallet', 'ATM', 'Direct debit', 'Other'] },
      category: { type: 'string', enum: ['Food & dining', 'Groceries', 'Transfers', 'Other'] },
    },
    required: ['email_subject', 'kind', 'amount', 'method', 'category'],
  },
  guideExample: {
    type: 'object',
    properties: {
      category: { type: 'string', enum: ['Sales', 'Support', 'Other'] },
      score: { type: 'number', description: '1 to 5: how urgent' },
      summary: { type: 'string', description: 'One line' },
    },
    required: ['category', 'score', 'summary'],
    additionalProperties: false,
  },
  deep: {
    type: 'object',
    properties: {
      lead: {
        type: 'object',
        description: 'The lead found',
        properties: {
          name: { type: 'string' },
          address: {
            type: 'object',
            properties: {
              city: { type: 'string' },
              geo: { type: 'object', properties: { lat: { type: 'number' }, lng: { type: 'number' }, zone: { type: 'object', properties: { code: { type: 'string', enum: ['N', 'S', 'E', 'W'] }, tier: { type: 'integer', enum: [1, 2, 3] } }, required: ['code', 'tier'], additionalProperties: false } }, required: ['lat', 'lng', 'zone'], additionalProperties: false },
            },
            required: ['city', 'geo'],
            additionalProperties: false,
          },
        },
        required: ['name', 'address'],
        additionalProperties: false,
      },
      ok: { type: 'boolean' },
    },
    required: ['lead', 'ok'],
    additionalProperties: false,
  },
  lists: {
    type: 'object',
    properties: {
      tags: { type: 'array', items: { type: 'string', enum: ['hot', 'warm', 'cold'] }, description: 'Labels' },
      scores: { type: 'array', items: { type: 'number' } },
      contacts: {
        type: 'array',
        minItems: 1,
        items: { type: 'object', properties: { name: { type: 'string' }, emails: { type: 'array', items: { type: 'string', format: 'email' } }, role: { type: ['string', 'null'] } }, required: ['name', 'emails', 'role'], additionalProperties: false },
      },
      matrix: { type: 'array', items: { type: 'array', items: { type: 'integer' } } },
    },
    required: ['tags', 'scores', 'contacts', 'matrix'],
    additionalProperties: false,
  },
  nullsAndExtras: {
    title: 'Answer',
    type: 'object',
    description: 'Every extra keyword kept',
    properties: {
      phone: { type: ['string', 'null'], pattern: '^\\+?[0-9 ]+$' },
      age: { type: ['null', 'integer'], minimum: 0, maximum: 130 },
      email: { description: 'Comes first', type: 'string', format: 'email', minLength: 3 },
      note: { type: 'string', default: '', examples: ['call back'] },
      ratio: { type: 'number', exclusiveMinimum: 0, multipleOf: 0.01 },
      ids: { type: 'array', items: { type: 'string' }, uniqueItems: true, maxItems: 10 },
    },
    required: ['phone', 'email'],
    additionalProperties: true,
    $comment: 'kept',
  },
  requiredOrder: {
    type: 'object',
    properties: { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' } },
    required: ['c', 'a'],
  },
  openAndBare: {
    type: 'object',
    properties: {
      meta: { type: 'object' },
      extra: { type: 'object', properties: {}, required: [], additionalProperties: { type: 'string' } },
      anything: { type: 'object', additionalProperties: true },
    },
  },
  wrapped: {
    name: 'lead_answer',
    strict: true,
    schema: { type: 'object', properties: { name: { type: 'string' }, score: { type: 'integer', enum: [1, 2, 3, 4, 5] } }, required: ['name', 'score'], additionalProperties: false },
  },
  shaping: {
    type: 'object',
    $defs: { money: { type: 'object', properties: { amount: { type: 'number' }, currency: { type: 'string' } }, required: ['amount', 'currency'], additionalProperties: false } },
    properties: {
      total: { $ref: '#/$defs/money' },
      status: { anyOf: [{ type: 'string', enum: ['open', 'closed'] }, { type: 'null' }] },
      version: { const: 2 },
      either: { oneOf: [{ type: 'string' }, { type: 'number' }] },
      mixed: { type: ['string', 'number'] },
      label: { type: 'string' },
    },
    required: ['total', 'status', 'version', 'either', 'mixed', 'label'],
    additionalProperties: false,
  },
  workflowsGuide: {
    type: 'object',
    properties: {
      deals: {
        type: 'array',
        items: { type: 'object', properties: { company: { type: 'string' }, stage: { type: 'string', enum: ['Lead', 'Qualified', 'Proposal', 'Won', 'Lost'] }, amount: { type: 'number' } }, required: ['company', 'stage', 'amount'], additionalProperties: false },
      },
      total: { type: 'number' },
    },
    required: ['deals', 'total'],
    additionalProperties: false,
  },
}

/** A schema whose top is not a group of fields: valid JSON Schema, but no fields for later blocks to read. */
export const NOT_A_GROUP = { type: 'array', items: { type: 'string' } }
