/**
 * The Tool kit: the apps the role pages name (web/src/lib/roles/apps.ts, from O*NET's software lists
 * for the 146 roles) that people connect through Composio, by app id → Composio toolkit slug.
 *
 * Checked against Composio's catalogue (GET /api/v3.1/toolkits) on 2026-11-13, and by creating a
 * session with every slug: CONNECT opens with Composio's own sign-in (or asks for the app's API key);
 * LATER are in Composio too but need Artifacts' own sign-in app registered there first. CONNECT also has MORE, below. The role
 * pages' other apps are not in Composio's catalogue.
 */
/**
 * The apps Sim's use-case prompts need (Sim's 2,043 templates, blocks/blocks/*.ts) that Composio has, beyond the role
 * pages' apps: each with Composio's own sign-in, or the person's own API key, never a sign-in app of Artifacts'
 * (checked against GET /api/v3/toolkits/{slug} on 2026-11-20). Their names here; their logos, Sim's icons, in
 * web/public/apps.
 */
export const MORE: Record<string, { toolkit: string; name: string }> = {
  pagerduty: { toolkit: 'pagerduty', name: 'PagerDuty' },
  apollo: { toolkit: 'apollo', name: 'Apollo' },
  stripe: { toolkit: 'stripe', name: 'Stripe' },
  zendesk: { toolkit: 'zendesk', name: 'Zendesk' },
  greenhouse: { toolkit: 'greenhouse', name: 'Greenhouse' },
  ahrefs: { toolkit: 'ahrefs', name: 'Ahrefs' },
  sentry: { toolkit: 'sentry', name: 'Sentry' },
  vercel: { toolkit: 'vercel', name: 'Vercel' },
  calendly: { toolkit: 'calendly', name: 'Calendly' },
  datadog: { toolkit: 'datadog', name: 'Datadog' },
  cbinsights: { toolkit: 'cb_insights', name: 'CB Insights' },
  rippling: { toolkit: 'rippling', name: 'Rippling' },
  huggingface: { toolkit: 'hugging_face', name: 'Hugging Face' },
  crunchbase: { toolkit: 'crunchbase', name: 'Crunchbase' },
  neo4j: { toolkit: 'neo4j', name: 'Neo4j' },
  'power-bi': { toolkit: 'microsoft_power_bi', name: 'Power BI' },
  agentmail: { toolkit: 'agent_mail', name: 'AgentMail' },
  posthog: { toolkit: 'posthog', name: 'PostHog' },
  elevenlabs: { toolkit: 'elevenlabs', name: 'ElevenLabs' },
  resend: { toolkit: 'resend', name: 'Resend' },
  sendgrid: { toolkit: 'sendgrid', name: 'SendGrid' },
  'trigger-dev': { toolkit: 'trigger_dev', name: 'Trigger.dev' },
  algolia: { toolkit: 'algolia', name: 'Algolia' },
  brex: { toolkit: 'brex', name: 'Brex' },
  similarweb: { toolkit: 'similarweb_digitalrank_api', name: 'Similarweb' },
  coda: { toolkit: 'coda', name: 'Coda' },
  'context-dev': { toolkit: 'context_dev', name: 'Context.dev' },
  cloudflare: { toolkit: 'cloudflare', name: 'Cloudflare' },
  affinity: { toolkit: 'affinity', name: 'Affinity' },
  firecrawl: { toolkit: 'firecrawl', name: 'Firecrawl' },
  discord: { toolkit: 'discord', name: 'Discord' },
  perplexity: { toolkit: 'perplexityai', name: 'Perplexity' },
  mem0: { toolkit: 'mem0', name: 'Mem0' },
  harmonic: { toolkit: 'harmonic', name: 'Harmonic' },
  'dynamics-365': { toolkit: 'dynamics365', name: 'Dynamics 365' },
  rocketlane: { toolkit: 'rocketlane', name: 'Rocketlane' },
  'zoho-desk': { toolkit: 'zoho_desk', name: 'Zoho Desk' },
  tinyfish: { toolkit: 'tinyfish', name: 'TinyFish' },
  uptimerobot: { toolkit: 'uptimerobot', name: 'UptimeRobot' },
  infisical: { toolkit: 'infisical', name: 'Infisical' },
  amplitude: { toolkit: 'amplitude', name: 'Amplitude' },
  onepassword: { toolkit: '_1password', name: '1Password' },
  persona: { toolkit: 'persona', name: 'Persona' },
  smartlead: { toolkit: 'smartlead', name: 'Smartlead' },
  polymarket: { toolkit: 'polymarket', name: 'Polymarket' },
  telegram: { toolkit: 'telegram', name: 'Telegram' },
  whatsapp: { toolkit: 'whatsapp', name: 'WhatsApp' },
  jotform: { toolkit: 'jotform', name: 'Jotform' },
  daytona: { toolkit: 'daytona', name: 'Daytona' },
  mintlify: { toolkit: 'mintlify', name: 'Mintlify' },
  'browser-use': { toolkit: 'browser_use', name: 'Browser Use' },
  brightdata: { toolkit: 'brightdata', name: 'Bright Data' },
  cursor: { toolkit: 'cursor', name: 'Cursor' },
  gamma: { toolkit: 'gamma', name: 'Gamma' },
  devin: { toolkit: 'devin_mcp', name: 'Devin' },
  brandfetch: { toolkit: 'brandfetch', name: 'Brandfetch' },
  twilio: { toolkit: 'twilio', name: 'Twilio' },
  intercom: { toolkit: 'intercom', name: 'Intercom' },
  trello: { toolkit: 'trello', name: 'Trello' },
  reddit: { toolkit: 'reddit', name: 'Reddit' },
  otter: { toolkit: 'otter_ai_mcp', name: 'Otter.ai' },
  square: { toolkit: 'square', name: 'Square' },
  clickup: { toolkit: 'clickup', name: 'ClickUp' },
  calcom: { toolkit: 'cal', name: 'Cal.com' },
  clay: { toolkit: 'clay', name: 'Clay' },
  tailscale: { toolkit: 'tailscale', name: 'Tailscale' },
  'new-relic': { toolkit: 'new_relic', name: 'New Relic' },
  incidentio: { toolkit: 'incident_io', name: 'incident.io' },
  openai: { toolkit: 'openai', name: 'OpenAI' },
  pitchbook: { toolkit: 'pitchbook', name: 'PitchBook' },
  convex: { toolkit: 'convex', name: 'Convex' },
  findymail: { toolkit: 'findymail', name: 'Findymail' },
  pipedrive: { toolkit: 'pipedrive', name: 'Pipedrive' },
  hex: { toolkit: 'hex', name: 'Hex' },
  loops: { toolkit: 'loops_so', name: 'Loops' },
  grain: { toolkit: 'grain', name: 'Grain' },
  grafana: { toolkit: 'grafana', name: 'Grafana' },
  zep: { toolkit: 'zep', name: 'Zep' },
  granola: { toolkit: 'granola_mcp', name: 'Granola' },
  ashby: { toolkit: 'ashby', name: 'Ashby' },
  sixtyfour: { toolkit: 'sixtyfour', name: 'Sixtyfour AI' },
  monday: { toolkit: 'monday', name: 'Monday' },
  dub: { toolkit: 'dub', name: 'Dub' },
  gong: { toolkit: 'gong', name: 'Gong' },
  railway: { toolkit: 'railway', name: 'Railway' },
  higgsfield: { toolkit: 'higgsfield', name: 'Higgsfield' },
  wiza: { toolkit: 'wiza', name: 'Wiza' },
  hunter: { toolkit: 'hunter', name: 'Hunter.io' },
  linear: { toolkit: 'linear', name: 'Linear' },
  attio: { toolkit: 'attio', name: 'Attio' },
  apify: { toolkit: 'apify', name: 'Apify' },
  enrich: { toolkit: 'enrich', name: 'Enrich' },
  typeform: { toolkit: 'typeform', name: 'Typeform' },
  servicenow: { toolkit: 'servicenow', name: 'ServiceNow' },
  webflow: { toolkit: 'webflow', name: 'Webflow' },
  lemlist: { toolkit: 'lemlist', name: 'Lemlist' },
  fireflies: { toolkit: 'fireflies', name: 'Fireflies' },
  prospeo: { toolkit: 'prospeo', name: 'Prospeo' },
  rootly: { toolkit: 'rootly', name: 'Rootly' },
  temporal: { toolkit: 'temporal', name: 'Temporal' },
  'google-maps': { toolkit: 'google_maps', name: 'Google Maps' },
  'google-tasks': { toolkit: 'googletasks', name: 'Google Tasks' },
  fathom: { toolkit: 'fathom', name: 'Fathom' },
  instantly: { toolkit: 'instantly', name: 'Instantly' },
  agentphone: { toolkit: 'agentphone', name: 'AgentPhone' },
  launchdarkly: { toolkit: 'launch_darkly', name: 'LaunchDarkly' },
  peopledatalabs: { toolkit: 'peopledatalabs', name: 'People Data Labs' },
  bitbucket: { toolkit: 'bitbucket', name: 'Bitbucket' },
  greptile: { toolkit: 'greptile_mcp', name: 'Greptile' },
  linq: { toolkit: 'linq', name: 'Linq' },
}

/** A Tool kit app's name, for the apps the role pages don't name (web/src/lib/roles/apps.ts names those). */
export const TOOLKIT_NAMES: Record<string, string> = Object.fromEntries(Object.entries(MORE).map(([id, m]) => [id, m.name]))

export const CONNECT: Record<string, string> = {
  gmail: 'gmail',
  outlook: 'outlook',
  'google-calendar': 'googlecalendar',
  'google-drive': 'googledrive',
  'google-docs': 'googledocs',
  'google-sheets': 'googlesheets',
  'google-slides': 'googleslides',
  sharepoint: 'share_point',
  onedrive: 'one_drive',
  excel: 'excel',
  word: 'microsoft_word',
  powerpoint: 'microsoft_powerpoint',
  dropbox: 'dropbox',
  box: 'box',
  slack: 'slack',
  teams: 'microsoft_teams',
  zoom: 'zoom',
  notion: 'notion',
  salesforce: 'salesforce',
  hubspot: 'hubspot',
  quickbooks: 'quickbooks',
  tableau: 'tableau',
  // Snowflake is an integration (shared/integrations.ts: Sim's 32 tools, signed in with an access token), not Composio's
  // snowflake_basic (6 tools): one Snowflake in Tool kit and in the App block.
  jira: 'jira',
  confluence: 'confluence',
  github: 'github',
  gitlab: 'gitlab',
  airtable: 'airtable',
  asana: 'asana',
  zoho: 'zoho',
  figma: 'figma',
  canva: 'canva',
  'google-analytics': 'google_analytics',
  'google-ads': 'googleads',
  mailchimp: 'mailchimp',
  semrush: 'semrush',
  facebook: 'facebook',
  instagram: 'instagram',
  linkedin: 'linkedin',
  youtube: 'youtube',
  pinterest: 'pinterest',
  canvas: 'canvas',
  'google-classroom': 'google_classroom',
  'google-meet': 'googlemeet',
  ...Object.fromEntries(Object.entries(MORE).map(([id, m]) => [id, m.toolkit])),
}

export const LATER: Record<string, string> = {
  x: 'twitter',
  oracle: 'netsuite',
  sage: 'sage_intacct',
  docusign: 'docusign',
  wordpress: 'wordpress_com',
  shopify: 'shopify',
  paypal: 'paypal',
}

/** The app a Composio toolkit slug belongs to. */
export const APP_OF_TOOLKIT: Record<string, string> = Object.fromEntries(Object.entries(CONNECT).map(([app, slug]) => [slug, app]))

/** What the Tool kit page gets for each app (GET /api/toolkit). */
export type ToolkitApp = {
  /** The role pages' app id (its logo is /apps/<id>.svg). */
  id: string
  /** Composio's toolkit slug. */
  toolkit: string
  description: string
  tools: number
  /** How it connects: Composio's sign-in, or the person's own API key or login. */
  auth: 'sign_in' | 'key'
  /** The person's connection, if any. */
  connection: { id: string; status: string; since: string } | null
}

