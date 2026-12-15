export const SCHEMA_VERSION = 2;

/** Pending = legacy/new file awaiting a token. Detached = retained for undo or explicit recovery. */
export const SCHEMA_V2_SQL = `
ALTER TABLE attachments ADD COLUMN document_state TEXT NOT NULL DEFAULT 'pending' CHECK (document_state IN ('pending','active','detached'));
CREATE INDEX IF NOT EXISTS idx_attachments_document_state ON attachments(note_id, document_state);
`;

export const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  camera_x REAL NOT NULL DEFAULT 0,
  camera_y REAL NOT NULL DEFAULT 0,
  camera_z REAL NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  body_format TEXT NOT NULL DEFAULT 'markdown',
  body TEXT NOT NULL DEFAULT '',
  preview TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notes_workspace ON notes(workspace_id, updated_at);

CREATE TABLE IF NOT EXISTS placements (
  note_id TEXT PRIMARY KEY NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL DEFAULT 208,
  height REAL NOT NULL DEFAULT 104,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_placements_workspace ON placements(workspace_id);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'file', 'sketch')),
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL DEFAULT '',
  local_uri TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_note ON attachments(note_id);
CREATE INDEX IF NOT EXISTS idx_attachments_workspace ON attachments(workspace_id);

CREATE TABLE IF NOT EXISTS sketches (
  attachment_id TEXT PRIMARY KEY NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
  format_version INTEGER NOT NULL DEFAULT 1,
  source_uri TEXT NOT NULL,
  preview_uri TEXT,
  width REAL NOT NULL,
  height REAL NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS geometry_elements (
  id TEXT PRIMARY KEY NOT NULL,
  sketch_id TEXT NOT NULL REFERENCES sketches(attachment_id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('segment', 'circle', 'arc')),
  params_json TEXT NOT NULL,
  style_json TEXT NOT NULL DEFAULT '{}',
  z INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_elements_sketch ON geometry_elements(sketch_id, z);

CREATE TABLE IF NOT EXISTS edges (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  directed INTEGER NOT NULL DEFAULT 0,
  provenance TEXT NOT NULL DEFAULT 'manual',
  dedup_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(workspace_id, dedup_key)
);
CREATE INDEX IF NOT EXISTS idx_edges_workspace ON edges(workspace_id);
CREATE INDEX IF NOT EXISTS idx_edges_source ON edges(workspace_id, source_id);
CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(workspace_id, target_id);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  directed INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  engine TEXT NOT NULL,
  source_revision INTEGER NOT NULL,
  target_revision INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_suggestions_workspace ON suggestions(workspace_id, status);
`;

export const FTS_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  note_id UNINDEXED,
  workspace_id UNINDEXED,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);
`;
