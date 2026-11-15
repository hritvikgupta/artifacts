/**
 * Sim's Webhook Trigger (apps/sim/blocks/blocks/generic_webhook.ts, with the fields of its trigger,
 * apps/sim/triggers/generic/webhook.ts). Any service starts a run by calling the block's URL; what it
 * sends becomes this block's output (server/src/workflows/webhooks.ts receives it, as Sim's
 * /api/webhooks/trigger/[path] route and generic provider do).
 *
 * Changed for Artifacts: the URL works as soon as the workflow is saved (Sim's, once it is deployed),
 * and "Verify Test Events" answers probes for two minutes after a save that turns it on (Sim's, after
 * the deploy). Outputs stay empty, as Sim keeps them: the caller's payload has no fixed shape, so any
 * field it sends can be read, e.g. <webhooktrigger1.message>.
 */
import type { BlockConfig } from './types.ts'

const INSTRUCTIONS = [
  'Copy the webhook URL and use it in your external service or API.',
  'Configure your service to send webhooks to this URL.',
  'The webhook accepts POST. Turn on "Accept Other HTTP Methods" to also accept GET, PUT, PATCH and DELETE — for example to trigger the workflow from a link in an email.',
  'Body fields are available in your workflow, and URL query parameters under "query" (for example "query.id"). Turn on "Expose Request Headers" to also get "headers" (for example "headers.x-event-name"), and "Accept Other HTTP Methods" to also get "method".',
  'Authentication is header-based, so it cannot be used with a plain link. If authentication is enabled, include the token in the Secret Header Name you configured, or in "Authorization: Bearer TOKEN" if you left it blank — only the configured one is accepted, not either.',
  'To deduplicate incoming events, set the Deduplication Field to the dot-notation path of a unique identifier in the payload (e.g. "event.id"). Duplicate values within 7 days will be skipped.',
  'Enable "Verify Test Events" only if the sending service needs a temporary 200 response while validating the webhook URL.',
]
  .map((instruction, index) => `<div class="mb-3"><strong>${index + 1}.</strong> ${instruction}</div>`)
  .join('')

export const GenericWebhookBlock: BlockConfig = {
  type: 'generic_webhook',
  name: 'Webhook Trigger',
  description: 'Receive webhooks from any service by configuring a custom webhook.',
  category: 'triggers',
  icon: 'Webhook',
  bgColor: '#10B981',
  docsLink: 'https://docs.sim.ai/workflows/triggers/webhook',
  triggerAllowed: true,
  bestPractices: `
  - You can test the webhook by sending a request to the webhook URL. E.g. depending on authorization:  curl -X POST <webhook URL> -H "Content-Type: application/json" -H "X-Sim-Secret: 1234" -d '{"message": "Test webhook trigger", "data": {"key": "v"}}'
  - Continuing example above, the body can be accessed in downstream block using dot notation. E.g. <webhooktrigger1.message> and <webhooktrigger1.data.key>
  - To deduplicate incoming events, set the Deduplication Field to a dot-notation path of a unique field in the payload (e.g. "event.id"). Duplicate values within 7 days will be skipped.
  - Only use when there's no existing integration for the service with triggerAllowed flag set to true.
  `,
  canvasPresentation: { defaultTitle: 'Webhook Trigger' },
  subBlocks: [
    { id: 'webhookUrlDisplay', title: 'Webhook URL', type: 'short-input', readOnly: true, showCopyButton: true, useWebhookUrl: true, placeholder: 'Webhook URL will be generated', mode: 'trigger' },
    { id: 'requireAuth', title: 'Require Authentication', type: 'switch', description: 'Require authentication for all webhook requests', defaultValue: true, mode: 'trigger' },
    {
      id: 'token',
      title: 'Authentication Token',
      type: 'short-input',
      placeholder: 'Enter an auth token',
      description: 'Token used to authenticate webhook requests via Bearer token or custom header',
      password: true,
      required: false,
      value: () => globalThis.crypto.randomUUID(),
      mode: 'trigger',
    },
    { id: 'secretHeaderName', title: 'Secret Header Name (Optional)', type: 'short-input', placeholder: 'X-Secret-Key', description: 'Custom HTTP header name for the auth token. If blank, uses "Authorization: Bearer TOKEN"', required: false, mode: 'trigger' },
    {
      id: 'acceptOtherMethods',
      title: 'Accept Other HTTP Methods',
      type: 'switch',
      description: 'Also accept GET, PUT, PATCH and DELETE — no others — and expose the method under "method". Leave off unless you need it: a GET URL can be replayed by link prefetchers and scanners, and a request with no body cannot be deduplicated.',
      defaultValue: false,
      mode: 'trigger',
    },
    {
      id: 'exposeRequestHeaders',
      title: 'Expose Request Headers',
      type: 'switch',
      description: 'Make the request headers available under "headers". Headers that carry credentials are withheld. Leave off unless you need it: exposed headers are stored in the run, where they outlive the request.',
      defaultValue: false,
      mode: 'trigger',
    },
    {
      id: 'idempotencyField',
      title: 'Deduplication Field (Optional)',
      type: 'short-input',
      placeholder: 'e.g. event.id',
      description: 'Dot-notation path to a unique field in the payload for deduplication. If the same value is seen within 7 days, the duplicate webhook will be skipped.',
      required: false,
      mode: 'trigger',
    },
    { id: 'responseMode', title: 'Acknowledgement', type: 'dropdown', options: [{ label: 'Default', id: 'default' }, { label: 'Custom', id: 'custom' }], defaultValue: 'default', mode: 'trigger' },
    { id: 'verifyTestEvents', title: 'Verify Test Events', type: 'switch', description: 'Return a temporary 200 response for test or verification probes on this webhook URL during setup.', defaultValue: false, mode: 'trigger' },
    { id: 'responseStatusCode', title: 'Response Status Code', type: 'short-input', placeholder: '200 (default)', description: 'HTTP status code (100–599) to return to the webhook caller. Defaults to 200 if empty or invalid.', required: false, mode: 'trigger', condition: { field: 'responseMode', value: 'custom' } },
    { id: 'responseBody', title: 'Response Body', type: 'code', language: 'json', placeholder: '{"ok": true}', description: 'JSON body to return to the webhook caller. Leave empty for no body.', required: false, mode: 'trigger', condition: { field: 'responseMode', value: 'custom' } },
    { id: 'inputFormat', title: 'Input Format', type: 'input-format', description: 'Define the expected JSON input schema for this webhook (optional). Use type "file[]" for file uploads.', mode: 'trigger' },
    { id: 'triggerInstructions', title: 'Setup Instructions', hideFromPreview: true, type: 'text', defaultValue: INSTRUCTIONS, mode: 'trigger' },
  ],
  outputs: {},
}
