import { Database } from 'bun:sqlite';
import {
  FTS_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_V4_SQL,
  SCHEMA_VERSION,
} from '../../src/infrastructure/db/schema';

/** Marca de tiempo fija para pruebas deterministas. */
export const DEFAULT_TIMESTAMP = '2024-01-01T00:00:00.000Z';

/** Migraciones en el mismo orden en que `database.ts` las aplica. */
export const MIGRATIONS: readonly { version: number; sql: string }[] = [
  { version: 1, sql: SCHEMA_V1_SQL },
  { version: 2, sql: SCHEMA_V2_SQL },
  { version: 3, sql: SCHEMA_V3_SQL },
  { version: 4, sql: SCHEMA_V4_SQL },
];

export interface OpenTestDatabaseOptions {
  foreignKeys?: boolean;
  fts?: boolean;
}

export interface MigrationOptions extends OpenTestDatabaseOptions {
  /** Última versión a aplicar (por defecto `SCHEMA_VERSION`). */
  upTo?: number;
  /** Valor de `PRAGMA user_version`; por defecto el de la última migración aplicada. */
  userVersion?: number;
}

/** Aplica las migraciones del esquema hasta `upTo`, igual que `openAndMigrate`. */
export function applyMigrations(db: Database, options: MigrationOptions = {}): void {
  const { upTo = SCHEMA_VERSION, foreignKeys = true, fts = false, userVersion = upTo } = options;
  db.exec(`PRAGMA foreign_keys = ${foreignKeys ? 'ON' : 'OFF'};`);
  for (const migration of MIGRATIONS) {
    if (migration.version <= upTo) db.exec(migration.sql);
  }
  db.exec(`PRAGMA user_version = ${userVersion};`);
  if (fts) db.exec(FTS_SQL);
}

/** Abre SQLite en memoria con el esquema completo (v1..vN + FTS5) y FK activas. */
export function openTestDatabase(options: OpenTestDatabaseOptions = {}): Database {
  const { foreignKeys = true, fts = true } = options;
  const db = new Database(':memory:');
  try {
    applyMigrations(db, { foreignKeys, fts, upTo: SCHEMA_VERSION, userVersion: SCHEMA_VERSION });
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

export function addWorkspace(db: Database, id: string, name = id, at = DEFAULT_TIMESTAMP): void {
  db.prepare('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, name, at, at);
}

export interface AddNoteOptions {
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  bodyFormat?: string;
  preview?: string;
  revision?: number;
}

/** Inserta una nota con su colocación en el lienzo. */
export function addNote(
  db: Database,
  id: string,
  workspaceId: string,
  body = '',
  options: AddNoteOptions = {},
): void {
  const createdAt = options.createdAt ?? DEFAULT_TIMESTAMP;
  const updatedAt = options.updatedAt ?? createdAt;
  db.prepare(
    `INSERT INTO notes (id, workspace_id, body_format, body, preview, revision, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    workspaceId,
    options.bodyFormat ?? 'markdown',
    body,
    options.preview ?? '',
    options.revision ?? 1,
    createdAt,
    updatedAt,
    options.deletedAt ?? null,
  );
  db.prepare(
    `INSERT INTO placements (note_id, workspace_id, x, y, width, height, updated_at)
     VALUES (?, ?, 0, 0, 208, 104, ?)`,
  ).run(id, workspaceId, createdAt);
}

export type TestAttachmentKind = 'image' | 'file' | 'sketch';
export type TestDocumentState = 'pending' | 'active' | 'detached';

export interface AddAttachmentOptions {
  kind?: TestAttachmentKind;
  createdAt?: string;
  documentState?: TestDocumentState;
  localUri?: string;
  name?: string;
  mime?: string;
  size?: number;
  sha256?: string;
  altText?: string;
}

export function addAttachment(
  db: Database,
  id: string,
  workspaceId: string,
  noteId: string,
  options: AddAttachmentOptions = {},
): void {
  const kind = options.kind ?? 'image';
  db.prepare(
    `INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, size, sha256, local_uri, alt_text, created_at, document_state)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    workspaceId,
    noteId,
    kind,
    options.name ?? id,
    options.mime ?? 'application/octet-stream',
    options.size ?? 1,
    options.sha256 ?? '',
    options.localUri ?? `${id}.bin`,
    options.altText ?? '',
    options.createdAt ?? DEFAULT_TIMESTAMP,
    options.documentState ?? 'active',
  );
}

export function addSketch(db: Database, attachmentId: string, updatedAt = DEFAULT_TIMESTAMP): void {
  db.prepare(
    'INSERT INTO sketches (attachment_id, format_version, source_uri, preview_uri, width, height, updated_at) VALUES (?, 1, ?, NULL, 100, 100, ?)',
  ).run(attachmentId, `${attachmentId}.json`, updatedAt);
}

export function addTag(
  db: Database,
  workspaceId: string,
  noteId: string,
  key: string,
  label = key,
): void {
  db.prepare(
    'INSERT INTO note_tags (workspace_id, note_id, tag_key, tag_label) VALUES (?, ?, ?, ?)',
  ).run(workspaceId, noteId, key, label);
}

export interface AddEdgeOptions {
  type?: string;
  directed?: boolean;
  provenance?: string;
  dedupKey?: string;
  createdAt?: string;
}

export function addEdge(
  db: Database,
  id: string,
  workspaceId: string,
  sourceId: string,
  targetId: string,
  options: AddEdgeOptions = {},
): void {
  const directed = options.directed ?? false;
  db.prepare(
    `INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    workspaceId,
    sourceId,
    targetId,
    options.type ?? 'relacionada',
    directed ? 1 : 0,
    options.provenance ?? 'manual',
    options.dedupKey ?? `${directed ? 'd' : 'u'}:${sourceId}:${targetId}`,
    options.createdAt ?? DEFAULT_TIMESTAMP,
  );
}

export function addSuggestion(
  db: Database,
  id: string,
  workspaceId: string,
  sourceId: string,
  targetId: string,
  options: { status?: 'pending' | 'accepted' | 'rejected'; createdAt?: string; updatedAt?: string } = {},
): void {
  const at = options.createdAt ?? DEFAULT_TIMESTAMP;
  db.prepare(
    `INSERT INTO suggestions (id, workspace_id, source_id, target_id, type, directed, reason, engine, source_revision, target_revision, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'relacionada', 0, 'motivo', 'local', 1, 1, ?, ?, ?)`,
  ).run(id, workspaceId, sourceId, targetId, options.status ?? 'pending', at, options.updatedAt ?? at);
}

export function countRows(db: Database, table: string, where = '1 = 1', ...params: (string | number | null)[]): number {
  const row = db.query(`SELECT COUNT(*) AS total FROM ${table} WHERE ${where}`).get(...params) as { total: number };
  return row.total;
}

export function tableSql(db: Database, name: string): string | null {
  const row = db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as { sql: string | null } | null;
  return row?.sql ?? null;
}

export function schemaNames(db: Database): string[] {
  return (db.query('SELECT name FROM sqlite_master WHERE name IS NOT NULL ORDER BY name').all() as { name: string }[])
    .map((row) => row.name);
}

export function columnNames(db: Database, table: string): string[] {
  return (db.query(`PRAGMA table_info('${table}')`).all() as { name: string }[]).map((row) => row.name);
}

export { SCHEMA_VERSION };
