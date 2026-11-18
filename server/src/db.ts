import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

// ARTIFACTS_DATA_DIR points it elsewhere: the docs build lists the MCP tools against an empty folder.
export const DATA_DIR = path.resolve(process.env.ARTIFACTS_DATA_DIR ?? path.join(import.meta.dirname, '../data'))
export const FILES_DIR = path.join(DATA_DIR, 'files')
fs.mkdirSync(FILES_DIR, { recursive: true })

export const db = new Database(path.join(DATA_DIR, 'folio.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_id TEXT NOT NULL REFERENCES users(id),
  created_by_agent TEXT,
  share_token TEXT NOT NULL UNIQUE,
  share_role TEXT NOT NULL DEFAULT 'comment',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (space_id, user_id)
);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  position REAL NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_by_agent TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS items_space ON items(space_id, position);
-- People given one item on its own (Share › this item) without joining its space.
CREATE TABLE IF NOT EXISTS item_members (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (item_id, user_id)
);
CREATE INDEX IF NOT EXISTS item_members_user ON item_members(user_id);
CREATE TABLE IF NOT EXISTS sheet_books (
  item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  book BLOB NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS deck_books (
  item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  deck BLOB NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS doc_state (
  item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  state BLOB NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  anchor TEXT NOT NULL,
  quote TEXT NOT NULL DEFAULT '',
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS threads_item ON threads(item_id);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  agent TEXT,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS comments_thread ON comments(thread_id, created_at);
CREATE TABLE IF NOT EXISTS agent_members (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  added_by TEXT NOT NULL REFERENCES users(id),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (space_id, agent_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  agent_id TEXT REFERENCES api_keys(id) ON DELETE SET NULL,
  agent TEXT,
  body TEXT NOT NULL,
  mentions TEXT NOT NULL DEFAULT '[]',
  item_id TEXT,
  reply_to TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_space ON messages(space_id, created_at);
CREATE TABLE IF NOT EXISTS agent_tasks (
  token_hash TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_inbox (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, agent_id)
);
-- The built-in agent's sessions (server/src/artifact/sessions): each is one pi conversation, kept in
-- data/artifact-agent.sqlite, that pi compacts as it grows. 'team': a chat's own, one per chat (chat = the
-- item's id, or '' for the space's own chat), for the @mentions in it, never ended. 'private': one of a
-- person's sessions in the Agent tab (user_id), their messages there only.
CREATE TABLE IF NOT EXISTS artifact_sessions (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  chat TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  conversation_id INTEGER NOT NULL,
  -- The newest message of its chat it has read.
  read_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS artifact_sessions_team ON artifact_sessions(space_id, chat) WHERE kind = 'team';
CREATE INDEX IF NOT EXISTS artifact_sessions_mine ON artifact_sessions(space_id, user_id, updated_at);
-- The agent's memory before pi (the AI SDK's messages, one row per chat): replaced by artifact_sessions.
DROP TABLE IF EXISTS agent_sessions;
CREATE INDEX IF NOT EXISTS messages_chat ON messages(space_id, item_id, created_at);
CREATE TABLE IF NOT EXISTS form_responses (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (item_id, user_id)
);
`)
// A chat message sent from the ask box over a selection: what was selected (JSON, an anchor as comments have).
{
  const columns = (db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>).map((c) => c.name)
  if (!columns.includes('anchor')) db.exec('ALTER TABLE messages ADD COLUMN anchor TEXT')
  // What was selected, looked up in the item when it was sent (selection.ts), as JSON.
  if (!columns.includes('selection')) db.exec('ALTER TABLE messages ADD COLUMN selection TEXT')
  // A message of a person's private session with the built-in agent (artifact_sessions), not of a chat: only they see it.
  if (!columns.includes('session_id')) {
    db.exec('ALTER TABLE messages ADD COLUMN session_id TEXT')
    db.exec('CREATE INDEX IF NOT EXISTS messages_session ON messages(session_id, created_at)')
  }
}

// A space's icon: a Lucide icon's name, or none (its initial shows).
if (!(db.prepare('PRAGMA table_info(spaces)').all() as Array<{ name: string }>).some((c) => c.name === 'icon')) db.exec('ALTER TABLE spaces ADD COLUMN icon TEXT')

// The Google account a person signs in with, once they have (one Google account per person).
if (!(db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).some((c) => c.name === 'google_id')) {
  db.exec('ALTER TABLE users ADD COLUMN google_id TEXT')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google_id)')
}

// An agent's kind (claude_code, codex, other), asked when its key is made.
if (!(db.prepare('PRAGMA table_info(api_keys)').all() as Array<{ name: string }>).some((c) => c.name === 'kind')) {
  db.exec("ALTER TABLE api_keys ADD COLUMN kind TEXT NOT NULL DEFAULT 'other'")
}

// An item can be shared on its own: its own invite link (made the first time it is shared) and the
// access that link gives.
{
  const columns = (db.prepare('PRAGMA table_info(items)').all() as Array<{ name: string }>).map((c) => c.name)
  if (!columns.includes('share_token')) db.exec('ALTER TABLE items ADD COLUMN share_token TEXT')
  if (!columns.includes('share_role')) db.exec("ALTER TABLE items ADD COLUMN share_role TEXT NOT NULL DEFAULT 'comment'")
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS items_share_token ON items(share_token)')
}

// A company's look on its public pages: name, logo, colours, fonts, footer. A person keeps several
// (their company, each client); each space wears one, and its public pages and shared links show it.
db.exec(`
CREATE TABLE IF NOT EXISTS brands (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  website TEXT NOT NULL DEFAULT '',
  logo TEXT,
  logo_dark TEXT,
  icon TEXT,
  color TEXT NOT NULL DEFAULT '#111827',
  theme TEXT NOT NULL DEFAULT 'light',
  heading_font TEXT NOT NULL DEFAULT '',
  body_font TEXT NOT NULL DEFAULT '',
  footer TEXT NOT NULL DEFAULT '',
  links TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS brands_owner ON brands(owner_id);
-- A brand's pictures (logo, logo for dark backgrounds, icon): public, as the pages showing them are.
CREATE TABLE IF NOT EXISTS brand_files (
  id TEXT PRIMARY KEY,
  brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
-- Answers to a published form from people without an account, one per browser (its visitor cookie).
CREATE TABLE IF NOT EXISTS form_visitor_responses (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  visitor TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (item_id, visitor)
);
`)
if (!(db.prepare('PRAGMA table_info(spaces)').all() as Array<{ name: string }>).some((c) => c.name === 'brand_id')) {
  db.exec('ALTER TABLE spaces ADD COLUMN brand_id TEXT REFERENCES brands(id) ON DELETE SET NULL')
}
// A brand kit: a second colour, the page's colours (a light set and a dark set), the header, a cover
// band, a tagline, the footer's social links and contact address, and the cover and link-preview pictures.
{
  const columns = (db.prepare('PRAGMA table_info(brands)').all() as Array<{ name: string }>).map((c) => c.name)
  const add = (name: string, type: string) => columns.includes(name) || db.exec(`ALTER TABLE brands ADD COLUMN ${name} ${type}`)
  add('accent', "TEXT NOT NULL DEFAULT ''")
  add('palette', "TEXT NOT NULL DEFAULT '{}'")
  add('header', "TEXT NOT NULL DEFAULT '{}'")
  add('cover', "TEXT NOT NULL DEFAULT '{}'")
  add('tagline', "TEXT NOT NULL DEFAULT ''")
  add('social', "TEXT NOT NULL DEFAULT '[]'")
  add('email', "TEXT NOT NULL DEFAULT ''")
  add('cover_image', 'TEXT')
  add('share_image', 'TEXT')
}

// The notices each person has closed (web/src/lib/notices.ts): the getting-started guide, shown to
// new people, and the updates. Everyone who signed up before the guide existed is not new: their
// guide counts as closed.
if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notices_closed'").get()) {
  db.exec(`CREATE TABLE notices_closed (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notice_id TEXT NOT NULL,
    closed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, notice_id)
  )`)
  db.prepare("INSERT INTO notices_closed (user_id, notice_id, closed_at) SELECT id, 'guide', ? FROM users").run(Date.now())
}

// An item published to the web: its public address (/p/<slug>) and what the page offers.
{
  const columns = (db.prepare('PRAGMA table_info(items)').all() as Array<{ name: string }>).map((c) => c.name)
  if (!columns.includes('publish_slug')) db.exec('ALTER TABLE items ADD COLUMN publish_slug TEXT')
  if (!columns.includes('published_at')) db.exec('ALTER TABLE items ADD COLUMN published_at INTEGER')
  if (!columns.includes('publish_download')) db.exec('ALTER TABLE items ADD COLUMN publish_download INTEGER NOT NULL DEFAULT 0')
  if (!columns.includes('publish_copy')) db.exec('ALTER TABLE items ADD COLUMN publish_copy INTEGER NOT NULL DEFAULT 0')
  // The content's fingerprint when it was published, and the item's edit time then: a later change shows as "Publish changes".
  if (!columns.includes('publish_hash')) db.exec('ALTER TABLE items ADD COLUMN publish_hash TEXT')
  if (!columns.includes('publish_seen_at')) db.exec('ALTER TABLE items ADD COLUMN publish_seen_at INTEGER')
  // A design's boards (and their extra views) chosen to publish: JSON list of "<path>#<frame>".
  if (!columns.includes('publish_boards')) db.exec('ALTER TABLE items ADD COLUMN publish_boards TEXT')
  // The page without the brand's header and footer: only the item, on a padded page.
  if (!columns.includes('publish_plain')) db.exec('ALTER TABLE items ADD COLUMN publish_plain INTEGER NOT NULL DEFAULT 0')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS items_publish_slug ON items(publish_slug)')
}
// A database item's tables (with their fields, as JSON) and their records (values by field id, as JSON).
db.exec(`
CREATE TABLE IF NOT EXISTS db_tables (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position REAL NOT NULL,
  fields TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS db_tables_item ON db_tables(item_id, position);
CREATE TABLE IF NOT EXISTS db_records (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES db_tables(id) ON DELETE CASCADE,
  position REAL NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS db_records_table ON db_records(table_id, position);
`)
// Each record's page: the notes and text under its fields (Markdown), as in Notion.
{
  const columns = (db.prepare('PRAGMA table_info(db_records)').all() as Array<{ name: string }>).map((c) => c.name)
  if (!columns.includes('page')) db.exec('ALTER TABLE db_records ADD COLUMN page TEXT')
}

// A calendar's events, a row each: its day ("2026-11-04") or time ("2026-11-04T14:30"), its end (the last day,
// or the end time), and what it says.
db.exec(`
CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  start TEXT NOT NULL,
  end TEXT,
  location TEXT,
  notes TEXT,
  color TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS calendar_events_item ON calendar_events(item_id, start);
`)

// An invoice marked paid: the day the money arrived, the amount (its total then), a note and who marked it. One per
// invoice; removing it (a mistake) makes the invoice unpaid again. invoice_numbers: each space's last number.
// invoice_lists: where a space lists its invoices, one row each — a sheet's tab or a database's table.
db.exec(`
CREATE TABLE IF NOT EXISTS invoice_payments (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL UNIQUE REFERENCES items(id) ON DELETE CASCADE,
  paid_on TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  note TEXT,
  marked_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invoice_numbers (
  space_id TEXT PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE,
  last INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invoice_lists (
  space_id TEXT PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE,
  sheet TEXT,
  tab TEXT,
  database TEXT,
  tbl TEXT
);
`)

// Proposals were taken out (2026-11-05): their items (and, with them, their comments and versions) and their
// acceptances go. Runs once; afterwards there is nothing left to delete.
db.exec(`
DELETE FROM items WHERE type = 'proposal';
DROP TABLE IF EXISTS proposal_acceptances;
`)


// A 3D scene's objects, a row each: its shape, the group it is in (another object of the scene), its place
// in the list, its name, and the rest of it (where it sits, its size, its look, its motion) as JSON.
db.exec(`
CREATE TABLE IF NOT EXISTS scene_objects (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  parent_id TEXT,
  position INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  shape TEXT NOT NULL,
  spec TEXT NOT NULL DEFAULT '{}',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS scene_objects_item ON scene_objects(item_id, position);
`)

// The published version of an item, in parts (its pages, tabs, data, files): what its public page
// and Make a copy serve, until the owner publishes changes.
db.exec(`
CREATE TABLE IF NOT EXISTS published_parts (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  body BLOB NOT NULL,
  PRIMARY KEY (item_id, name)
);
`)

// Agents became members of spaces themselves (before, a key had its owner's access everywhere). The
// first time, each existing agent joins every space its owner is in, at most as an editor.
if ((db.prepare('SELECT COUNT(*) AS n FROM agent_members').get() as { n: number }).n === 0) {
  db.exec(`INSERT OR IGNORE INTO agent_members (space_id, agent_id, role, added_by, joined_at)
    SELECT m.space_id, k.id, CASE WHEN m.role IN ('owner', 'edit') THEN 'edit' ELSE m.role END, k.user_id, ${Date.now()}
    FROM api_keys k JOIN members m ON m.user_id = k.user_id`)
}

// The platform's own agent, "artifact": in every space, answering @mentions within the asker's access.
// It belongs to a system account nobody signs in as (its password is a hash of nothing known); its own
// key is never handed out — it works only with the key Folio makes for each @mention.
export const ARTIFACT_AGENT_ID = 'k_artifact'
export const ARTIFACT_OWNER_ID = 'u_folio_platform'
{
  const t = Date.now()
  db.prepare(`INSERT OR IGNORE INTO users (id, email, name, password_hash, color, created_at) VALUES (?, 'platform@folio.invalid', 'Artifacts', ?, '#3764e0', ?)`)
    .run(ARTIFACT_OWNER_ID, `!${crypto.randomBytes(32).toString('hex')}`, t)
  // The product was named Folio before Artifacts: the platform user made then keeps the old name.
  db.prepare(`UPDATE users SET name = 'Artifacts' WHERE id = ? AND name = 'Folio'`).run(ARTIFACT_OWNER_ID)
  db.prepare(`INSERT OR IGNORE INTO api_keys (id, user_id, name, key_hash, prefix, created_at, kind) VALUES (?, ?, 'artifact', ?, 'built-in', ?, 'artifact')`)
    .run(ARTIFACT_AGENT_ID, ARTIFACT_OWNER_ID, crypto.randomBytes(32).toString('hex'), t)
}

export const now = () => Date.now()
