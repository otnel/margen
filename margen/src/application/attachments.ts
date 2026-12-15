import { newId } from '@/domain/ids';
import { safeExtension } from '@/domain/contextPack';
import { sha256Hex, utf8Encode } from '@/domain/sha256';
import { commitSketchRevision } from '@/domain/sketchRevision';
import { decodeStoredSketch } from '@/domain/sketch';
import type { Attachment, SketchDocument, SketchMeta } from '@/domain/types';
import {
  deleteAttachment,
  getSketchRecord,
  insertAttachment,
  insertSketchAttachment,
  saveSketchElements,
} from '@/infrastructure/db/repository';
import {
  attachmentRelativePath,
  availableDiskSpace,
  copyPickedFile,
  deleteRelativeFile,
  readBytes,
  sketchSourceRelativePath,
  writeBytes,
} from '@/infrastructure/files/fileStore';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const SPACE_MARGIN = 4 * 1024 * 1024;
export const SKETCH_MIME = 'application/vnd.margen.sketch+json';

export interface PickedFile {
  uri: string;
  name: string;
  mime: string;
  size?: number | null;
}

/** Copia un archivo elegido al almacenamiento de la app y lo registra en la nota. */
export async function addPickedAttachment(
  workspaceId: string,
  noteId: string,
  picked: PickedFile,
  kind: 'image' | 'file',
): Promise<Attachment> {
  const name = picked.name.trim().slice(0, 200) || (kind === 'image' ? 'Imagen' : 'Archivo');
  const mime = picked.mime.trim() || 'application/octet-stream';
  if (typeof picked.size === 'number' && picked.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('El archivo supera el máximo de 25 MB para adjuntos.');
  }
  const free = await availableDiskSpace();
  if (typeof picked.size === 'number' && picked.size > 0 && picked.size > free - SPACE_MARGIN) {
    throw new Error('No hay espacio suficiente en el dispositivo para guardar este adjunto. Tu texto sigue guardado.');
  }
  const id = newId('att');
  const ext = safeExtension(name, mime);
  const rel = attachmentRelativePath(workspaceId, id, ext);
  let written: { size: number; sha256: string };
  try {
    written = await copyPickedFile(picked.uri, rel);
  } catch (e) {
    deleteRelativeFile(rel);
    const detail = e instanceof Error ? e.message : '';
    if (/space|ENOSPC|no space/i.test(detail)) {
      throw new Error('No hay espacio suficiente en el dispositivo para guardar este adjunto. Tu texto sigue guardado.');
    }
    throw new Error('No se pudo guardar el adjunto. Tu texto sigue guardado; inténtalo de nuevo.');
  }
  const now = new Date().toISOString();
  const attachment: Attachment = {
    id,
    workspaceId,
    noteId,
    kind,
    name,
    mime,
    size: written.size,
    sha256: written.sha256,
    localUri: rel,
    altText: '',
    createdAt: now,
  };
  try {
    await insertAttachment(attachment);
  } catch (e) {
    deleteRelativeFile(rel);
    throw e instanceof Error ? e : new Error('No se pudo registrar el adjunto.');
  }
  return attachment;
}

export async function removeAttachment(attachmentId: string, workspaceId: string, document?: { noteId: string; expectedBody: string }): Promise<string | undefined> {
  const { localUris, body } = await deleteAttachment(attachmentId, workspaceId, document);
  for (const uri of localUris) deleteRelativeFile(uri);
  return body;
}

// ---------------------------------------------------------------------------
// Bocetos
// ---------------------------------------------------------------------------

export function sketchSourceJson(doc: SketchDocument): string {
  return JSON.stringify({ formatVersion: doc.formatVersion, width: doc.width, height: doc.height, strokes: doc.strokes }, null, 2);
}

export function defaultSketchName(date = new Date()): string {
  try {
    const day = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'short' }).format(date);
    const time = new Intl.DateTimeFormat('es-CR', { hour: '2-digit', minute: '2-digit' }).format(date);
    return `Boceto ${day}, ${time}`;
  } catch {
    return `Boceto ${date.toLocaleDateString()}`;
  }
}

export async function createSketchForNote(
  workspaceId: string,
  noteId: string,
  doc: SketchDocument,
  name?: string,
): Promise<{ attachment: Attachment; meta: SketchMeta }> {
  const id = newId('att');
  const rel = sketchSourceRelativePath(workspaceId, id);
  const now = new Date().toISOString();
  let written: { size: number; sha256: string };
  try {
    written = await writeBytes(rel, utf8Encode(sketchSourceJson(doc)));
  } catch {
    throw new Error('No se pudo guardar el boceto en el dispositivo.');
  }
  const attachment: Attachment = {
    id,
    workspaceId,
    noteId,
    kind: 'sketch',
    name: name?.trim().slice(0, 120) || defaultSketchName(),
    mime: SKETCH_MIME,
    size: written.size,
    sha256: written.sha256,
    localUri: rel,
    altText: '',
    createdAt: now,
  };
  try {
    await insertSketchAttachment(attachment, {
      formatVersion: 1,
      sourceUri: rel,
      previewUri: null,
      width: doc.width,
      height: doc.height,
      updatedAt: now,
    }, doc.elements);
  } catch (e) {
    deleteRelativeFile(rel);
    throw e instanceof Error ? e : new Error('No se pudo registrar el boceto.');
  }
  return {
    attachment,
    meta: { attachmentId: id, formatVersion: 1, sourceUri: rel, previewUri: null, width: doc.width, height: doc.height, updatedAt: now },
  };
}

export async function loadSketchForEdit(attachmentId: string): Promise<{ attachment: Attachment; doc: SketchDocument } | null> {
  // A concurrent publish can retire the previous file between the database
  // snapshot and the read. Retry once against the new pointer.
  for (let attempt = 0; attempt < 2; attempt++) {
    const record = await getSketchRecord(attachmentId);
    if (!record) return null;
    try {
      const bytes = await readBytes(record.meta.sourceUri);
      // Legacy edits did not update the hash; enforce it for versioned sources.
      if (record.meta.sourceUri.includes('.rev_') && sha256Hex(bytes) !== record.attachment.sha256) throw new Error('Integridad del boceto inválida.');
      const doc = decodeStoredSketch(new TextDecoder().decode(bytes), record.elements, record.meta.width, record.meta.height);
      return { attachment: record.attachment, doc };
    } catch {
      const latest = await getSketchRecord(attachmentId);
      if (attempt === 0 && latest && latest.meta.sourceUri !== record.meta.sourceUri) continue;
      throw new Error('No se pudo leer el boceto sin riesgo de pérdida. El archivo original no se ha modificado.');
    }
  }
  throw new Error('El boceto cambió durante la lectura. Intenta abrirlo de nuevo.');
}

/** Writes a new source instead of overwriting the currently referenced file. */
export async function persistSketch(attachment: Attachment, doc: SketchDocument): Promise<Attachment> {
  const bytes = utf8Encode(sketchSourceJson(doc));
  const next = sketchSourceRelativePath(attachment.workspaceId, attachment.id + '.' + newId('rev'));
  const written = await commitSketchRevision(attachment.localUri, next, bytes, {
    write: writeBytes, read: readBytes, cleanup: deleteRelativeFile,
    currentPath: async () => (await getSketchRecord(attachment.id))?.meta.sourceUri ?? null,
    publish: (sourceUri, info) => saveSketchElements(attachment.id, attachment.workspaceId,
      { width: doc.width, height: doc.height }, doc.elements,
      { previousUri: attachment.localUri, sourceUri, size: info.size, sha256: info.sha256 }),
  });
  return { ...attachment, localUri: next, size: written.size, sha256: written.sha256 };
}
