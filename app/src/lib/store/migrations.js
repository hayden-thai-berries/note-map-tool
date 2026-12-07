// Numbered SQL migrations for the local SQLite file (ADR 0006). Browser-safe: no Node imports.
// Ported from the former Supabase schema (ADR 0005, history) without user_id, RLS, snapshots and ai_settings.
export const SHEETS_MAP_APP_ID = 0x53484d50;

export const MIGRATIONS = [`
CREATE TABLE maps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  ticket_next_id INTEGER NOT NULL DEFAULT 1,
  ticket_extra TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(ticket_extra)),
  meta TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(meta)),
  base_hash TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE departments (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, name TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(text) AND json_type(text) = 'array'),
  sort REAL NOT NULL,
  PRIMARY KEY (map_id, id)
);
CREATE TABLE members (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, department_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (trim(name) <> ''),
  role TEXT, email TEXT, sort REAL NOT NULL,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, department_id) REFERENCES departments (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE functions (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, department_id TEXT NOT NULL, title TEXT,
  note TEXT NOT NULL DEFAULT '', sort REAL NOT NULL,
  PRIMARY KEY (map_id, id),
  UNIQUE (map_id, id, department_id),
  FOREIGN KEY (map_id, department_id) REFERENCES departments (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE removals (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('sheet','app','link','ticket','flow','flowlink','step','note')),
  label TEXT NOT NULL, removed_at TEXT NOT NULL, flow_id TEXT, sort REAL NOT NULL,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, flow_id) REFERENCES flows (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE cards (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('sheet','app')),
  name TEXT NOT NULL, department_id TEXT, function_id TEXT,
  owner TEXT NOT NULL DEFAULT '', owner_member_id TEXT,
  details TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(details) AND json_type(details) = 'array'),
  crit TEXT, url TEXT, note TEXT NOT NULL DEFAULT '',
  type TEXT CHECK (type IN ('doc','excel','pdf','other')),
  used_by TEXT CHECK (used_by IS NULL OR (json_valid(used_by) AND json_type(used_by) = 'array')),
  sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, department_id) REFERENCES departments (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, function_id, department_id) REFERENCES functions (map_id, id, department_id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, owner_member_id) REFERENCES members (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT app_card_has_no_department CHECK (kind = 'sheet' OR (department_id IS NULL AND function_id IS NULL AND type IS NULL)),
  CONSTRAINT function_needs_department CHECK (function_id IS NULL OR department_id IS NOT NULL)
);
CREATE TABLE card_docs (
  map_id TEXT NOT NULL, card_id TEXT NOT NULL, pos INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL CHECK (trim(url) <> ''),
  PRIMARY KEY (map_id, card_id, pos),
  FOREIGN KEY (map_id, card_id) REFERENCES cards (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE links (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, from_card_id TEXT, from_name TEXT, to_card_id TEXT, to_name TEXT,
  label TEXT NOT NULL DEFAULT '', sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, from_card_id) REFERENCES cards (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, to_card_id) REFERENCES cards (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT link_has_start CHECK (from_card_id IS NOT NULL OR nullif(from_name, '') IS NOT NULL),
  CONSTRAINT link_has_end CHECK (to_card_id IS NOT NULL OR nullif(to_name, '') IS NOT NULL)
);
CREATE TABLE flows (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, title TEXT NOT NULL, every TEXT NOT NULL DEFAULT '', note TEXT,
  layout TEXT CHECK (layout IN ('swimlane','free')),
  brief TEXT, draft TEXT,
  teams TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(teams) AND json_type(teams) = 'array'),
  unreadable TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(unreadable) AND json_type(unreadable) = 'array'),
  sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE flow_steps (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, flow_id TEXT NOT NULL, team TEXT NOT NULL, title TEXT NOT NULL,
  day TEXT, sheet_id TEXT, sheet_name TEXT, ticket TEXT, note TEXT NOT NULL DEFAULT '',
  standalone INTEGER CHECK (standalone IN (0,1)),
  kind TEXT CHECK (kind IN ('start','end','decision')),
  shape TEXT CHECK (shape IN ('rect','rounded','pill','diamond','entity')),
  x REAL, y REAL, w REAL, h REAL,
  sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  UNIQUE (map_id, id, flow_id),
  FOREIGN KEY (map_id, flow_id) REFERENCES flows (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, sheet_id) REFERENCES cards (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE step_arrows (
  map_id TEXT NOT NULL, step_id TEXT NOT NULL,
  dir TEXT NOT NULL CHECK (dir IN ('trigger','back')),
  pos INTEGER NOT NULL, to_step_id TEXT, to_team TEXT, msg TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (map_id, step_id, dir, pos),
  FOREIGN KEY (map_id, step_id) REFERENCES flow_steps (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, to_step_id) REFERENCES flow_steps (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE flow_notes (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, flow_id TEXT NOT NULL, step_id TEXT, text TEXT NOT NULL,
  x REAL NOT NULL, y REAL NOT NULL, sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, flow_id) REFERENCES flows (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, step_id, flow_id) REFERENCES flow_steps (map_id, id, flow_id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE flow_links (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, from_flow_id TEXT NOT NULL, to_flow_id TEXT NOT NULL, from_step_id TEXT,
  label TEXT NOT NULL DEFAULT '', sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, from_flow_id) REFERENCES flows (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, to_flow_id) REFERENCES flows (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, from_step_id, from_flow_id) REFERENCES flow_steps (map_id, id, flow_id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT flow_link_not_to_itself CHECK (from_flow_id <> to_flow_id)
);
CREATE TABLE tickets (
  map_id TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
  id TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT '', url TEXT, target_card_id TEXT, target_department_id TEXT,
  target_raw TEXT, notes TEXT, description TEXT, priority TEXT, project TEXT,
  former_ids TEXT CHECK (former_ids IS NULL OR (json_valid(former_ids) AND json_type(former_ids) = 'array')),
  requested_by TEXT, requested TEXT, decision TEXT, blocked TEXT,
  updated TEXT NOT NULL DEFAULT '', sort REAL NOT NULL, removal_id TEXT,
  PRIMARY KEY (map_id, id),
  FOREIGN KEY (map_id, target_card_id) REFERENCES cards (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, target_department_id) REFERENCES departments (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (map_id, removal_id) REFERENCES removals (map_id, id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT ticket_one_target CHECK (target_card_id IS NULL OR target_department_id IS NULL)
);
CREATE TABLE ticket_logs (
  map_id TEXT NOT NULL, ticket_id TEXT NOT NULL, pos INTEGER NOT NULL,
  date TEXT NOT NULL DEFAULT '', hours REAL, note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (map_id, ticket_id, pos),
  FOREIGN KEY (map_id, ticket_id) REFERENCES tickets (map_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
`, `
ALTER TABLE ticket_logs ADD COLUMN start_time TEXT;
ALTER TABLE ticket_logs ADD COLUMN end_time TEXT;
`];

export const SCHEMA_VERSION = MIGRATIONS.length;

/* Apply the migrations above the file's user_version, each in its own transaction. Safe to run twice. */
export function migrate(driver, migrations = MIGRATIONS) {
  const current = driver.all('PRAGMA user_version')[0].user_version;
  for (let i = current; i < migrations.length; i++) {
    driver.exec('BEGIN');
    try {
      driver.exec(migrations[i]);
      driver.exec(`PRAGMA user_version = ${i + 1}`);
      driver.exec('COMMIT');
    } catch (e) {
      driver.exec('ROLLBACK');
      throw e;
    }
  }
  driver.exec(`PRAGMA application_id = ${SHEETS_MAP_APP_ID}`);
  driver.exec(`PRAGMA user_version = ${Math.max(current, migrations.length)}`);
}
