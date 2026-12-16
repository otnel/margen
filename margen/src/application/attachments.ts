import { newId } from '@/domain/ids';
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
  attachmentLimitMessage,
  attachmentSizeError,
  hasEnoughDiskSpace,
  isSafeId,
  MAX_ATTACHMENT_BYTES,
  MAX_FILE_NAME_LENGTH,
  NO_SPACE_MESSAGE,
  normalizeMime,
  safeAttachmentExtension,
  sanitizeFileName,
  SPACE_MARGIN_BYTES,
  throwIfAborted,
} from '@/infrastructure/files/filePolicy';
import {
  attachmentRelativePath,
  availableDiskSpace,
  copyPickedFile,
  deleteRelativeFile,
  deleteRelativeFiles,
  readBytes,
  relativeFileExists,
  sketchSourceRelativePath,
  writeBytes,
} from '@/infrastructure/files/fileStore';

export { MAX_ATTACHMENT_BYTES };
export const SKETCH_MIME = 'application/vnd.margen.sketch+json';

export interface PickedFile {
  uri: string;
  name: string;
  mime: string;
  size?: number | null;
}

export interface AddAttachmentOptions {
  signal?: AbortSignal;
}

const ENGLISH_ERROR_RE = /^(ENOENT|EACCES|EPERM|ENOSPC|EISDIR|EEXIST|SQLITE|Error:|Unable|Failed|Cannot|No such|No space)/i;
const SPANISH_PREFIX_RE = /^(No |El |La |Los |Las |Tu |Se |Ya |Ruta |Identificador )/;

function isUserFacingMessage(message: string): boolean {
  if (!message || ENGLISH_ERROR_RE.test(message)) return false;
  return /[áéíóúüñ¿¡]/i.test(message) || SPANISH_PREFIX_RE.test(message);
}

/** Traduce errores de almacenamiento a mensajes claros en español sin ocultar los propios. */
function mapStorageError(error: unknown, fallback: string): Error {
  if (error instanceof Error && error.name === 'AbortError') return error;
  const detail = error instanceof Error ? error.message : '';
  if (detail === NO_SPACE_MESSAGE || /ENOSPC|no space left|disk full|sin espacio/i.test(detail)) {
    return new Error(NO_SPACE_MESSAGE);
  }
  if (detail.startsWith('El archivo supera el máximo')) return new Error(detail);
  if (isUserFacingMessage(detail)) return error instanceof Error ? error : new Error(detail);
  return new Error(fallback);
}

function allocateAttachmentPath(workspaceId: string, ext: string): { id: string; rel: string } {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = newId('att');
    const rel = attachmentRelativePath(workspaceId, id, ext);
    if (!relativeFileExists(rel)) return { id, rel };
  }
  throw new Error('No se pudo generar un nombre único para el adjunto. Inténtalo de nuevo.');
}

function allocateSketchPath(workspaceId: string, attachmentId: string): string {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const rel = sketchSourceRelativePath(workspaceId, attachmentId + '.' + newId('rev'));
    if (!relativeFileExists(rel)) return rel;
  }
  throw new Error('No se pudo generar una ruta única para el boceto. Inténtalo de nuevo.');
}

/** Copia un archivo elegido al almacenamiento de la app y lo registra en la nota. */
export async function addPickedAttachment(
  workspaceId: string,
  noteId: string,
  picked: PickedFile,
  kind: 'image' | 'file',
  options: AddAttachmentOptions = {},
): Promise<Attachment> {
  if (!isSafeId(workspaceId)) throw new Error('El espacio de trabajo no es válido.');
  if (kind !== 'image' && kind !== 'file') throw new Error('Tipo de adjunto inválido.');
  if (typeof picked.uri !== 'string' || !picked.uri.trim()) {
    throw new Error('No se pudo leer el archivo seleccionado.');
  }
  const fallbackName = kind === 'image' ? 'Imagen' : 'Archivo';
  const name = sanitizeFileName(picked.name, fallbackName, MAX_FILE_NAME_LENGTH);
  const mime = normalizeMime(picked.mime);
  const declaredSize =
    typeof picked.size === 'number' && Number.isFinite(picked.size) && picked.size >= 0 ? picked.size : null;

  // Preflight antes de copiar: tamaño declarado y espacio libre disponible.
  const sizeError = attachmentSizeError(declaredSize, MAX_ATTACHMENT_BYTES);
  if (sizeError) throw new Error(sizeError);
  throwIfAborted(options.signal);
  if (declaredSize !== null && declaredSize > 0) {
    const free = await availableDiskSpace();
    if (!hasEnoughDiskSpace(free, declaredSize, SPACE_MARGIN_BYTES)) throw new Error(NO_SPACE_MESSAGE);
  }

  const ext = safeAttachmentExtension(name, mime);
  const { id, rel } = allocateAttachmentPath(workspaceId, ext);

  let written: { size: number; sha256: string };
  try {
    written = await copyPickedFile(picked.uri, rel, { maxBytes: MAX_ATTACHMENT_BYTES, signal: options.signal });
  } catch (error) {
    throw mapStorageError(
      error,
      'No se pudo guardar el adjunto. Tu texto sigue guardado; inténtalo de nuevo.',
    );
  }

  // A partir de aquí el archivo copiado existe: cualquier fallo debe limpiarlo
  // sin tocar el original elegido por el usuario.
  try {
    throwIfAborted(options.signal);
    // Los selectores pueden omitir o reportar mal el tamaño; se valida lo copiado.
    if (written.size > MAX_ATTACHMENT_BYTES) throw new Error(attachmentLimitMessage(MAX_ATTACHMENT_BYTES));
    if (!/^[0-9a-f]{64}$/.test(written.sha256)) {
      throw new Error('No se pudo verificar la integridad del adjunto.');
    }
    if (declaredSize !== null && declaredSize > 0 && written.size === 0) {
      throw new Error('No se pudo leer el archivo seleccionado.');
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
    await insertAttachment(attachment);
    return attachment;
  } catch (error) {
    deleteRelativeFile(rel);
    throw mapStorageError(
      error,
      'No se pudo registrar el adjunto. Tu texto sigue guardado; inténtalo de nuevo.',
    );
  }
}

export async function removeAttachment(
  attachmentId: string,
  workspaceId: string,
  document?: { noteId: string; expectedBody: string },
): Promise<string | undefined> {
  const { localUris, body } = await deleteAttachment(attachmentId, workspaceId, document);
  deleteRelativeFiles(localUris);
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
  if (!isSafeId(workspaceId)) throw new Error('El espacio de trabajo no es válido.');
  const bytes = utf8Encode(sketchSourceJson(doc));
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new Error(attachmentLimitMessage(MAX_ATTACHMENT_BYTES));
  }
  const id = newId('att');
  const rel = allocateSketchPath(workspaceId, id);
  const now = new Date().toISOString();
  const meta: SketchMeta = {
    attachmentId: id,
    formatVersion: 1,
    sourceUri: rel,
    previewUri: null,
    width: doc.width,
    height: doc.height,
    updatedAt: now,
  };
  const attachment: Attachment = {
    id,
    workspaceId,
    noteId,
    kind: 'sketch',
    name: sanitizeFileName(name ?? '', defaultSketchName(), MAX_FILE_NAME_LENGTH),
    mime: SKETCH_MIME,
    size: bytes.length,
    sha256: sha256Hex(bytes),
    localUri: rel,
    altText: '',
    createdAt: now,
  };
  try {
    const free = await availableDiskSpace();
    if (!hasEnoughDiskSpace(free, bytes.length, SPACE_MARGIN_BYTES)) throw new Error(NO_SPACE_MESSAGE);
    await commitSketchRevision(null, rel, bytes, {
      write: writeBytes,
      read: readBytes,
      cleanup: deleteRelativeFile,
      currentPath: async () => (await getSketchRecord(id))?.meta.sourceUri ?? null,
      publish: async () => insertSketchAttachment(attachment, meta, doc.elements),
    });
  } catch (error) {
    throw mapStorageError(
      error,
      'No se pudo guardar el boceto. Tu nota sigue guardada; inténtalo de nuevo.',
    );
  }
  return { attachment, meta };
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
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new Error(attachmentLimitMessage(MAX_ATTACHMENT_BYTES));
  }
  const next = allocateSketchPath(attachment.workspaceId, attachment.id);
  let written: { size: number; sha256: string };
  try {
    const free = await availableDiskSpace();
    if (!hasEnoughDiskSpace(free, bytes.length, SPACE_MARGIN_BYTES)) throw new Error(NO_SPACE_MESSAGE);
    written = await commitSketchRevision(attachment.localUri, next, bytes, {
      write: writeBytes, read: readBytes, cleanup: deleteRelativeFile,
      currentPath: async () => (await getSketchRecord(attachment.id))?.meta.sourceUri ?? null,
      publish: (sourceUri, info) => saveSketchElements(attachment.id, attachment.workspaceId,
        { width: doc.width, height: doc.height }, doc.elements,
        { previousUri: attachment.localUri, sourceUri, size: info.size, sha256: info.sha256 }),
    });
  } catch (error) {
    throw mapStorageError(
      error,
      'No se pudo guardar el boceto. El archivo original no se ha modificado.',
    );
  }
  return { ...attachment, localUri: next, size: written.size, sha256: written.sha256 };
}
