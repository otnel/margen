import {
  getDb,
  hasFtsTable,
  isFtsAvailable,
  isNoteTagsReady,
  replaceNoteFts,
  replaceNoteTags,
  runWrite,
  withWriteTransaction,
} from './database';
import {
  GRAPH_NOTE_SELECT,
  buildAnyTermFtsQuery,
  buildFtsMatchQuery,
  buildLikePattern,
  ftsGraphSearchQuery,
  graphScopeParams,
  likeGraphSearchQuery,
  tagGraphSearchQuery,
} from './schema';
import { canvasEdges, noteLinks } from '@/domain/knowledge';
import { deriveSummary, normalizeText } from '@/domain/text';
import { findMediaRanges, referencedAttachmentIds } from '@/domain/mediaTokens';
import { nextAttachmentDocumentState } from '@/domain/documentHistory';
import { newId } from '@/domain/ids';
import { createEdge, type CreateEdgeInput } from '@/domain/graph';
import {
  extractTerms,
  generateSuggestions,
  draftToSuggestion,
  type SuggestionDraft,
} from '@/domain/suggestions';
import { sanitizeElement } from '@/domain/geometry';
import type {
  Attachment,
  CameraState,
  Edge,
  EdgeType,
  GeometryElement,
  Note,
  NoteWithPlacement,
  Placement,
  SketchMeta,
  Suggestion,
  Workspace,
} from '@/domain/types';

const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Row types & mappers
// ---------------------------------------------------------------------------

interface WorkspaceRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  camera_x: number;
  camera_y: number;
  camera_z: number;
}

interface NoteRow {
  id: string;
  workspace_id: string;
  body_format: string;
  body: string;
  preview: string;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface GraphNoteRow extends NoteRow {
  x: number;
  y: number;
  width: number;
  height: number;
  attachment_count: number;
  image_uri: string | null;
  sketch_count: number;
  sketch_attachment_id: string | null;
  sketch_updated_at: string | null;
}

interface EdgeRow {
  id: string;
  workspace_id: string;
  source_id: string;
  target_id: string;
  type: string;
  directed: number;
  provenance: string;
  dedup_key: string;
  created_at: string;
}

interface SuggestionRow {
  id: string;
  workspace_id: string;
  source_id: string;
  target_id: string;
  type: string;
  directed: number;
  reason: string;
  engine: string;
  source_revision: number;
  target_revision: number;
  status: string;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  id: string;
  workspace_id: string;
  note_id: string;
  kind: string;
  name: string;
  mime: string;
  size: number;
  sha256: string;
  local_uri: string;
  document_state: NonNullable<Attachment['documentState']>;
  alt_text: string;
  created_at: string;
}

interface SketchRow {
  attachment_id: string;
  format_version: number;
  source_uri: string;
  preview_uri: string | null;
  width: number;
  height: number;
  updated_at: string;
}

interface ElementRow {
  id: string;
  sketch_id: string;
  type: string;
  params_json: string;
  style_json: string;
  z: number;
  revision: number;
  created_at: string;
  updated_at: string;
}

function mapWorkspace(row: WorkspaceRow): Workspace {
  return { id: row.id, name: row.name, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapNote(row: NoteRow): Note {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    bodyFormat: 'markdown',
    body: row.body,
    preview: row.preview,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapGraphNote(row: GraphNoteRow): NoteWithPlacement {
  return {
    ...mapNote(row),
    placement: {
      noteId: row.id,
      workspaceId: row.workspace_id,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
    },
    attachmentCount: row.attachment_count,
    imageUri: row.image_uri,
    hasSketch: row.sketch_count > 0,
    sketchAttachmentId: row.sketch_attachment_id,
    sketchUpdatedAt: row.sketch_updated_at,
  };
}

function mapEdge(row: EdgeRow): Edge {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceId: row.source_id,
    targetId: row.target_id,
    type: row.type as EdgeType,
    directed: row.directed === 1,
    provenance: row.provenance === 'sugerencia' ? 'sugerencia' : 'manual',
    createdAt: row.created_at,
  };
}

function mapSuggestion(row: SuggestionRow): Suggestion {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceId: row.source_id,
    targetId: row.target_id,
    type: row.type as EdgeType,
    directed: row.directed === 1,
    reason: row.reason,
    engine: row.engine,
    sourceRevision: row.source_revision,
    targetRevision: row.target_revision,
    status: row.status as Suggestion['status'],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    noteId: row.note_id,
    kind: row.kind as Attachment['kind'],
    name: row.name,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
    localUri: row.local_uri,
    documentState: row.document_state,
    altText: row.alt_text,
    createdAt: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSetting(key: string): Promise<string | null> {
  const row = await getDb().getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await runWrite((db) => db.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  ));
}

// ---------------------------------------------------------------------------
// Workspaces
// ---------------------------------------------------------------------------

function cleanWorkspaceName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!clean) throw new Error('Escribe un nombre para el espacio.');
  return clean;
}

export async function listWorkspaces(): Promise<Workspace[]> {
  const rows = await getDb().getAllAsync<WorkspaceRow>('SELECT * FROM workspaces ORDER BY created_at ASC, name ASC');
  return rows.map(mapWorkspace);
}

export async function getWorkspace(id: string): Promise<Workspace | null> {
  const row = await getDb().getFirstAsync<WorkspaceRow>('SELECT * FROM workspaces WHERE id = ?', [id]);
  return row ? mapWorkspace(row) : null;
}

export async function createWorkspace(name: string): Promise<Workspace> {
  const clean = cleanWorkspaceName(name);
  const now = nowIso();
  const workspace: Workspace = { id: newId('ws'), name: clean, createdAt: now, updatedAt: now };
  await runWrite((db) => db.runAsync('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
    workspace.id,
    workspace.name,
    workspace.createdAt,
    workspace.updatedAt,
  ]));
  return workspace;
}

export async function ensureDefaultWorkspace(): Promise<Workspace> {
  return withWriteTransaction(async (txn) => {
    const existing = await txn.getFirstAsync<WorkspaceRow>(
      'SELECT * FROM workspaces ORDER BY created_at ASC, name ASC LIMIT 1',
    );
    if (existing) return mapWorkspace(existing);
    const now = nowIso();
    const workspace: Workspace = { id: newId('ws'), name: 'Personal', createdAt: now, updatedAt: now };
    await txn.runAsync('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      workspace.id,
      workspace.name,
      workspace.createdAt,
      workspace.updatedAt,
    ]);
    return workspace;
  });
}

export async function renameWorkspace(id: string, name: string): Promise<void> {
  const clean = cleanWorkspaceName(name);
  const result = await runWrite((db) => db.runAsync('UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ?', [clean, nowIso(), id]));
  if (result.changes === 0) throw new Error('El espacio ya no existe.');
}

export async function deleteWorkspace(id: string): Promise<{ localUris: string[] }> {
  const uris: string[] = [];
  await withWriteTransaction(async (txn) => {
    const total = await txn.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM workspaces');
    if ((total?.count ?? 0) <= 1) throw new Error('Debe existir al menos un espacio.');
    const atts = await txn.getAllAsync<{ local_uri: string }>('SELECT local_uri FROM attachments WHERE workspace_id = ?', [id]);
    uris.push(...atts.map((a) => a.local_uri));
    const sketches = await txn.getAllAsync<{ source_uri: string; preview_uri: string | null }>(
      'SELECT s.source_uri, s.preview_uri FROM sketches s JOIN attachments a ON a.id = s.attachment_id WHERE a.workspace_id = ?',
      [id],
    );
    for (const s of sketches) {
      uris.push(s.source_uri);
      if (s.preview_uri) uris.push(s.preview_uri);
    }
    if (hasFtsTable()) {
      await txn.runAsync(
        'DELETE FROM notes_fts WHERE workspace_id = ? OR note_id IN (SELECT id FROM notes WHERE workspace_id = ?)',
        [id, id],
      );
    }
    await txn.runAsync(
      'DELETE FROM note_tags WHERE workspace_id = ? OR note_id IN (SELECT id FROM notes WHERE workspace_id = ?)',
      [id, id],
    );
    await txn.runAsync(
      'DELETE FROM geometry_elements WHERE sketch_id IN (SELECT a.id FROM attachments a WHERE a.workspace_id = ?)',
      [id],
    );
    await txn.runAsync(
      'DELETE FROM sketches WHERE attachment_id IN (SELECT id FROM attachments WHERE workspace_id = ?)',
      [id],
    );
    await txn.runAsync('DELETE FROM attachments WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM placements WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM suggestions WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM edges WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM notes WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM workspaces WHERE id = ?', [id]);
  });
  return { localUris: [...new Set(uris)] };
}

export async function getCamera(workspaceId: string): Promise<CameraState> {
  const row = await getDb().getFirstAsync<{ camera_x: number; camera_y: number; camera_z: number }>(
    'SELECT camera_x, camera_y, camera_z FROM workspaces WHERE id = ?',
    [workspaceId],
  );
  if (!row) return { x: 0, y: 0, z: 1 };
  const z = Number.isFinite(row.camera_z) && row.camera_z > 0 ? row.camera_z : 1;
  return {
    x: Number.isFinite(row.camera_x) ? row.camera_x : 0,
    y: Number.isFinite(row.camera_y) ? row.camera_y : 0,
    z,
  };
}

export async function saveCamera(workspaceId: string, camera: CameraState): Promise<void> {
  if (!Number.isFinite(camera.x) || !Number.isFinite(camera.y) || !Number.isFinite(camera.z) || camera.z <= 0) return;
  await runWrite((db) => db.runAsync('UPDATE workspaces SET camera_x = ?, camera_y = ?, camera_z = ? WHERE id = ?', [
    camera.x,
    camera.y,
    camera.z,
    workspaceId,
  ]));
}

// ---------------------------------------------------------------------------
// Notes & placements
// ---------------------------------------------------------------------------

export interface WorkspaceGraph {
  notes: NoteWithPlacement[];
  edges: Edge[];
}

export async function loadWorkspaceGraph(workspaceId: string): Promise<WorkspaceGraph> {
  const db = getDb();
  const noteRows = await db.getAllAsync<GraphNoteRow>(
    `${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL ORDER BY n.created_at ASC`,
    [...graphScopeParams(workspaceId), workspaceId],
  );
  const edgeRows = await db.getAllAsync<EdgeRow>('SELECT * FROM edges WHERE workspace_id = ? ORDER BY created_at ASC', [workspaceId]);
  return { notes: noteRows.map(mapGraphNote), edges: edgeRows.map(mapEdge) };
}

export async function getNote(noteId: string): Promise<Note | null> {
  const row = await getDb().getFirstAsync<NoteRow>('SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL', [noteId]);
  return row ? mapNote(row) : null;
}

export interface NoteWithPlacementRecord {
  note: Note;
  placement: Placement;
}

export async function getNoteWithPlacement(noteId: string, workspaceId?: string): Promise<NoteWithPlacementRecord | null> {
  const db = getDb();
  let scope = workspaceId;
  if (!scope) {
    const owner = await db.getFirstAsync<{ workspace_id: string }>('SELECT workspace_id FROM notes WHERE id = ? AND deleted_at IS NULL', [noteId]);
    if (!owner) return null;
    scope = owner.workspace_id;
  }
  const row = await db.getFirstAsync<GraphNoteRow>(
    `${GRAPH_NOTE_SELECT} WHERE n.id = ? AND n.workspace_id = ? AND n.deleted_at IS NULL`,
    [...graphScopeParams(scope), noteId, scope],
  );
  if (!row) return null;
  const mapped = mapGraphNote(row);
  return {
    note: {
      id: mapped.id,
      workspaceId: mapped.workspaceId,
      bodyFormat: mapped.bodyFormat,
      body: mapped.body,
      preview: mapped.preview,
      revision: mapped.revision,
      createdAt: mapped.createdAt,
      updatedAt: mapped.updatedAt,
    },
    placement: mapped.placement,
  };
}

export async function noteExists(noteId: string): Promise<boolean> {
  const row = await getDb().getFirstAsync<{ id: string }>('SELECT id FROM notes WHERE id = ? AND deleted_at IS NULL', [noteId]);
  return !!row;
}

export interface SaveNoteInput {
  /** Files seen by this editor even if the user undid an insertion before the save worker ran. */
  managedMediaIds?: readonly string[];
  id: string;
  workspaceId: string;
  body: string;
  initialPlacement?: { x: number; y: number; width: number; height: number };
  updatedHeight?: number;
}

export async function saveNote(input: SaveNoteInput): Promise<Note> {
  const now = nowIso();
  const preview = deriveSummary(input.body).excerpt;
  let saved: Note | null = null;

  await withWriteTransaction(async (txn) => {
    const existing = await txn.getFirstAsync<NoteRow>('SELECT * FROM notes WHERE id = ?', [input.id]);
    if (existing && existing.workspace_id !== input.workspaceId) {
      throw new Error('La nota pertenece a otro espacio.');
    }
    const workspace = await txn.getFirstAsync<{ id: string }>('SELECT id FROM workspaces WHERE id = ?', [input.workspaceId]);
    if (!workspace) throw new Error('El espacio ya no existe.');

    if (existing) {
      const changed = existing.body !== input.body;
      const revision = changed ? existing.revision + 1 : existing.revision;
      const updatedAt = changed ? now : existing.updated_at;
      if (changed) {
        await txn.runAsync(
          'UPDATE notes SET body = ?, preview = ?, revision = ?, updated_at = ?, deleted_at = NULL WHERE id = ? AND workspace_id = ?',
          [input.body, preview, revision, updatedAt, input.id, input.workspaceId],
        );
        await replaceNoteFts(txn, input.workspaceId, input.id, input.body);
        await replaceNoteTags(txn, input.workspaceId, input.id, input.body);
      } else if (existing.deleted_at) {
        await txn.runAsync(
          'UPDATE notes SET deleted_at = NULL, preview = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
          [preview, updatedAt, input.id, input.workspaceId],
        );
      }
      saved = {
        id: existing.id,
        workspaceId: existing.workspace_id,
        bodyFormat: 'markdown',
        body: input.body,
        preview,
        revision,
        createdAt: existing.created_at,
        updatedAt,
      };
    } else {
      await txn.runAsync(
        'INSERT INTO notes (id, workspace_id, body_format, body, preview, revision, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)',
        [input.id, input.workspaceId, 'markdown', input.body, preview, 1, now, now],
      );
      await replaceNoteFts(txn, input.workspaceId, input.id, input.body);
      await replaceNoteTags(txn, input.workspaceId, input.id, input.body);
      saved = {
        id: input.id,
        workspaceId: input.workspaceId,
        bodyFormat: 'markdown',
        body: input.body,
        preview,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };
    }

    // Text and attachment visibility are committed together. Retained bytes are not deleted by undo.
    const currentRefs = referencedAttachmentIds(input.body);
    const previousRefs = referencedAttachmentIds(existing?.body ?? '');
    const managed = new Set(input.managedMediaIds ?? []);
    const media = await txn.getAllAsync<{ id:string; document_state:NonNullable<Attachment['documentState']> }>(
      'SELECT id, document_state FROM attachments WHERE note_id = ? AND workspace_id = ?', [input.id,input.workspaceId]);
    for (const item of media) {
      const state = nextAttachmentDocumentState(item.document_state, currentRefs.has(item.id), previousRefs.has(item.id) || managed.has(item.id));
      if (state !== item.document_state) await txn.runAsync('UPDATE attachments SET document_state = ? WHERE id = ? AND note_id = ? AND workspace_id = ?', [state,item.id,input.id,input.workspaceId]);
    }

    const placement = await txn.getFirstAsync<{ note_id: string }>(
      'SELECT note_id FROM placements WHERE note_id = ? AND workspace_id = ?',
      [input.id, input.workspaceId],
    );
    if (!placement) {
      const p = input.initialPlacement ?? { x: 0, y: 0, width: 208, height: 104 };
      await txn.runAsync(
        'INSERT INTO placements (note_id, workspace_id, x, y, width, height, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [input.id, input.workspaceId, p.x, p.y, p.width, p.height, now],
      );
    } else if (input.updatedHeight != null && Number.isFinite(input.updatedHeight)) {
      await txn.runAsync(
        'UPDATE placements SET height = ?, updated_at = ? WHERE note_id = ? AND workspace_id = ?',
        [input.updatedHeight, now, input.id, input.workspaceId],
      );
    }
  });

  if (!saved) throw new Error('No se pudo guardar la nota.');
  return saved;
}

export interface PlacementPatch {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export async function updatePlacement(noteId: string, workspaceId: string, patch: PlacementPatch): Promise<void> {
  const fields: string[] = [];
  const values: (number | string)[] = [];
  const columns: (keyof PlacementPatch)[] = ['x', 'y', 'width', 'height'];
  for (const column of columns) {
    const value = patch[column];
    if (typeof value === 'number' && Number.isFinite(value)) {
      fields.push(`${column} = ?`);
      values.push(value);
    }
  }
  if (!fields.length) return;
  fields.push('updated_at = ?');
  values.push(nowIso(), noteId, workspaceId);
  const result = await runWrite((db) => db.runAsync(`UPDATE placements SET ${fields.join(', ')} WHERE note_id = ? AND workspace_id = ?`, values));
  if (result.changes === 0) throw new Error('La nota ya no está disponible en este espacio.');
}

export async function deleteNote(noteId: string, workspaceId: string): Promise<{ localUris: string[] }> {
  const uris: string[] = [];
  await withWriteTransaction(async (txn) => {
    const note = await txn.getFirstAsync<{ workspace_id: string }>('SELECT workspace_id FROM notes WHERE id = ?', [noteId]);
    if (!note) return;
    if (note.workspace_id !== workspaceId) throw new Error('La nota pertenece a otro espacio.');
    const atts = await txn.getAllAsync<{ local_uri: string }>(
      'SELECT local_uri FROM attachments WHERE note_id = ? AND workspace_id = ?',
      [noteId, workspaceId],
    );
    uris.push(...atts.map((a) => a.local_uri));
    const sketches = await txn.getAllAsync<{ source_uri: string; preview_uri: string | null }>(
      'SELECT s.source_uri, s.preview_uri FROM sketches s JOIN attachments a ON a.id = s.attachment_id WHERE a.note_id = ? AND a.workspace_id = ?',
      [noteId, workspaceId],
    );
    for (const s of sketches) {
      uris.push(s.source_uri);
      if (s.preview_uri) uris.push(s.preview_uri);
    }
    if (hasFtsTable()) await txn.runAsync('DELETE FROM notes_fts WHERE note_id = ?', [noteId]);
    await txn.runAsync('DELETE FROM note_tags WHERE note_id = ?', [noteId]);
    await txn.runAsync(
      'DELETE FROM geometry_elements WHERE sketch_id IN (SELECT id FROM attachments WHERE note_id = ? AND workspace_id = ?)',
      [noteId, workspaceId],
    );
    await txn.runAsync(
      'DELETE FROM sketches WHERE attachment_id IN (SELECT id FROM attachments WHERE note_id = ? AND workspace_id = ?)',
      [noteId, workspaceId],
    );
    await txn.runAsync('DELETE FROM attachments WHERE note_id = ? AND workspace_id = ?', [noteId, workspaceId]);
    await txn.runAsync('DELETE FROM placements WHERE note_id = ? AND workspace_id = ?', [noteId, workspaceId]);
    await txn.runAsync('DELETE FROM suggestions WHERE workspace_id = ? AND (source_id = ? OR target_id = ?)', [workspaceId, noteId, noteId]);
    await txn.runAsync('DELETE FROM edges WHERE workspace_id = ? AND (source_id = ? OR target_id = ?)', [workspaceId, noteId, noteId]);
    await txn.runAsync('DELETE FROM notes WHERE id = ? AND workspace_id = ?', [noteId, workspaceId]);
  });
  return { localUris: [...new Set(uris)] };
}

export async function countNotes(workspaceId: string): Promise<number> {
  const row = await getDb().getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM notes WHERE workspace_id = ? AND deleted_at IS NULL',
    [workspaceId],
  );
  return row?.count ?? 0;
}

// ---------------------------------------------------------------------------
// Search (FTS5 con respaldo LIKE)
// ---------------------------------------------------------------------------

export interface SearchPage {
  items: NoteWithPlacement[];
  hasMore: boolean;
}

export function listWritingCandidates(workspaceId: string, excludeId: string): AsyncIterable<Pick<Note, 'id' | 'body'>> {
  return (async function* () {
    const db = getDb();
    const statement = await db.prepareAsync(
      'SELECT id, body FROM notes WHERE workspace_id = ? AND id <> ? AND deleted_at IS NULL ORDER BY updated_at DESC, id',
    );
    try {
      const result = await statement.executeAsync<Pick<Note, 'id' | 'body'>>([workspaceId, excludeId]);
      for await (const row of result) yield { id: row.id, body: row.body };
    } finally {
      await statement.finalizeAsync();
    }
  })();
}

async function legacyTagSearch(db: ReturnType<typeof getDb>, workspaceId: string, key: string, safeLimit: number, safeOffset: number): Promise<SearchPage> {
  const ids: string[] = [];
  let found = 0;
  for await (const row of db.getEachAsync<Pick<Note, 'id' | 'body'>>(
    "SELECT id, body FROM notes WHERE workspace_id = ? AND deleted_at IS NULL AND instr(body, '#') > 0 ORDER BY updated_at DESC, id",
    [workspaceId],
  )) {
    if (!noteLinks(row.body).tags.has(key) || found++ < safeOffset) continue;
    ids.push(row.id);
    if (ids.length > safeLimit) break;
  }
  if (!ids.length) return { items: [], hasMore: false };
  const page = ids.slice(0, safeLimit);
  const rows = await db.getAllAsync<GraphNoteRow>(
    `${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL AND n.id IN (${page.map(() => '?').join(',')}) ORDER BY n.updated_at DESC, n.id`,
    [...graphScopeParams(workspaceId), workspaceId, ...page],
  );
  return { items: rows.map(mapGraphNote), hasMore: ids.length > safeLimit };
}

export async function searchNotes(workspaceId: string, query: string, limit = 20, offset = 0): Promise<SearchPage> {
  const trimmed = query.trim();
  if (!trimmed) return { items: [], hasMore: false };
  const db = getDb();
  const safeLimit = Math.min(50, Math.max(1, limit));
  const safeOffset = Math.max(0, offset);
  // Las etiquetas se buscan en note_tags (código y URLs ya quedaron fuera al indexar).
  if (/^#[\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*$/u.test(trimmed)) {
    const key = normalizeText(trimmed);
    if (!isNoteTagsReady()) return legacyTagSearch(db, workspaceId, key, safeLimit, safeOffset);
    const rows = await db.getAllAsync<GraphNoteRow>(
      tagGraphSearchQuery(),
      [...graphScopeParams(workspaceId), workspaceId, key, workspaceId, safeLimit + 1, safeOffset],
    );
    const hasMore = rows.length > safeLimit;
    return { items: rows.slice(0, safeLimit).map(mapGraphNote), hasMore };
  }
  if (isFtsAvailable()) {
    const match = buildFtsMatchQuery(trimmed);
    if (!match) return { items: [], hasMore: false };
    try {
      const rows = await db.getAllAsync<GraphNoteRow>(
        ftsGraphSearchQuery(),
        [...graphScopeParams(workspaceId), match, workspaceId, workspaceId, safeLimit + 1, safeOffset],
      );
      const hasMore = rows.length > safeLimit;
      return { items: rows.slice(0, safeLimit).map(mapGraphNote), hasMore };
    } catch (error) {
      console.warn('Búsqueda FTS falló; usando respaldo.', error);
    }
  }
  const like = buildLikePattern(trimmed);
  const rows = await db.getAllAsync<GraphNoteRow>(
    likeGraphSearchQuery(),
    [...graphScopeParams(workspaceId), workspaceId, like, safeLimit + 1, safeOffset],
  );
  const hasMore = rows.length > safeLimit;
  return { items: rows.slice(0, safeLimit).map(mapGraphNote), hasMore };
}

// ---------------------------------------------------------------------------
// Edges
// ---------------------------------------------------------------------------

export async function listEdges(workspaceId: string): Promise<Edge[]> {
  const rows = await getDb().getAllAsync<EdgeRow>('SELECT * FROM edges WHERE workspace_id = ? ORDER BY created_at ASC', [workspaceId]);
  return rows.map(mapEdge);
}

export async function addEdge(input: CreateEdgeInput): Promise<Edge> {
  const edge = createEdge(input);
  const now = nowIso();
  await withWriteTransaction(async (txn) => {
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)',
      [edge.workspaceId, edge.sourceId, edge.targetId],
    );
    if (notes.length !== 2 || notes.some((n) => n.workspace_id !== edge.workspaceId || n.deleted_at)) {
      throw new Error('Las notas ya no están disponibles en este espacio.');
    }
    const existing = await txn.getAllAsync<{ id: string }>(
      'SELECT id FROM edges WHERE workspace_id = ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))',
      [edge.workspaceId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
    if (existing.length) throw new Error('Ya existe una conexión entre estas notas.');
    await txn.runAsync(
      'INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [edge.id, edge.workspaceId, edge.sourceId, edge.targetId, edge.type, edge.directed ? 1 : 0, edge.provenance, `${edge.directed ? 'd' : 'u'}:${edge.sourceId}:${edge.targetId}`, edge.createdAt],
    );
    await txn.runAsync(
      "UPDATE suggestions SET status = 'accepted', updated_at = ? WHERE workspace_id = ? AND status = 'pending' AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))",
      [now, edge.workspaceId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
  });
  return edge;
}

/** Edit the existing relationship atomically; never delete/recreate its ID or notes. */
export async function updateEdgeRelation(edgeId: string, workspaceId: string, type: EdgeType, reverse = false): Promise<Edge> {
  let updated: Edge | null = null;
  await withWriteTransaction(async txn => {
    const row = await txn.getFirstAsync<EdgeRow>('SELECT * FROM edges WHERE id = ? AND workspace_id = ?', [edgeId, workspaceId]);
    if (!row) throw new Error('La conexión ya no existe.');
    const sourceId = reverse ? row.target_id : row.source_id;
    const targetId = reverse ? row.source_id : row.target_id;
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)', [workspaceId, sourceId, targetId],
    );
    if (notes.length !== 2 || notes.some(n => n.workspace_id !== workspaceId || n.deleted_at)) {
      throw new Error('Las notas ya no están disponibles en este espacio.');
    }
    const next = createEdge({ id: row.id, workspaceId, sourceId, targetId, type, provenance: mapEdge(row).provenance, createdAt: row.created_at });
    const conflicts = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM edges WHERE workspace_id = ? AND id <> ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))',
      [workspaceId, edgeId, next.sourceId, next.targetId, next.targetId, next.sourceId],
    );
    if (conflicts) throw new Error('Ya existe otra conexión entre estas notas.');
    const result = await txn.runAsync(
      'UPDATE edges SET source_id = ?, target_id = ?, type = ?, directed = ?, dedup_key = ? WHERE id = ? AND workspace_id = ?',
      [next.sourceId, next.targetId, next.type, next.directed ? 1 : 0, `${next.directed ? 'd' : 'u'}:${next.sourceId}:${next.targetId}`, edgeId, workspaceId],
    );
    if (result.changes === 0) throw new Error('No se pudo actualizar la conexión.');
    updated = next;
  });
  if (!updated) throw new Error('No se pudo actualizar la conexión.');
  return updated;
}

/** Cambia tipo y dirección (origen/destino) de una conexión existente de forma atómica. */
export async function updateEdge(
  edgeId: string,
  workspaceId: string,
  type: EdgeType,
  sourceId: string,
  targetId: string,
): Promise<Edge> {
  const canonical = createEdge({ workspaceId, sourceId, targetId, type, provenance: 'manual' });
  let updated: Edge | null = null;
  await withWriteTransaction(async (txn) => {
    const row = await txn.getFirstAsync<EdgeRow>('SELECT * FROM edges WHERE id = ? AND workspace_id = ?', [edgeId, workspaceId]);
    if (!row) throw new Error('La conexión ya no existe.');
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)',
      [workspaceId, canonical.sourceId, canonical.targetId],
    );
    if (notes.length !== 2 || notes.some((n) => n.workspace_id !== workspaceId || n.deleted_at)) {
      throw new Error('Las notas de esta conexión ya no están disponibles.');
    }
    const dedupKey = `${canonical.directed ? 'd' : 'u'}:${canonical.sourceId}:${canonical.targetId}`;
    const duplicate = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM edges WHERE workspace_id = ? AND dedup_key = ? AND id != ?',
      [workspaceId, dedupKey, edgeId],
    );
    if (duplicate) throw new Error('Ya existe una conexión de ese tipo entre estas notas.');
    await txn.runAsync(
      'UPDATE edges SET source_id = ?, target_id = ?, type = ?, directed = ?, provenance = ?, dedup_key = ? WHERE id = ? AND workspace_id = ?',
      [canonical.sourceId, canonical.targetId, canonical.type, canonical.directed ? 1 : 0, row.provenance === 'sugerencia' ? 'sugerencia' : 'manual', dedupKey, edgeId, workspaceId],
    );
    updated = { ...mapEdge(row), sourceId: canonical.sourceId, targetId: canonical.targetId, type: canonical.type, directed: canonical.directed };
  });
  if (!updated) throw new Error('No se pudo actualizar la conexión.');
  return updated;
}

export async function removeEdge(edgeId: string, workspaceId: string): Promise<void> {
  const result = await runWrite((db) => db.runAsync('DELETE FROM edges WHERE id = ? AND workspace_id = ?', [edgeId, workspaceId]));
  if (result.changes === 0) throw new Error('La conexión ya no existe.');
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

export async function listSuggestions(workspaceId: string): Promise<Suggestion[]> {
  const rows = await getDb().getAllAsync<SuggestionRow>('SELECT * FROM suggestions WHERE workspace_id = ? ORDER BY created_at DESC', [workspaceId]);
  return rows.map(mapSuggestion);
}

export async function listPendingSuggestions(workspaceId: string): Promise<Suggestion[]> {
  const rows = await getDb().getAllAsync<SuggestionRow>(
    "SELECT * FROM suggestions WHERE workspace_id = ? AND status = 'pending' ORDER BY created_at ASC",
    [workspaceId],
  );
  return rows.map(mapSuggestion);
}

const MAX_SUGGESTION_CANDIDATES = 200;

interface SuggestionCandidateRow {
  id: string;
  workspace_id: string;
  body: string;
  revision: number;
  created_at: string;
}

async function loadSuggestionCandidates(
  workspaceId: string,
  sourceId: string,
  sourceBody: string,
): Promise<SuggestionCandidateRow[]> {
  const db = getDb();
  const picked = new Map<string, SuggestionCandidateRow>();
  const add = (row: SuggestionCandidateRow) => {
    if (row.id === sourceId || picked.has(row.id) || picked.size >= MAX_SUGGESTION_CANDIDATES) return;
    picked.set(row.id, row);
  };

  if (isFtsAvailable()) {
    const match = buildAnyTermFtsQuery(extractTerms(sourceBody));
    if (match) {
      try {
        const rows = await db.getAllAsync<SuggestionCandidateRow>(
          `SELECT n.id, n.workspace_id, n.body, n.revision, n.created_at
           FROM notes_fts
           JOIN notes n ON n.id = notes_fts.note_id AND n.workspace_id = notes_fts.workspace_id
           WHERE notes_fts MATCH ? AND notes_fts.workspace_id = ? AND n.workspace_id = ? AND n.deleted_at IS NULL AND n.id <> ?
           ORDER BY bm25(notes_fts) ASC, n.updated_at DESC
           LIMIT ?`,
          [match, workspaceId, workspaceId, sourceId, MAX_SUGGESTION_CANDIDATES],
        );
        for (const row of rows) add(row);
      } catch (error) {
        console.warn('Índice de búsqueda falló al sugerir; usando notas recientes.', error);
      }
    }
  }
  if (picked.size < MAX_SUGGESTION_CANDIDATES) {
    const rows = await db.getAllAsync<SuggestionCandidateRow>(
      `SELECT id, workspace_id, body, revision, created_at FROM notes
       WHERE workspace_id = ? AND id <> ? AND deleted_at IS NULL
       ORDER BY updated_at DESC, id LIMIT ?`,
      [workspaceId, sourceId, MAX_SUGGESTION_CANDIDATES - picked.size],
    );
    for (const row of rows) add(row);
  }
  return [...picked.values()];
}

/**
 * Genera y persiste sugerencias locales para una nota dentro de su mismo espacio.
 * Devuelve las sugerencias pendientes de esa nota (incluidas las ya existentes).
 */
export async function createSuggestionsForNote(workspaceId: string, sourceId: string, limit = 5): Promise<Suggestion[]> {
  const db = getDb();
  const snapshot = await db.getFirstAsync<{ id: string; workspace_id: string; body: string; revision: number; created_at: string }>(
    'SELECT id, workspace_id, body, revision, created_at FROM notes WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL',
    [sourceId, workspaceId],
  );
  if (!snapshot) throw new Error('La nota ya no está disponible en este espacio.');
  const candidates = await loadSuggestionCandidates(workspaceId, sourceId, snapshot.body);

  await withWriteTransaction(async (txn) => {
    // Revalidar la fuente dentro de la transacción corta: pudo cambiar durante el escaneo acotado.
    const sourceRow = await txn.getFirstAsync<{ id: string; workspace_id: string; body: string; revision: number; created_at: string }>(
      'SELECT id, workspace_id, body, revision, created_at FROM notes WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL',
      [sourceId, workspaceId],
    );
    if (!sourceRow) throw new Error('La nota ya no está disponible en este espacio.');
    const edgeRows = await txn.getAllAsync<EdgeRow>(
      'SELECT * FROM edges WHERE workspace_id = ? AND (source_id = ? OR target_id = ?)',
      [workspaceId, sourceId, sourceId],
    );
    const suggestionRows = await txn.getAllAsync<SuggestionRow>(
      'SELECT * FROM suggestions WHERE workspace_id = ? AND source_id = ?',
      [workspaceId, sourceId],
    );
    const canvasNotes: Note[] = [
      {
        id: sourceRow.id, workspaceId: sourceRow.workspace_id, bodyFormat: 'markdown', body: sourceRow.body,
        preview: '', revision: sourceRow.revision, createdAt: sourceRow.created_at, updatedAt: '',
      },
      ...candidates.map((candidate) => ({
        id: candidate.id, workspaceId: candidate.workspace_id, bodyFormat: 'markdown' as const, body: candidate.body,
        preview: '', revision: candidate.revision, createdAt: candidate.created_at, updatedAt: '',
      })),
    ];
    // Precalcular conjuntos evita recorrer aristas y sugerencias por cada candidato dentro de generateSuggestions.
    const connected = new Set<string>();
    for (const edge of canvasEdges(canvasNotes, edgeRows.map(mapEdge))) {
      if (edge.sourceId === sourceRow.id) connected.add(edge.targetId);
      if (edge.targetId === sourceRow.id) connected.add(edge.sourceId);
    }
    const pendingTargets = new Set<string>();
    const rejected = new Set<string>();
    for (const suggestion of suggestionRows.map(mapSuggestion)) {
      if (suggestion.sourceId !== sourceRow.id) continue;
      if (suggestion.status === 'pending') pendingTargets.add(suggestion.targetId);
      else if (suggestion.status === 'rejected') {
        rejected.add(`${suggestion.targetId}|${suggestion.sourceRevision}|${suggestion.targetRevision}`);
      }
    }
    const eligible = candidates.filter((candidate) =>
      !connected.has(candidate.id) &&
      !pendingTargets.has(candidate.id) &&
      !rejected.has(`${candidate.id}|${sourceRow.revision}|${candidate.revision}`),
    );
    const drafts: SuggestionDraft[] = generateSuggestions({
      source: { id: sourceRow.id, workspaceId: sourceRow.workspace_id, body: sourceRow.body, revision: sourceRow.revision },
      candidates: eligible.map((c) => ({ id: c.id, workspaceId: c.workspace_id, body: c.body, revision: c.revision })),
      existingEdges: [],
      previousSuggestions: [],
      limit,
    });
    if (!drafts.length) return;

    const now = nowIso();
    const targetIds = [...new Set(drafts.map((draft) => draft.targetId))];
    const currentTargets = await txn.getAllAsync<{ id: string; revision: number }>(
      `SELECT id, revision FROM notes WHERE workspace_id = ? AND deleted_at IS NULL AND id IN (${targetIds.map(() => '?').join(',')})`,
      [workspaceId, ...targetIds],
    );
    const currentById = new Map(currentTargets.map((row) => [row.id, row.revision]));
    for (const draft of drafts) {
      if (currentById.get(draft.targetId) !== draft.targetRevision) continue;
      const suggestion = draftToSuggestion(draft, now);
      await txn.runAsync(
        'INSERT INTO suggestions (id, workspace_id, source_id, target_id, type, directed, reason, engine, source_revision, target_revision, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          suggestion.id,
          suggestion.workspaceId,
          suggestion.sourceId,
          suggestion.targetId,
          suggestion.type,
          suggestion.directed ? 1 : 0,
          suggestion.reason,
          suggestion.engine,
          suggestion.sourceRevision,
          suggestion.targetRevision,
          suggestion.status,
          suggestion.createdAt,
          suggestion.updatedAt,
        ],
      );
    }
  });
  const pending = await listPendingSuggestions(workspaceId);
  return pending.filter((s) => s.sourceId === sourceId);
}

export async function setSuggestionStatus(
  suggestionId: string,
  workspaceId: string,
  status: 'accepted' | 'rejected',
): Promise<{ suggestion: Suggestion; edge: Edge | null }> {
  const now = nowIso();
  let suggestionResult: Suggestion | null = null;
  let edgeResult: Edge | null = null;
  await withWriteTransaction(async (txn) => {
    const row = await txn.getFirstAsync<SuggestionRow>('SELECT * FROM suggestions WHERE id = ? AND workspace_id = ?', [suggestionId, workspaceId]);
    if (!row) throw new Error('La sugerencia ya no existe.');
    if (row.status !== 'pending') throw new Error('La sugerencia ya fue revisada.');
    const current = mapSuggestion(row);
    if (status === 'rejected') {
      await txn.runAsync("UPDATE suggestions SET status = 'rejected', updated_at = ? WHERE id = ? AND workspace_id = ?", [now, suggestionId, workspaceId]);
      suggestionResult = { ...current, status: 'rejected', updatedAt: now };
      return;
    }
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)',
      [workspaceId, current.sourceId, current.targetId],
    );
    if (notes.length !== 2 || notes.some((n) => n.workspace_id !== workspaceId || n.deleted_at)) {
      throw new Error('Las notas de esta sugerencia ya no están disponibles.');
    }
    const edge = createEdge({
      workspaceId,
      sourceId: current.sourceId,
      targetId: current.targetId,
      type: current.type,
      provenance: 'sugerencia',
      createdAt: now,
    });
    const existing = await txn.getAllAsync<{ id: string }>(
      'SELECT id FROM edges WHERE workspace_id = ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))',
      [workspaceId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
    if (existing.length) throw new Error('Ya existe una conexión entre estas notas.');
    await txn.runAsync(
      'INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [edge.id, edge.workspaceId, edge.sourceId, edge.targetId, edge.type, edge.directed ? 1 : 0, edge.provenance, `${edge.directed ? 'd' : 'u'}:${edge.sourceId}:${edge.targetId}`, edge.createdAt],
    );
    await txn.runAsync("UPDATE suggestions SET status = 'accepted', updated_at = ? WHERE id = ? AND workspace_id = ?", [now, suggestionId, workspaceId]);
    suggestionResult = { ...current, status: 'accepted', updatedAt: now };
    edgeResult = edge;
    // Otras sugerencias pendientes del mismo par quedan aceptadas también.
    await txn.runAsync(
      "UPDATE suggestions SET status = 'accepted', updated_at = ? WHERE workspace_id = ? AND status = 'pending' AND id != ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))",
      [now, workspaceId, suggestionId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
  });
  if (!suggestionResult) throw new Error('No se pudo actualizar la sugerencia.');
  return { suggestion: suggestionResult, edge: edgeResult };
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

export async function listAttachments(noteId: string): Promise<Attachment[]> {
  const rows = await getDb().getAllAsync<AttachmentRow>('SELECT * FROM attachments WHERE note_id = ? ORDER BY created_at ASC', [noteId]);
  return rows.map(mapAttachment);
}

export async function getAttachment(attachmentId: string): Promise<Attachment | null> {
  const row = await getDb().getFirstAsync<AttachmentRow>('SELECT * FROM attachments WHERE id = ?', [attachmentId]);
  return row ? mapAttachment(row) : null;
}

export async function insertAttachment(attachment: Attachment): Promise<void> {
  await withWriteTransaction(async (txn) => {
    const note = await txn.getFirstAsync<{ workspace_id: string }>('SELECT workspace_id FROM notes WHERE id = ? AND deleted_at IS NULL', [attachment.noteId]);
    if (!note || note.workspace_id !== attachment.workspaceId) {
      throw new Error('La nota del adjunto no pertenece a este espacio.');
    }
    await txn.runAsync(
      'INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, size, sha256, local_uri, alt_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        attachment.id,
        attachment.workspaceId,
        attachment.noteId,
        attachment.kind,
        attachment.name,
        attachment.mime,
        attachment.size,
        attachment.sha256,
        attachment.localUri,
        attachment.altText,
        attachment.createdAt,
      ],
    );
  });
}

export async function updateAttachmentMeta(
  attachmentId: string,
  workspaceId: string,
  patch: { name?: string; altText?: string; size?: number; sha256?: string },
): Promise<void> {
  const fields: string[] = [];
  const values: (string | number)[] = [];
  if (typeof patch.name === 'string' && patch.name.trim()) {
    fields.push('name = ?');
    values.push(patch.name.trim().slice(0, 200));
  }
  if (typeof patch.altText === 'string') {
    fields.push('alt_text = ?');
    values.push(patch.altText.slice(0, 1000));
  }
  if (typeof patch.size === 'number' && Number.isFinite(patch.size)) {
    fields.push('size = ?');
    values.push(Math.max(0, Math.round(patch.size)));
  }
  if (typeof patch.sha256 === 'string') {
    fields.push('sha256 = ?');
    values.push(patch.sha256);
  }
  if (!fields.length) return;
  values.push(attachmentId, workspaceId);
  await runWrite((db) => db.runAsync(`UPDATE attachments SET ${fields.join(', ')} WHERE id = ? AND workspace_id = ?`, values));
}

export async function deleteAttachment(attachmentId: string, workspaceId: string, document?: { noteId: string; expectedBody: string }): Promise<{ localUris: string[]; body?: string }> {
  const uris: string[] = [];
  let body: string | undefined;
  await withWriteTransaction(async (txn) => {
    const row = await txn.getFirstAsync<AttachmentRow>('SELECT * FROM attachments WHERE id = ? AND workspace_id = ?', [attachmentId, workspaceId]);
    if (!row) throw new Error('El medio ya no existe.');
    if (document) {
      if (row.note_id !== document.noteId) throw new Error('El medio no pertenece a esta nota.');
      const note = await txn.getFirstAsync<NoteRow>('SELECT * FROM notes WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL', [document.noteId, workspaceId]);
      if (!note || note.body !== document.expectedBody) throw new Error('La nota cambió. Vuelve a intentar quitar el medio.');
      // Physical deletion must never remove a currently referenced object.
      if (referencedAttachmentIds(note.body).has(attachmentId)) throw new Error('Retira el medio del documento antes de eliminarlo definitivamente.');
      // Do not normalize unrelated whitespace or fenced content during removal.
      let next = note.body;
      const ranges = findMediaRanges(next).filter(token => token.attachmentId === attachmentId);
      for (const token of ranges.reverse()) next = next.slice(0, token.start) + next.slice(token.end);
      if (next !== note.body) {
        await txn.runAsync('UPDATE notes SET body = ?, preview = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND workspace_id = ?', [next, deriveSummary(next).excerpt, nowIso(), note.id, workspaceId]);
        await replaceNoteFts(txn, workspaceId, note.id, next);
        await replaceNoteTags(txn, workspaceId, note.id, next);
      }
      body = next;
    }
    uris.push(row.local_uri);
    const sketch = await txn.getFirstAsync<SketchRow>('SELECT * FROM sketches WHERE attachment_id = ?', [attachmentId]);
    if (sketch) {
      uris.push(sketch.source_uri);
      if (sketch.preview_uri) uris.push(sketch.preview_uri);
    }
    await txn.runAsync(
      'DELETE FROM geometry_elements WHERE sketch_id IN (SELECT attachment_id FROM sketches WHERE attachment_id = ?)',
      [attachmentId],
    );
    await txn.runAsync('DELETE FROM sketches WHERE attachment_id = ?', [attachmentId]);
    await txn.runAsync('DELETE FROM attachments WHERE id = ? AND workspace_id = ?', [attachmentId, workspaceId]);
  });
  return { localUris: [...new Set(uris)], body };
}

export async function listAllAttachmentsForWorkspace(workspaceId: string): Promise<Attachment[]> {
  const rows = await getDb().getAllAsync<AttachmentRow>("SELECT * FROM attachments WHERE workspace_id = ? AND document_state <> 'detached' ORDER BY created_at ASC", [workspaceId]);
  return rows.map(mapAttachment);
}

// ---------------------------------------------------------------------------
// Sketches & geometry elements
// ---------------------------------------------------------------------------

export interface StoredSketch {
  attachment: Attachment;
  meta: SketchMeta;
  elements: GeometryElement[];
}

export async function insertSketchAttachment(attachment: Attachment, meta: Omit<SketchMeta, 'attachmentId'>, elements: GeometryElement[] = []): Promise<void> {
  await withWriteTransaction(async (txn) => {
    const note = await txn.getFirstAsync<{ workspace_id: string }>('SELECT workspace_id FROM notes WHERE id = ? AND deleted_at IS NULL', [attachment.noteId]);
    if (!note || note.workspace_id !== attachment.workspaceId) throw new Error('La nota del boceto no pertenece a este espacio.');
    await txn.runAsync(
      'INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, size, sha256, local_uri, alt_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        attachment.id,
        attachment.workspaceId,
        attachment.noteId,
        'sketch',
        attachment.name,
        attachment.mime,
        attachment.size,
        attachment.sha256,
        attachment.localUri,
        attachment.altText,
        attachment.createdAt,
      ],
    );
    await txn.runAsync(
      'INSERT INTO sketches (attachment_id, format_version, source_uri, preview_uri, width, height, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [attachment.id, meta.formatVersion, meta.sourceUri, meta.previewUri, meta.width, meta.height, meta.updatedAt],
    );
    for (const [z, el] of elements.entries()) {
      await txn.runAsync('INSERT INTO geometry_elements (id, sketch_id, type, params_json, style_json, z, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [el.id, attachment.id, el.type, JSON.stringify(sketchGeometryParams(el)), '{}', z, 1, meta.updatedAt, meta.updatedAt]);
    }
  });
}

function sketchGeometryParams(el: GeometryElement): Record<string, number> {
  if (el.type === 'segment') return { x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2 };
  if (el.type === 'circle') return { cx: el.cx, cy: el.cy, r: el.r };
  return { cx: el.cx, cy: el.cy, r: el.r, startRad: el.startRad, sweepRad: el.sweepRad };
}

function elementFromRow(row: ElementRow): GeometryElement | null {
  try {
    const params = JSON.parse(row.params_json) as Record<string, unknown>;
    return sanitizeElement({ ...params, type: row.type, id: row.id });
  } catch {
    return null;
  }
}

export async function getSketchRecord(attachmentId: string): Promise<StoredSketch | null> {
  return runWrite(async (conn) => {
    const attRow = await conn.getFirstAsync<AttachmentRow>('SELECT * FROM attachments WHERE id = ?', [attachmentId]);
    if (!attRow) return null;
    const sketchRow = await conn.getFirstAsync<SketchRow>('SELECT * FROM sketches WHERE attachment_id = ?', [attachmentId]);
    if (!sketchRow) return null;
    const elementRows = await conn.getAllAsync<ElementRow>('SELECT * FROM geometry_elements WHERE sketch_id = ? ORDER BY z ASC, rowid ASC', [attachmentId]);
    const elements: GeometryElement[] = [];
    for (const row of elementRows) {
      const el = elementFromRow(row);
      if (!el) throw new Error('El boceto contiene geometría dañada.');
      elements.push(el);
    }
    return {
      attachment: mapAttachment(attRow),
      meta: {
        attachmentId: sketchRow.attachment_id,
        formatVersion: sketchRow.format_version,
        sourceUri: sketchRow.source_uri,
        previewUri: sketchRow.preview_uri,
        width: sketchRow.width,
        height: sketchRow.height,
        updatedAt: sketchRow.updated_at,
      },
      elements,
    };
  });
}

/**
 * Guarda de forma atómica dimensiones del boceto, sus elementos geométricos y el tamaño
 * del adjunto. Los trazos libres viven en el archivo fuente JSON (escrito por el fileStore).
 */
export async function saveSketchElements(
  attachmentId: string,
  workspaceId: string,
  meta: { width: number; height: number },
  elements: GeometryElement[],
  revision: { previousUri: string; sourceUri: string; size: number; sha256: string },
): Promise<void> {
  const now = nowIso();
  await withWriteTransaction(async (txn) => {
    const sketch = await txn.getFirstAsync<{ attachment_id: string; workspace_id: string; source_uri: string; local_uri: string }>(
      'SELECT s.attachment_id, a.workspace_id, s.source_uri, a.local_uri FROM sketches s JOIN attachments a ON a.id = s.attachment_id WHERE s.attachment_id = ?',
      [attachmentId],
    );
    if (!sketch || sketch.workspace_id !== workspaceId) throw new Error('El boceto no pertenece a este espacio.');
    if (sketch.source_uri !== revision.previousUri || sketch.local_uri !== revision.previousUri) throw new Error('El boceto cambió. Vuelve a abrirlo antes de guardar.');
    await txn.runAsync('UPDATE sketches SET width = ?, height = ?, source_uri = ?, updated_at = ? WHERE attachment_id = ?', [meta.width, meta.height, revision.sourceUri, now, attachmentId]);
    const previousRows = await txn.getAllAsync<{ id: string; revision: number; created_at: string }>(
      'SELECT id, revision, created_at FROM geometry_elements WHERE sketch_id = ?',
      [attachmentId],
    );
    const previous = new Map(previousRows.map((r) => [r.id, r]));
    await txn.runAsync('DELETE FROM geometry_elements WHERE sketch_id = ?', [attachmentId]);
    let z = 0;
    for (const el of elements) {
      const prev = previous.get(el.id);
      const params = sketchGeometryParams(el);
      await txn.runAsync(
        'INSERT INTO geometry_elements (id, sketch_id, type, params_json, style_json, z, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [el.id, attachmentId, el.type, JSON.stringify(params), '{}', z, (prev?.revision ?? 0) + 1, prev?.created_at ?? now, now],
      );
      z += 1;
    }
    await txn.runAsync('UPDATE attachments SET size = ?, sha256 = ?, local_uri = ? WHERE id = ? AND workspace_id = ?', [revision.size, revision.sha256, revision.sourceUri, attachmentId, workspaceId]);
  });
}

// ---------------------------------------------------------------------------
// Importación de paquetes (restauración atómica como nuevo espacio)
// ---------------------------------------------------------------------------

export interface RestoreAttachmentInput {
  attachment: Attachment; // ids ya remapeados por el llamador
  sketch?: {
    meta: Omit<SketchMeta, 'attachmentId'>;
    elements: GeometryElement[];
  };
}

export interface RestorePackInput {
  workspace: Workspace;
  notes: { note: Note; placement: Placement }[];
  edges: Edge[];
  attachments: RestoreAttachmentInput[];
}

/** Inserta un paquete ya validado y con archivos copiados; todo ocurre en una transacción. */
export async function restorePackData(input: RestorePackInput): Promise<void> {
  await withWriteTransaction(async (txn) => {
    await txn.runAsync('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      input.workspace.id,
      input.workspace.name,
      input.workspace.createdAt,
      input.workspace.updatedAt,
    ]);
    for (const { note, placement } of input.notes) {
      if (note.workspaceId !== input.workspace.id) throw new Error('Nota fuera del espacio restaurado.');
      await txn.runAsync(
        'INSERT INTO notes (id, workspace_id, body_format, body, preview, revision, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)',
        [note.id, input.workspace.id, 'markdown', note.body, note.preview, note.revision, note.createdAt, note.updatedAt],
      );
      await txn.runAsync(
        'INSERT INTO placements (note_id, workspace_id, x, y, width, height, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [placement.noteId, input.workspace.id, placement.x, placement.y, placement.width, placement.height, input.workspace.createdAt],
      );
      await replaceNoteFts(txn, input.workspace.id, note.id, note.body);
      await replaceNoteTags(txn, input.workspace.id, note.id, note.body);
    }
    for (const edge of input.edges) {
      await txn.runAsync(
        'INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          edge.id,
          input.workspace.id,
          edge.sourceId,
          edge.targetId,
          edge.type,
          edge.directed ? 1 : 0,
          edge.provenance,
          `${edge.directed ? 'd' : 'u'}:${edge.sourceId}:${edge.targetId}`,
          edge.createdAt,
        ],
      );
    }
    const restoredRefs = new Map(input.notes.map(({note}) => [note.id,referencedAttachmentIds(note.body)]));
    for (const item of input.attachments) {
      const a = item.attachment;
      await txn.runAsync(
        'INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, size, sha256, local_uri, alt_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [a.id, input.workspace.id, a.noteId, a.kind, a.name, a.mime, a.size, a.sha256, a.localUri, a.altText, a.createdAt],
      );
      if (restoredRefs.get(a.noteId)?.has(a.id)) await txn.runAsync("UPDATE attachments SET document_state = 'active' WHERE id = ?", [a.id]);
      if (a.kind === 'sketch' && item.sketch) {
        const now = nowIso();
        await txn.runAsync(
          'INSERT INTO sketches (attachment_id, format_version, source_uri, preview_uri, width, height, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [a.id, item.sketch.meta.formatVersion, item.sketch.meta.sourceUri, item.sketch.meta.previewUri, item.sketch.meta.width, item.sketch.meta.height, item.sketch.meta.updatedAt],
        );
        let z = 0;
        for (const el of item.sketch.elements) {
          let params: Record<string, number>;
          if (el.type === 'segment') params = { x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2 };
          else if (el.type === 'circle') params = { cx: el.cx, cy: el.cy, r: el.r };
          else params = { cx: el.cx, cy: el.cy, r: el.r, startRad: el.startRad, sweepRad: el.sweepRad };
          await txn.runAsync(
            'INSERT INTO geometry_elements (id, sketch_id, type, params_json, style_json, z, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [el.id, a.id, el.type, JSON.stringify(params), '{}', z, 1, now, now],
          );
          z += 1;
        }
      }
    }
  });
}
