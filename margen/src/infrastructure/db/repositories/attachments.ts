import { getDb, replaceNoteFts, replaceNoteTags, runWrite, withWriteTransaction } from '../database';
import { deriveSummary } from '@/domain/text';
import { findMediaRanges, referencedAttachmentIds } from '@/domain/mediaTokens';
import type { Attachment } from '@/domain/types';
import { nowIso, mapAttachment, type AttachmentRow, type NoteRow, type SketchRow } from './internal';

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
