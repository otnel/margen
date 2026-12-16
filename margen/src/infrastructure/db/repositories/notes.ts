import { getDb, hasFtsTable, replaceNoteFts, replaceNoteTags, runWrite, withWriteTransaction } from '../database';
import { GRAPH_NOTE_SELECT, graphScopeParams } from '../schema';
import { deriveSummary } from '@/domain/text';
import { referencedAttachmentIds } from '@/domain/mediaTokens';
import { nextAttachmentDocumentState } from '@/domain/documentHistory';
import type { Attachment, Note, Placement } from '@/domain/types';
import { nowIso, mapGraphNote, mapNote, type GraphNoteRow, type NoteRow } from './internal';

export interface NoteWithPlacementRecord {
  note: Note;
  placement: Placement;
}

export async function getNote(noteId: string): Promise<Note | null> {
  const row = await getDb().getFirstAsync<NoteRow>('SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL', [noteId]);
  return row ? mapNote(row) : null;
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
    if (!existing) {
      const workspace = await txn.getFirstAsync<{ id: string }>('SELECT id FROM workspaces WHERE id = ?', [input.workspaceId]);
      if (!workspace) throw new Error('El espacio ya no existe.');
    }

    if (existing) {
      const changed = existing.body !== input.body;
      const revision = changed ? existing.revision + 1 : existing.revision;
      const updatedAt = changed ? now : existing.updated_at;
      if (changed) {
        await txn.runAsync(
          'UPDATE notes SET body = ?, preview = ?, revision = ?, updated_at = ?, deleted_at = NULL WHERE id = ? AND workspace_id = ?',
          [input.body, preview, revision, updatedAt, input.id, input.workspaceId],
        );
        await replaceNoteFts(txn, input.workspaceId, input.id, input.body, true);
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
      await replaceNoteFts(txn, input.workspaceId, input.id, input.body, false);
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
    // A newly inserted note cannot own attachments yet (FK), so the scan is only needed for updates.
    if (existing) {
      const previousRefs = referencedAttachmentIds(existing.body);
      const currentRefs = existing.body === input.body ? previousRefs : referencedAttachmentIds(input.body);
      const managed = new Set(input.managedMediaIds ?? []);
      const media = await txn.getAllAsync<{ id: string; document_state: NonNullable<Attachment['documentState']> }>(
        'SELECT id, document_state FROM attachments INDEXED BY idx_attachments_note WHERE note_id = ? AND workspace_id = ?',
        [input.id, input.workspaceId],
      );
      for (const item of media) {
        const state = nextAttachmentDocumentState(item.document_state, currentRefs.has(item.id), previousRefs.has(item.id) || managed.has(item.id));
        if (state !== item.document_state) {
          await txn.runAsync(
            'UPDATE attachments SET document_state = ? WHERE id = ? AND note_id = ? AND workspace_id = ?',
            [state, item.id, input.id, input.workspaceId],
          );
        }
      }
    }

    const p = input.initialPlacement ?? { x: 0, y: 0, width: 208, height: 104 };
    if (input.updatedHeight != null && Number.isFinite(input.updatedHeight)) {
      const updated = await txn.runAsync(
        'UPDATE placements SET height = ?, updated_at = ? WHERE note_id = ? AND workspace_id = ?',
        [input.updatedHeight, now, input.id, input.workspaceId],
      );
      if (updated.changes === 0) {
        await txn.runAsync(
          'INSERT INTO placements (note_id, workspace_id, x, y, width, height, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [input.id, input.workspaceId, p.x, p.y, p.width, p.height, now],
        );
      }
    } else {
      // Crea la colocación solo si aún no existe; evita un SELECT previo en cada guardado.
      await txn.runAsync(
        'INSERT OR IGNORE INTO placements (note_id, workspace_id, x, y, width, height, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [input.id, input.workspaceId, p.x, p.y, p.width, p.height, now],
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
      'SELECT local_uri FROM attachments INDEXED BY idx_attachments_note WHERE note_id = ? AND workspace_id = ?',
      [noteId, workspaceId],
    );
    uris.push(...atts.map((a) => a.local_uri));
    const sketches = await txn.getAllAsync<{ source_uri: string; preview_uri: string | null }>(
      'SELECT s.source_uri, s.preview_uri FROM attachments a INDEXED BY idx_attachments_note JOIN sketches s ON s.attachment_id = a.id WHERE a.note_id = ? AND a.workspace_id = ?',
      [noteId, workspaceId],
    );
    for (const s of sketches) {
      uris.push(s.source_uri);
      if (s.preview_uri) uris.push(s.preview_uri);
    }
    if (hasFtsTable()) {
      const mapped = await txn.getFirstAsync<{ fts_rowid: number }>('SELECT fts_rowid FROM notes_fts_map WHERE note_id = ?', [noteId]);
      if (mapped) {
        await txn.runAsync('DELETE FROM notes_fts WHERE rowid = ?', [mapped.fts_rowid]);
      } else {
        await txn.runAsync('DELETE FROM notes_fts WHERE note_id = ?', [noteId]);
      }
      await txn.runAsync('DELETE FROM notes_fts_map WHERE note_id = ?', [noteId]);
    }
    await txn.runAsync('DELETE FROM note_tags WHERE note_id = ?', [noteId]);
    await txn.runAsync(
      'DELETE FROM geometry_elements WHERE sketch_id IN (SELECT id FROM attachments INDEXED BY idx_attachments_note WHERE note_id = ? AND workspace_id = ?)',
      [noteId, workspaceId],
    );
    await txn.runAsync(
      'DELETE FROM sketches WHERE attachment_id IN (SELECT id FROM attachments INDEXED BY idx_attachments_note WHERE note_id = ? AND workspace_id = ?)',
      [noteId, workspaceId],
    );
    await txn.runAsync('DELETE FROM attachments INDEXED BY idx_attachments_note WHERE note_id = ? AND workspace_id = ?', [noteId, workspaceId]);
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
