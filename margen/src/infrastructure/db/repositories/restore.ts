import { replaceNoteFts, replaceNoteTags, withWriteTransaction } from '../database';
import { referencedAttachmentIds } from '@/domain/mediaTokens';
import type { Attachment, Edge, GeometryElement, Note, Placement, SketchMeta, Workspace } from '@/domain/types';
import { nowIso, sketchGeometryParams } from './internal';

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
      await replaceNoteFts(txn, input.workspace.id, note.id, note.body, false);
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
          const params = sketchGeometryParams(el);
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
