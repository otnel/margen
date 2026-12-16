import { getDb, withWriteTransaction } from '../database';
import { sanitizeElement } from '@/domain/geometry';
import type { Attachment, GeometryElement, SketchMeta } from '@/domain/types';
import {
  nowIso,
  mapAttachment,
  sketchGeometryParams,
  type AttachmentRow,
  type ElementRow,
} from './internal';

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

function elementFromRow(row: ElementRow): GeometryElement | null {
  try {
    const params = JSON.parse(row.params_json) as Record<string, unknown>;
    return sanitizeElement({ ...params, type: row.type, id: row.id });
  } catch {
    return null;
  }
}

interface SketchRecordRow extends AttachmentRow {
  format_version: number;
  source_uri: string;
  preview_uri: string | null;
  width: number;
  height: number;
  sketch_updated_at: string;
}

/**
 * Lectura en la conexión de solo lectura (WAL): no compite con la cola de escritura.
 * Une adjunto y metadatos del boceto en una sola consulta.
 */
export async function getSketchRecord(attachmentId: string): Promise<StoredSketch | null> {
  const conn = getDb();
  const row = await conn.getFirstAsync<SketchRecordRow>(
    `SELECT a.*, s.format_version, s.source_uri, s.preview_uri, s.width, s.height, s.updated_at AS sketch_updated_at
     FROM attachments a
     JOIN sketches s ON s.attachment_id = a.id
     WHERE a.id = ?`,
    [attachmentId],
  );
  if (!row) return null;
  const elementRows = await conn.getAllAsync<ElementRow>(
    'SELECT * FROM geometry_elements WHERE sketch_id = ? ORDER BY z ASC, rowid ASC',
    [attachmentId],
  );
  const elements: GeometryElement[] = [];
  for (const elementRow of elementRows) {
    const el = elementFromRow(elementRow);
    if (!el) throw new Error('El boceto contiene geometría dañada.');
    elements.push(el);
  }
  return {
    attachment: mapAttachment(row),
    meta: {
      attachmentId,
      formatVersion: row.format_version,
      sourceUri: row.source_uri,
      previewUri: row.preview_uri,
      width: row.width,
      height: row.height,
      updatedAt: row.sketch_updated_at,
    },
    elements,
  };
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
