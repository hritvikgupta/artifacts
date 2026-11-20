/**
 * The Tool kit: the apps the role pages name (web/src/lib/roles/apps.ts, from O*NET's software lists
 * for the 146 roles) that people connect through Composio, by app id → Composio toolkit slug.
 *
 * Checked against Composio's catalogue (GET /api/v3.1/toolkits) on 2026-11-13, and by creating a
 * session with every slug: CONNECT opens with Composio's own sign-in (or asks for the app's API key);
 * LATER are in Composio too but need Artifacts' own sign-in app registered there first. The role
 * pages' other apps are not in Composio's catalogue.
 */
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
}

export const LATER: Record<string, string> = {
  x: 'twitter',
  oracle: 'netsuite',
  sage: 'sage_intacct',
  'power-bi': 'microsoft_power_bi',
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

