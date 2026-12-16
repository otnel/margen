import { noteLinks } from '../../domain/knowledge';
import { normalizeText } from '../../domain/text';

export const SCHEMA_VERSION = 4;

/** Versión de los datos derivados de FTS/etiquetas; cambiarla fuerza una reparación en segundo plano. */
export const FTS_INDEX_VERSION = '4';
export const NOTE_TAGS_INDEX_VERSION = '3';

/** Pending = legacy/new file awaiting a token. Detached = retained for undo or explicit recovery. */
export const SCHEMA_V2_SQL = `
ALTER TABLE attachments ADD COLUMN document_state TEXT NOT NULL DEFAULT 'pending' CHECK (document_state IN ('pending','active','detached'));
CREATE INDEX IF NOT EXISTS idx_attachments_document_state ON attachments(note_id, document_state);
`;

export const SCHEMA_V3_SQL = `
CREATE TABLE IF NOT EXISTS note_tags (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag_key TEXT NOT NULL,
  tag_label TEXT NOT NULL,
  PRIMARY KEY (workspace_id, note_id, tag_key)
);
CREATE INDEX IF NOT EXISTS idx_note_tags_lookup ON note_tags(workspace_id, tag_key, note_id);
CREATE INDEX IF NOT EXISTS idx_note_tags_note ON note_tags(note_id);
CREATE INDEX IF NOT EXISTS idx_attachments_note_state_kind ON attachments(note_id, document_state, kind, created_at);
`;

/**
 * Mapa `note_id -> rowid` de `notes_fts`. `note_id` es UNINDEXED dentro de FTS5, así que
 * borrar por `note_id` obliga a recorrer toda la tabla; borrar por `rowid` es O(log n).
 * La migración no rellena el mapa (la tabla FTS puede no existir todavía); `database.ts`
 * lo adopta o reconstruye de forma incremental al arrancar.
 */
export const SCHEMA_V4_SQL = `
CREATE TABLE IF NOT EXISTS notes_fts_map (
  note_id TEXT PRIMARY KEY NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  fts_rowid INTEGER NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_notes_fts_map_workspace ON notes_fts_map(workspace_id);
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

/** Tags de una nota, normalizadas igual que `noteLinks` (código y URLs quedan fuera). */
export function tagRowsForBody(body: string): { key: string; label: string }[] {
  return [...noteLinks(body).tags].map(([key, label]) => ({ key, label }));
}

/** Clave normalizada de una etiqueta: `#Árbol` → `#arbol`, igual que `note_tags.tag_key`. */
export function normalizeTagKey(tag: string): string {
  return normalizeText(tag.trim());
}

/** Prefijo normalizado para consultar etiquetas; siempre empieza por `#` (`''` → `'#'`). */
export function normalizeTagPrefix(prefix: string): string {
  return `#${normalizeTagKey(prefix).replace(/^#+/, '')}`;
}

/** Límite superior exclusivo para un rango de prefijo con intercalación binaria de SQLite. */
export function tagPrefixUpperBound(normalizedPrefix: string): string {
  return `${normalizedPrefix}\u{10FFFF}`;
}

/** Comprueba de forma barata que `notes`, `notes_fts` y su mapa tienen el mismo número de filas. */
export function ftsIndexCountsMatch(notesCount: number, ftsCount: number, mapCount: number): boolean {
  return notesCount === ftsCount && ftsCount === mapCount;
}

/** Consulta FTS5 segura: cada token se entrecomilla y solo se añade el prefijo fuera de comillas. */
export function buildFtsMatchQuery(query: string): string | null {
  const tokens = normalizeText(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  const unique: string[] = [];
  for (const token of tokens) {
    if (!unique.includes(token)) unique.push(token);
    if (unique.length >= 8) break;
  }
  if (!unique.length) return null;
  return unique.map((token) => `"${token.replace(/"/g, '""')}"*`).join(' AND ');
}

/** Consulta FTS5 para sugerencias: coincide con cualquiera de los términos ya extraídos. */
export function buildAnyTermFtsQuery(terms: readonly string[]): string | null {
  const unique: string[] = [];
  for (const term of terms) {
    const token = normalizeText(term).replace(/[^\p{L}\p{N}]+/gu, '');
    if (!token || unique.includes(token)) continue;
    unique.push(token);
    if (unique.length >= 12) break;
  }
  if (!unique.length) return null;
  return unique.map((token) => `"${token.replace(/"/g, '""')}"`).join(' OR ');
}

/** Patrón LIKE literal (escapa comodines de SQLite con `ESCAPE '!'`). */
export function buildLikePattern(query: string): string {
  return `%${query.toLowerCase().replace(/[!%_]/g, '!$&')}%`;
}

/** La consulta del grafo ya no necesita parámetros propios; se conserva por compatibilidad. */
export function graphScopeParams(_workspaceId: string): string[] {
  return [];
}

/**
 * Resumen de adjuntos por nota mediante subconsultas escalares que usan
 * `idx_attachments_note_state_kind(note_id, document_state, kind, created_at)`.
 * Evita escanear/grupar todos los adjuntos del espacio (y los `ROW_NUMBER()`) en cada consulta.
 */
export const GRAPH_NOTE_COLUMNS = `
  n.id, n.workspace_id, n.body_format, n.body, n.preview, n.revision, n.created_at, n.updated_at, n.deleted_at,
  p.x, p.y, p.width, p.height,
  COALESCE((
    SELECT COUNT(*) FROM attachments a INDEXED BY idx_attachments_note_state_kind
    WHERE a.note_id = n.id AND a.workspace_id = n.workspace_id AND a.document_state <> 'detached'
  ), 0) AS attachment_count,
  (
    SELECT a.local_uri FROM attachments a INDEXED BY idx_attachments_note_state_kind
    WHERE a.note_id = n.id AND a.workspace_id = n.workspace_id AND a.document_state <> 'detached' AND a.kind = 'image'
    ORDER BY a.created_at ASC, a.id ASC LIMIT 1
  ) AS image_uri,
  COALESCE((
    SELECT COUNT(*) FROM attachments a INDEXED BY idx_attachments_note_state_kind
    WHERE a.note_id = n.id AND a.workspace_id = n.workspace_id AND a.document_state <> 'detached' AND a.kind = 'sketch'
  ), 0) AS sketch_count,
  (
    SELECT a.id FROM attachments a INDEXED BY idx_attachments_note_state_kind
    JOIN sketches s ON s.attachment_id = a.id
    WHERE a.note_id = n.id AND a.workspace_id = n.workspace_id AND a.document_state <> 'detached' AND a.kind = 'sketch'
    ORDER BY a.created_at ASC, a.id ASC LIMIT 1
  ) AS sketch_attachment_id,
  (
    SELECT s.updated_at FROM attachments a INDEXED BY idx_attachments_note_state_kind
    JOIN sketches s ON s.attachment_id = a.id
    WHERE a.note_id = n.id AND a.workspace_id = n.workspace_id AND a.document_state <> 'detached' AND a.kind = 'sketch'
    ORDER BY a.created_at ASC, a.id ASC LIMIT 1
  ) AS sketch_updated_at
`;

/** Se conserva vacío por compatibilidad: los adjuntos se resuelven por nota en `GRAPH_NOTE_COLUMNS`. */
export const GRAPH_NOTE_JOINS = '';

export const GRAPH_NOTE_SELECT = `
  SELECT ${GRAPH_NOTE_COLUMNS}
  FROM notes n
  JOIN placements p ON p.note_id = n.id
  ${GRAPH_NOTE_JOINS}
`;

export function tagGraphSearchQuery(): string {
  return `
    SELECT ${GRAPH_NOTE_COLUMNS}
    FROM note_tags t INDEXED BY idx_note_tags_lookup
    JOIN notes n ON n.id = t.note_id AND n.workspace_id = t.workspace_id
    JOIN placements p ON p.note_id = n.id
    WHERE t.workspace_id = ? AND t.tag_key = ? AND n.workspace_id = ? AND n.deleted_at IS NULL
    ORDER BY n.updated_at DESC, n.id
    LIMIT ? OFFSET ?
  `;
}

export function ftsGraphSearchQuery(): string {
  return `
    SELECT ${GRAPH_NOTE_COLUMNS}
    FROM notes_fts
    JOIN notes n ON n.id = notes_fts.note_id AND n.workspace_id = notes_fts.workspace_id
    JOIN placements p ON p.note_id = n.id
    WHERE notes_fts MATCH ? AND notes_fts.workspace_id = ? AND n.workspace_id = ? AND n.deleted_at IS NULL
    ORDER BY bm25(notes_fts) ASC, n.updated_at DESC
    LIMIT ? OFFSET ?
  `;
}

export function likeGraphSearchQuery(): string {
  return `
    ${GRAPH_NOTE_SELECT}
    WHERE n.workspace_id = ? AND n.deleted_at IS NULL AND lower(n.body) LIKE ? ESCAPE '!'
    ORDER BY n.updated_at DESC, n.id
    LIMIT ? OFFSET ?
  `;
}

/** Candidatas de etiqueta por prefijo normalizado; `count` = notas activas con esa etiqueta. */
export function tagCandidatesQuery(): string {
  return `
    SELECT MAX(t.tag_label) AS tag, COUNT(*) AS count
    FROM note_tags t INDEXED BY idx_note_tags_lookup
    JOIN notes n ON n.id = t.note_id AND n.workspace_id = t.workspace_id
    WHERE t.workspace_id = ? AND t.tag_key >= ? AND t.tag_key < ? AND n.deleted_at IS NULL
    GROUP BY t.tag_key
    ORDER BY count DESC, t.tag_key ASC
    LIMIT ?
  `;
}
