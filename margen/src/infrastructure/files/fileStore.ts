import { Directory, File, Paths } from 'expo-file-system';
import { sha256Hex, utf8Encode } from '@/domain/sha256';
import {
  assertRelativePath,
  attachmentLimitMessage,
  hasEnoughDiskSpace,
  INVALID_PATH_MESSAGE,
  isResolvedInsideRoot,
  isSafeId,
  MAX_FILE_NAME_LENGTH,
  MAX_UNIQUE_NAME_ATTEMPTS,
  NO_SPACE_MESSAGE,
  normalizeExtension,
  sanitizeFileName,
  throwIfAborted,
  uniqueFileName,
} from './filePolicy';

const ROOT_DIR = 'margen';
const EXPORT_CACHE_DIR = 'margen-exports';
const MAX_CLEANUP_DEPTH = 8;
export const TEMP_FILE_SUFFIX = '.part';
/** Antigüedad mínima para considerar huérfano un temporal en la limpieza oportunista. */
export const TEMP_FILE_ORPHAN_AGE_MS = 60 * 60 * 1000;
/** Evita recorrer el árbol de datos en cada escritura de la sesión. */
const TEMP_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
let lastTempCleanupAt = 0;

/** Directorio raíz de datos de la app. Toda ruta relativa se resuelve dentro de él. */
function appRootDir(): Directory {
  return new Directory(Paths.document, ROOT_DIR);
}

function fileFor(relativePath: string): File {
  const segments = assertRelativePath(relativePath);
  const root = appRootDir();
  const file = new File(root, ...segments);
  if (!isResolvedInsideRoot(root.uri, file.uri)) throw new Error(INVALID_PATH_MESSAGE);
  return file;
}

function directoryFor(relativePath: string): Directory {
  const segments = assertRelativePath(relativePath);
  const root = appRootDir();
  const dir = new Directory(root, ...segments);
  if (!isResolvedInsideRoot(root.uri, dir.uri)) throw new Error(INVALID_PATH_MESSAGE);
  return dir;
}

function ensureParent(file: File): void {
  ensureAppDirs();
  if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true, idempotent: true });
}

function deleteQuietly(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // Limpieza de mejor esfuerzo.
  }
}

function makeTempName(): string {
  return `tmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}${TEMP_FILE_SUFFIX}`;
}

function tempSibling(destination: File): { file: File; name: string } {
  const parent = destination.parentDirectory;
  let name = makeTempName();
  let file = new File(parent, name);
  for (let attempt = 0; attempt < 4 && file.exists; attempt += 1) {
    name = makeTempName();
    file = new File(parent, name);
  }
  return { file, name };
}

/** Crea la carpeta raíz de datos de la app si no existe. */
export function ensureAppDirs(): void {
  const root = appRootDir();
  if (!root.exists) root.create({ intermediates: true, idempotent: true });
  // Limpieza oportunista de temporales huérfanos (escrituras interrumpidas).
  // Nunca lanza ni borra temporales recientes que otra escritura pueda estar usando.
  const now = Date.now();
  if (now - lastTempCleanupAt < TEMP_CLEANUP_INTERVAL_MS) return;
  lastTempCleanupAt = now;
  try {
    cleanupTempFiles('', { olderThanMs: TEMP_FILE_ORPHAN_AGE_MS, recursive: true });
  } catch {
    // La limpieza es de mejor esfuerzo: nunca bloquea el arranque ni una escritura.
  }
}

export function relativeToUri(relativePath: string): string {
  return fileFor(relativePath).uri;
}

export function relativeFileExists(relativePath: string): boolean {
  try {
    return fileFor(relativePath).exists;
  } catch {
    return false;
  }
}

export async function writeBytes(relativePath: string, data: Uint8Array): Promise<{ size: number; sha256: string }> {
  const dest = fileFor(relativePath);
  ensureParent(dest);
  const temp = tempSibling(dest);
  try {
    temp.file.create({ intermediates: true, overwrite: true });
    await temp.file.write(data);
    await temp.file.move(dest, { overwrite: true });
  } catch (error) {
    deleteQuietly(new File(dest.parentDirectory, temp.name));
    throw error;
  }
  return { size: data.length, sha256: sha256Hex(data) };
}

export function writeBytesSync(relativePath: string, data: Uint8Array): { size: number; sha256: string } {
  const dest = fileFor(relativePath);
  ensureParent(dest);
  const temp = tempSibling(dest);
  try {
    temp.file.create({ intermediates: true, overwrite: true });
    temp.file.writeSync(data);
    temp.file.moveSync(dest, { overwrite: true });
  } catch (error) {
    deleteQuietly(new File(dest.parentDirectory, temp.name));
    throw error;
  }
  return { size: data.length, sha256: sha256Hex(data) };
}

export async function writeText(relativePath: string, text: string): Promise<{ size: number; sha256: string }> {
  return writeBytes(relativePath, utf8Encode(text));
}

export async function readBytes(relativePath: string, maxBytes?: number): Promise<Uint8Array> {
  const file = fileFor(relativePath);
  if (!file.exists) throw new Error('No se encontró un archivo local.');
  if (typeof maxBytes === 'number' && typeof file.size === 'number' && file.size > maxBytes) {
    throw new Error('El archivo local excede el tamaño máximo permitido.');
  }
  const data = await file.bytes();
  const out = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (typeof maxBytes === 'number' && out.length > maxBytes) {
    throw new Error('El archivo local excede el tamaño máximo permitido.');
  }
  return out;
}

export async function readText(relativePath: string): Promise<string> {
  const file = fileFor(relativePath);
  if (!file.exists) throw new Error('No se encontró un archivo local.');
  return file.text();
}

export function deleteRelativeFile(relativePath: string): void {
  try {
    const file = fileFor(relativePath);
    deleteQuietly(file);
  } catch {
    // Ruta inválida: nunca borrar fuera de la carpeta de datos de la app.
  }
}

export function deleteRelativeFiles(paths: string[]): void {
  const seen = new Set<string>();
  for (const p of paths) {
    if (typeof p !== 'string' || seen.has(p)) continue;
    seen.add(p);
    deleteRelativeFile(p);
  }
}

export function deleteWorkspaceDir(workspaceId: string): void {
  if (!isSafeId(workspaceId)) return;
  try {
    const dir = directoryFor(`workspaces/${workspaceId}`);
    if (dir.exists) dir.delete();
  } catch {
    // mejor esfuerzo
  }
}

function tempFileAgeLimit(olderThanMs: number | undefined): number | null {
  if (typeof olderThanMs !== 'number' || !Number.isFinite(olderThanMs) || olderThanMs <= 0) return null;
  return Date.now() - olderThanMs;
}

function tempFileIsOrphan(file: File, cutoff: number | null): boolean {
  if (cutoff === null) return true;
  try {
    const stamp =
      typeof file.lastModified === 'number'
        ? file.lastModified
        : typeof file.modificationTime === 'number'
          ? file.modificationTime
          : null;
    // Sin fecha fiable no se arriesga: podría ser una escritura en curso.
    return stamp !== null && Number.isFinite(stamp) && stamp <= cutoff;
  } catch {
    return false;
  }
}

function removeTempFilesIn(
  dir: Directory,
  cutoff: number | null,
  recursive: boolean,
  depth: number,
  rootUri: string,
): number {
  if (depth > MAX_CLEANUP_DEPTH) return 0;
  try {
    if (!dir.exists) return 0;
  } catch {
    return 0;
  }
  let entries: (File | Directory)[];
  try {
    entries = dir.list();
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!isResolvedInsideRoot(rootUri, entry.uri)) continue;
    if (entry instanceof File) {
      if (!entry.name.endsWith(TEMP_FILE_SUFFIX)) continue;
      try {
        if (!entry.exists || !tempFileIsOrphan(entry, cutoff)) continue;
        entry.delete();
        removed += 1;
      } catch {
        // mejor esfuerzo
      }
    } else if (recursive && entry instanceof Directory) {
      removed += removeTempFilesIn(entry, cutoff, recursive, depth + 1, rootUri);
    }
  }
  return removed;
}

export interface CleanupTempFilesOptions {
  /** Solo elimina temporales con al menos esta antigüedad (ms). Sin definir, elimina todos. */
  olderThanMs?: number;
  /** Recorre también los subdirectorios. */
  recursive?: boolean;
}

/** Elimina archivos temporales huérfanos (de escrituras interrumpidas) en un directorio relativo. */
export function cleanupTempFiles(relativeDir = '', options: CleanupTempFilesOptions = {}): number {
  try {
    const dir = relativeDir === '' ? appRootDir() : directoryFor(relativeDir);
    return removeTempFilesIn(dir, tempFileAgeLimit(options.olderThanMs), options.recursive === true, 0, dir.uri);
  } catch {
    return 0;
  }
}

export interface CopyFileOptions {
  maxBytes?: number;
  signal?: AbortSignal;
  /** Omite la comprobación previa de espacio (útil si el llamador ya la hizo). */
  checkSpace?: boolean;
}

/**
 * Copia un archivo elegido por el sistema (content:// o file://) al almacenamiento de la app.
 * Copia primero a un temporal en el mismo directorio, verifica tamaño y SHA-256 y solo
 * entonces reemplaza el destino. Un error o cancelación nunca deja el destino parcial.
 */
export async function copyPickedFile(
  sourceUri: string,
  relativePath: string,
  options: CopyFileOptions = {},
): Promise<{ size: number; sha256: string }> {
  if (typeof sourceUri !== 'string' || !sourceUri.trim()) {
    throw new Error('No se pudo leer el archivo seleccionado.');
  }
  throwIfAborted(options.signal);
  const dest = fileFor(relativePath);
  ensureParent(dest);
  let src: File;
  try {
    src = new File(sourceUri);
  } catch {
    throw new Error('No se pudo leer el archivo seleccionado.');
  }

  const maxBytes =
    typeof options.maxBytes === 'number' && Number.isFinite(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : undefined;
  let reportedSize = 0;
  try {
    const reported = src.size;
    if (typeof reported === 'number' && Number.isFinite(reported) && reported > 0) reportedSize = reported;
  } catch {
    // Algunos content:// no exponen el tamaño; se valida sobre los bytes copiados.
  }
  if (maxBytes !== undefined && reportedSize > maxBytes) {
    throw new Error(attachmentLimitMessage(maxBytes));
  }
  if (options.checkSpace !== false && reportedSize > 0) {
    const free = await availableDiskSpace();
    if (!hasEnoughDiskSpace(free, reportedSize)) throw new Error(NO_SPACE_MESSAGE);
  }

  const temp = tempSibling(dest);
  const tempFileAt = () => new File(dest.parentDirectory, temp.name);
  try {
    await src.copy(temp.file, { overwrite: true });
    throwIfAborted(options.signal);
    if (!temp.file.exists) throw new Error('No se pudo copiar el archivo.');
    const size =
      typeof temp.file.size === 'number' && Number.isFinite(temp.file.size) ? Math.max(0, temp.file.size) : 0;
    if (maxBytes !== undefined && size > maxBytes) throw new Error(attachmentLimitMessage(maxBytes));
    const digest = await temp.file.digest('SHA-256');
    const sha256 = typeof digest === 'string' ? digest.toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('No se pudo verificar la integridad del archivo.');
    throwIfAborted(options.signal);
    await temp.file.move(dest, { overwrite: true });
    return { size, sha256 };
  } catch (error) {
    deleteQuietly(tempFileAt());
    throw error;
  }
}

export async function availableDiskSpace(): Promise<number> {
  try {
    const free = Paths.availableDiskSpace;
    return typeof free === 'number' && Number.isFinite(free) ? free : Number.MAX_SAFE_INTEGER;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

export function attachmentRelativePath(workspaceId: string, attachmentId: string, ext: string): string {
  if (!isSafeId(workspaceId)) throw new Error('Identificador de espacio inválido.');
  if (!isSafeId(attachmentId)) throw new Error('Identificador de adjunto inválido.');
  const cleanExt = normalizeExtension(ext);
  if (!cleanExt) throw new Error('Extensión de archivo inválida.');
  return `workspaces/${workspaceId}/attachments/${attachmentId}.${cleanExt}`;
}

export function sketchSourceRelativePath(workspaceId: string, attachmentId: string): string {
  if (!isSafeId(workspaceId)) throw new Error('Identificador de espacio inválido.');
  if (!isSafeId(attachmentId)) throw new Error('Identificador de boceto inválido.');
  return `workspaces/${workspaceId}/sketches/${attachmentId}.sketch.json`;
}

/** Escribe un archivo temporal para compartir (caché de la app) con nombre único y seguro. */
export async function writeCacheExportFile(filename: string, data: Uint8Array, maxBytes?: number): Promise<string> {
  if (typeof maxBytes === 'number' && data.length > maxBytes) {
    throw new Error('El archivo de exportación excede el tamaño máximo permitido.');
  }
  const dir = new Directory(Paths.cache, EXPORT_CACHE_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  try {
    removeTempFilesIn(dir, tempFileAgeLimit(TEMP_FILE_ORPHAN_AGE_MS), false, 0, dir.uri);
  } catch {
    // mejor esfuerzo
  }
  // El nombre del archivo de caché no necesita ser idéntico al visible: evita
  // caracteres que alteran la semántica de un URI (# fragmento, % escape).
  const baseName = sanitizeFileName(filename, 'margen-export', MAX_FILE_NAME_LENGTH).replace(/[#%]/g, '_');
  const safeName = uniqueFileName(
    baseName,
    (candidate) => new File(dir, candidate).exists,
    MAX_UNIQUE_NAME_ATTEMPTS,
  );
  const destination = new File(dir, safeName);
  if (!isResolvedInsideRoot(dir.uri, destination.uri)) throw new Error(INVALID_PATH_MESSAGE);
  const name = makeTempName();
  try {
    const temp = new File(dir, name);
    temp.create({ overwrite: true });
    await temp.write(data);
    await new File(dir, name).move(destination, { overwrite: true });
  } catch (error) {
    deleteQuietly(new File(dir, name));
    throw error;
  }
  return destination.uri;
}

// Reexportaciones aditivas de las reglas puras usadas por adjuntos y pantallas.
export {
  MAX_ATTACHMENT_BYTES,
  extensionForMime,
  formatBytes,
  mimeForExtension,
  relativePathIsSafe,
  sanitizeFileName,
} from './filePolicy';
