/**
 * Integrations: outside services a person connects in Tool kit with their own details (a database's host and login, an
 * API key), which Artifacts runs itself, not through Composio (shared/toolkits.ts). Their tools are Sim's, copied into
 * server/src/integrations/ (tools/ and operations/), and Sim's guide for each is the agents' guide topic
 * "integrations/<id>". Some need no connection at all (public sources).
 *
 * A connection's fields are the details the person gives once; the runner fills the tools' params of those names from
 * them. A tool's other params come from the agent. Names, descriptions, fields and their defaults are Sim's (its blocks,
 * apps/sim/blocks/blocks/<service>.ts, and its saved database connections,
 * apps/sim/lib/credentials/database-connections/descriptors.ts, commit 50dd74c0).
 */

export type IntegrationField = {
  id: string
  label: string
  /** textarea: several lines (a key file's JSON, a PEM wallet); secrets: named values the agent writes as {{NAME}}. */
  type: 'text' | 'password' | 'number' | 'select' | 'boolean' | 'textarea' | 'secrets'
  required?: boolean
  /** Never sent back to the page once saved (a password always is). */
  secret?: boolean
  placeholder?: string
  default?: string | number | boolean
  options?: Array<{ value: string; label: string }>
  hint?: string
  /** The tools' params it fills, when not just its id (AWS tools spell the key accessKeyId or awsAccessKeyId). */
  params?: string[]
  /** Shown, and required when `required`, only while another field has one of these values. */
  when?: { field: string; values: string[] }
}

export type IntegrationInfo = {
  id: string
  name: string
  /** What its tools do (Sim's guide, "Use the block"). */
  description: string
  group: IntegrationGroup
  /** What the person gives to connect; none: it needs no connection. */
  fields: IntegrationField[]
  /** The tool call that proves a connection works before it is saved, with the agent's arguments; or AWS's own check of a key. */
  check?: { tool: string; args: Record<string, unknown> } | { awsIdentity: true }
  /** The saved connection it runs with, when it shares one: every AWS service uses the one AWS sign-in, "aws". */
  connectionId?: string
}

export const INTEGRATION_GROUPS = ['Databases', 'Data warehouses', 'Amazon Web Services', 'Vector databases', 'Research', 'APIs'] as const
export type IntegrationGroup = (typeof INTEGRATION_GROUPS)[number]

/** Whether a field is never sent back once saved. */
export const isSecretField = (f: IntegrationField) => f.type === 'password' || f.type === 'secrets' || !!f.secret

/** Whether a field is in use for these values (a field shown only for one choice of another). */
export const fieldInUse = (f: IntegrationField, values: Record<string, unknown>) => !f.when || f.when.values.includes(String(values[f.when.field] ?? ''))

const SSL_MODES = [
  { value: 'preferred', label: 'Preferred' },
  { value: 'required', label: 'Required' },
  { value: 'disabled', label: 'Disabled' },
]
const SSL_HINT = 'Required always encrypts (without verifying the server certificate). Preferred encrypts when the server offers it, else connects without: choose Required when the server supports TLS. Disabled never encrypts.'

/** The one AWS sign-in every AWS service uses (Sim's AWS blocks: access key, secret, region). */
const AWS_FIELDS: IntegrationField[] = [
  { id: 'accessKeyId', label: 'Access key ID', type: 'text', required: true, placeholder: 'AKIA…', params: ['accessKeyId', 'awsAccessKeyId'] },
  { id: 'secretAccessKey', label: 'Secret access key', type: 'password', required: true, params: ['secretAccessKey', 'awsSecretAccessKey'] },
  { id: 'region', label: 'Region', type: 'text', required: true, placeholder: 'us-east-1', default: 'us-east-1', params: ['region', 'awsRegion'], hint: 'The region its services are in.' },
]
const aws = (id: string, name: string, description: string): IntegrationInfo => ({ id, name, description, group: 'Amazon Web Services', fields: AWS_FIELDS, check: { awsIdentity: true }, connectionId: 'aws' })

const host = (placeholder: string): IntegrationField => ({ id: 'host', label: 'Host', type: 'text', required: true, placeholder })
const port = (value: number): IntegrationField => ({ id: 'port', label: 'Port', type: 'number', required: true, default: value })
const username = (placeholder: string, required = true): IntegrationField => ({ id: 'username', label: 'Username', type: 'text', required, placeholder })
const password = (required = true): IntegrationField => ({ id: 'password', label: 'Password', type: 'password', required })

export const INTEGRATIONS: IntegrationInfo[] = [
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    description: 'Query or modify PostgreSQL rows, execute SQL, and inspect tables, columns, keys, and indexes.',
    group: 'Databases',
    fields: [host('db.example.com'), port(5432), { id: 'database', label: 'Database', type: 'text', required: true }, username('postgres'), password(), { id: 'ssl', label: 'SSL mode', type: 'select', options: SSL_MODES, default: 'preferred', hint: SSL_HINT }],
    check: { tool: 'postgresql_query', args: { query: 'SELECT 1' } },
  },
  {
    id: 'mysql',
    name: 'MySQL',
    description: 'Query, insert, update, delete, and execute raw SQL.',
    group: 'Databases',
    fields: [host('db.example.com'), port(3306), { id: 'database', label: 'Database', type: 'text', required: true, hint: 'The database the agent works in unless it names another.' }, username('root'), password(), { id: 'ssl', label: 'SSL mode', type: 'select', options: SSL_MODES, default: 'preferred', hint: SSL_HINT }],
    check: { tool: 'mysql_query', args: { query: 'SELECT 1' } },
  },
  {
    id: 'mssql',
    name: 'Microsoft SQL Server',
    description: 'Query, insert, update, delete, execute raw T-SQL, and introspect schemas.',
    group: 'Databases',
    fields: [
      host('sql.example.com'),
      port(1433),
      { id: 'database', label: 'Database', type: 'text', required: true },
      username('sa'),
      password(),
      { id: 'encrypt', label: 'Encrypt connection', type: 'select', options: [{ value: 'enabled', label: 'Enabled' }, { value: 'disabled', label: 'Disabled' }], default: 'enabled' },
      { id: 'trustServerCertificate', label: 'Trust server certificate', type: 'select', options: [{ value: 'disabled', label: 'Disabled' }, { value: 'enabled', label: 'Enabled' }], default: 'disabled', hint: 'Enable only for a server with a self-signed certificate.' },
    ],
    check: { tool: 'mssql_query', args: { query: 'SELECT 1' } },
  },
  {
    id: 'oracledb',
    name: 'Oracle Database',
    description: 'Query, modify, and inspect Oracle Database over Oracle Net using TCP or verified TCPS, with optional in-memory PEM wallet authentication.',
    group: 'Databases',
    fields: [
      host('db.example.com'),
      port(1521),
      { id: 'protocol', label: 'Protocol', type: 'select', options: [{ value: 'tcp', label: 'TCP' }, { value: 'tcps', label: 'TCPS (TLS)' }], default: 'tcp' },
      { id: 'connectionType', label: 'Connect by', type: 'select', options: [{ value: 'serviceName', label: 'Service name' }, { value: 'sid', label: 'SID' }], default: 'serviceName' },
      { id: 'serviceName', label: 'Service name', type: 'text', required: true, placeholder: 'ORCLPDB1', when: { field: 'connectionType', values: ['serviceName'] } },
      { id: 'sid', label: 'SID', type: 'text', required: true, placeholder: 'ORCL', when: { field: 'connectionType', values: ['sid'] } },
      username('system'),
      password(),
      { id: 'walletContent', label: 'Wallet (ewallet.pem)', type: 'textarea', secret: true, placeholder: '-----BEGIN …-----', hint: 'Only for a database that needs a wallet (Autonomous Database over TCPS).' },
      { id: 'walletPassword', label: 'Wallet password', type: 'password' },
    ],
    check: { tool: 'oracledb_query', args: { query: 'SELECT 1 AS OK FROM DUAL' } },
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    description: 'Find, insert, update, delete, and aggregate data.',
    group: 'Databases',
    fields: [
      host('cluster0.example.mongodb.net'),
      port(27017),
      { id: 'database', label: 'Database', type: 'text', required: true, hint: 'The database the agent works in unless it names another.' },
      username('', false),
      password(false),
      { id: 'authSource', label: 'Authentication database', type: 'text', placeholder: 'admin' },
      { id: 'ssl', label: 'SSL mode', type: 'select', options: SSL_MODES, default: 'preferred', hint: SSL_HINT },
    ],
    check: { tool: 'mongodb_introspect', args: {} },
  },
  {
    id: 'redis',
    name: 'Redis',
    description: 'Connect to any Redis instance to perform key-value, hash, list, and utility operations via a direct connection.',
    group: 'Databases',
    fields: [{ id: 'url', label: 'Connection URL', type: 'password', required: true, placeholder: 'redis://user:password@host:6379', hint: 'rediss:// for TLS.' }],
    check: { tool: 'redis_command', args: { command: '["PING"]' } },
  },
  {
    id: 'clickhouse',
    name: 'ClickHouse',
    description: 'Query and insert data, manage databases and tables, inspect schemas, monitor mutations and running queries, manage partitions, and execute raw SQL over the ClickHouse HTTP interface.',
    group: 'Databases',
    fields: [
      host('your-instance.clickhouse.cloud'),
      { id: 'port', label: 'HTTP port', type: 'number', required: true, default: 8443, hint: '8443 for HTTPS, 8123 for HTTP.' },
      { id: 'database', label: 'Database', type: 'text', required: true, default: 'default' },
      username('default'),
      password(false),
      { id: 'secure', label: 'Use HTTPS', type: 'boolean', default: true },
    ],
    check: { tool: 'clickhouse_query', args: { query: 'SELECT 1' } },
  },
  {
    id: 'supabase',
    name: 'Supabase',
    description: 'Supports database operations (query, insert, update, delete, upsert), full-text search, RPC functions, Edge Function invocation, row counting, vector search, and complete storage management (upload, download, list, move, copy, delete files and buckets).',
    group: 'Databases',
    fields: [
      { id: 'projectId', label: 'Project ID', type: 'text', required: true, placeholder: 'jdrkgepadsdopsntdlom', hint: 'From the project URL: https://<project-id>.supabase.co' },
      { id: 'apiKey', label: 'Service role secret key', type: 'password', required: true },
    ],
    check: { tool: 'supabase_storage_list_buckets', args: {} },
  },
  {
    id: 'elasticsearch',
    name: 'Elasticsearch',
    description: 'Search with Query DSL, manage documents and indexes, run bulk operations, and inspect cluster health on a self-hosted or Elastic Cloud deployment.',
    group: 'Databases',
    fields: [
      { id: 'deploymentType', label: 'Deployment', type: 'select', options: [{ value: 'self_hosted', label: 'Self-hosted' }, { value: 'cloud', label: 'Elastic Cloud' }], default: 'self_hosted' },
      { id: 'host', label: 'Host URL', type: 'text', required: true, placeholder: 'https://es.example.com:9200', when: { field: 'deploymentType', values: ['self_hosted'] } },
      { id: 'cloudId', label: 'Cloud ID', type: 'text', required: true, when: { field: 'deploymentType', values: ['cloud'] } },
      { id: 'authMethod', label: 'Sign in with', type: 'select', options: [{ value: 'api_key', label: 'API key' }, { value: 'basic_auth', label: 'Username and password' }], default: 'api_key' },
      { id: 'apiKey', label: 'API key', type: 'password', required: true, when: { field: 'authMethod', values: ['api_key'] } },
      { id: 'username', label: 'Username', type: 'text', required: true, when: { field: 'authMethod', values: ['basic_auth'] } },
      { id: 'password', label: 'Password', type: 'password', required: true, when: { field: 'authMethod', values: ['basic_auth'] } },
    ],
    check: { tool: 'elasticsearch_cluster_health', args: {} },
  },
  {
    id: 'snowflake',
    name: 'Snowflake',
    description: 'Connect with a Snowflake programmatic access token to execute SQL, synchronize structured rows, load and unload staged data, browse databases and schemas, size and control warehouses, run and schedule tasks, review query and load history, inspect schemas, and call stored procedures. Ask Cortex Analyst questions in natural language against a semantic view or model to get generated SQL and, optionally, its results, with multi-turn follow-ups.',
    group: 'Data warehouses',
    fields: [
      { id: 'domain', label: 'Account host', type: 'text', required: true, placeholder: 'xy12345.us-east-1.snowflakecomputing.com' },
      { id: 'accessToken', label: 'Programmatic access token', type: 'password', required: true, hint: 'Snowsight: your profile › Settings › Authentication › Programmatic access tokens.' },
    ],
    check: { tool: 'snowflake_execute_sql', args: { statement: 'SELECT 1' } },
  },
  {
    id: 'databricks',
    name: 'Databricks',
    description: 'Execute parameterized SQL and retrieve result chunks, create and manage jobs, submit and repair runs, manage compute clusters and SQL warehouses, and create or update Genie spaces. Ask Genie questions or run agent research, inspect conversations, and retrieve query results and charts.',
    group: 'Data warehouses',
    fields: [
      { id: 'host', label: 'Workspace host', type: 'text', required: true, placeholder: 'dbc-abc123.cloud.databricks.com' },
      { id: 'apiKey', label: 'Personal access token', type: 'password', required: true },
    ],
    check: { tool: 'databricks_list_warehouses', args: {} },
  },
  {
    id: 'google_bigquery',
    name: 'Google BigQuery',
    description: 'Connect to Google BigQuery to run SQL queries, list datasets and tables, get table metadata, and insert rows.',
    group: 'Data warehouses',
    fields: [
      { id: 'serviceAccountKey', label: 'Service account key (JSON)', type: 'textarea', secret: true, required: true, placeholder: '{ "type": "service_account", … }', hint: 'Google Cloud console › IAM › Service accounts › Keys › Add key › JSON. Give the account BigQuery roles on the project.' },
    ],
    check: { tool: 'google_bigquery_list_datasets', args: { maxResults: 1 } },
  },
  aws('s3', 'S3', 'Upload, download, copy, and delete objects (individually or in batches), inspect object metadata, generate time-limited presigned URLs, list bucket contents, and create, list, or delete buckets.'),
  aws('dynamodb', 'Amazon DynamoDB', 'Supports Get, Put, Query, Scan, Update, Delete, and Introspect operations on DynamoDB tables.'),
  aws('rds', 'Amazon RDS', 'Integrate Amazon RDS Aurora Serverless into the workflow using the Data API. Can query, insert, update, delete, and execute raw SQL without managing database connections.'),
  aws('athena', 'Athena', 'Execute SQL queries against data in S3, check query status and runtime statistics, retrieve results, manage named queries and prepared statements, and inspect data catalogs, databases, tables, and workgroups.'),
  aws('sqs', 'Amazon SQS', 'Send and receive messages one at a time or in batches of ten, delete messages, extend visibility timeouts, manage queues along with their attributes and tags, and redrive messages out of a dead-letter queue.'),
  aws('ses', 'AWS SES', 'Send simple, templated, and bulk emails. Manage email templates, identities, configuration sets, and the account suppression list, and retrieve account sending quota and verified identity information.'),
  aws('lambda', 'Lambda', 'Invoke functions and read their response payload, create and update functions from Amazon S3 packages or container images, publish versions and aliases, wire up event source mappings, manage concurrency, function URLs, layers, permissions, and tags.'),
  aws('cloudwatch', 'CloudWatch', 'Run Log Insights queries, list log groups, retrieve log events, list and get metrics, and monitor alarms.'),
  aws('textract', 'AWS Textract', 'Extract text, tables, forms, and key-value pairs from documents. Single-page mode supports JPEG, PNG, and single-page PDF. Multi-page mode supports multi-page PDF and TIFF.'),
  {
    id: 'pinecone',
    name: 'Pinecone',
    description: 'Generate embeddings, upsert and update text records, delete vectors, search with text or vectors, fetch and list vectors, inspect index statistics, and manage indexes.',
    group: 'Vector databases',
    fields: [{ id: 'apiKey', label: 'API key', type: 'password', required: true }],
    check: { tool: 'pinecone_list_indexes', args: {} },
  },
  { id: 'wikipedia', name: 'Wikipedia', description: 'Get page summary, search pages, get page content, and get random page.', group: 'Research', fields: [] },
  { id: 'arxiv', name: 'arXiv', description: 'Search arXiv papers, retrieve paper metadata, or list an author’s papers.', group: 'Research', fields: [] },
  { id: 'duckduckgo', name: 'DuckDuckGo', description: 'Search the web using DuckDuckGo Instant Answers API. Returns instant answers, abstracts, related topics, and more.', group: 'Research', fields: [] },
  {
    id: 'http',
    name: 'Call any API',
    description: 'Send an HTTP request to any public API and use its response: method, query params, headers and body. Keys go in secrets, which the agent writes as {{NAME}} and never sees.',
    group: 'APIs',
    fields: [{ id: 'secrets', label: 'Secrets', type: 'secrets', hint: 'Named values (an API key, a token). The agent writes {{NAME}} in a URL, header or body; Artifacts puts the value in when it sends the request.' }],
  },
]

export const INTEGRATION_BY_ID: Record<string, IntegrationInfo> = Object.fromEntries(INTEGRATIONS.map((i) => [i.id, i]))

/** What the Tool kit page gets for each integration (GET /api/integrations). */
export type IntegrationEntry = IntegrationInfo & {
  tools: number
  /** The person's connection: when made, and its saved values with secrets left out. None for one that needs no connection. */
  connection: { since: number; values: Record<string, string | number | boolean> } | null
}
