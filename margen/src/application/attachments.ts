import { newId } from '@/domain/ids';
import { safeExtension } from '@/domain/contextPack';
import { utf8Encode } from '@/domain/sha256';
import { sanitizeStroke } from '@/domain/sketch';
import type { Attachment, SketchDocument, SketchMeta, Stroke } from '@/domain/types';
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
  readText,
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
    });
    if (doc.elements.length) {
      await saveSketchElements(id, workspaceId, { width: doc.width, height: doc.height }, doc.elements, written.size);
    }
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
  const record = await getSketchRecord(attachmentId);
  if (!record) return null;
  let strokes: Stroke[] = [];
  let width = record.meta.width;
  let height = record.meta.height;
  try {
    const raw = JSON.parse(await readText(record.meta.sourceUri)) as Record<string, unknown>;
    if (Array.isArray(raw.strokes)) {
      strokes = raw.strokes.map((s, i) => sanitizeStroke(s, i)).filter((s): s is Stroke => !!s);
    }
    if (typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width >= 100) width = raw.width;
    if (typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height >= 100) height = raw.height;
  } catch {
    strokes = [];
  }
  return {
    attachment: record.attachment,
    doc: { formatVersion: 1, width, height, strokes, elements: record.elements },
  };
}

/** Persiste trazos (archivo JSON) y elementos geométricos (SQLite) de forma coordinada. */
export async function persistSketch(attachment: Attachment, doc: SketchDocument): Promise<void> {
  const bytes = utf8Encode(sketchSourceJson(doc));
  const written = await writeBytes(attachment.localUri, bytes);
  await saveSketchElements(attachment.id, attachment.workspaceId, { width: doc.width, height: doc.height }, doc.elements, written.size);
}
