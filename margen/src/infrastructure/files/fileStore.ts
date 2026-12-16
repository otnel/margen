import { Directory, File, Paths } from 'expo-file-system';
import { sha256Hex, utf8Encode } from '@/domain/sha256';

const ROOT_DIR = 'margen';
const SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;

function assertRelativePath(relativePath: string): string[] {
  if (!relativePath || relativePath.includes('\\') || relativePath.startsWith('/') || relativePath.includes(':')) {
    throw new Error('Ruta local inválida.');
  }
  const segments = relativePath.split('/');
  if (!segments.length || segments.some((s) => !s || s === '.' || s === '..' || !SEGMENT_RE.test(s))) {
    throw new Error('Ruta local inválida.');
  }
  return segments;
}

function fileFor(relativePath: string): File {
  return new File(Paths.document, ROOT_DIR, ...assertRelativePath(relativePath));
}

/** Crea la carpeta raíz de datos de la app si no existe. */
export function ensureAppDirs(): void {
  const root = new Directory(Paths.document, ROOT_DIR);
  if (!root.exists) root.create({ intermediates: true, idempotent: true });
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
  ensureAppDirs();
  const file = fileFor(relativePath);
  if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true, idempotent: true });
  file.create({ intermediates: true, overwrite: true });
  await file.write(data);
  return { size: data.length, sha256: sha256Hex(data) };
}

export function writeBytesSync(relativePath: string, data: Uint8Array): { size: number; sha256: string } {
  ensureAppDirs();
  const file = fileFor(relativePath);
  if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true, idempotent: true });
  file.create({ intermediates: true, overwrite: true });
  file.writeSync(data);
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
    if (file.exists) file.delete();
  } catch {
    // Limpieza de mejor esfuerzo; los datos ya se borraron de la base.
  }
}

export function deleteRelativeFiles(paths: string[]): void {
  for (const p of paths) deleteRelativeFile(p);
}

export function deleteWorkspaceDir(workspaceId: string): void {
  try {
    const dir = new Directory(Paths.document, ROOT_DIR, 'workspaces', workspaceId);
    if (dir.exists) dir.delete();
  } catch {
    // mejor esfuerzo
  }
}

/** Copia un archivo elegido por el sistema (content:// o file://) al almacenamiento de la app. */
export async function copyPickedFile(sourceUri: string, relativePath: string): Promise<{ size: number; sha256: string }> {
  ensureAppDirs();
  const dest = fileFor(relativePath);
  if (!dest.parentDirectory.exists) dest.parentDirectory.create({ intermediates: true, idempotent: true });
  if (dest.exists) dest.delete();
  const src = new File(sourceUri);
  await src.copy(dest);
  const size = typeof dest.size === 'number' ? dest.size : 0;
  const sha256 = (await dest.digest('SHA-256')).toLowerCase();
  return { size, sha256 };
}

export async function availableDiskSpace(): Promise<number> {
  try {
    return Paths.availableDiskSpace;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

export function attachmentRelativePath(workspaceId: string, attachmentId: string, ext: string): string {
  return `workspaces/${workspaceId}/attachments/${attachmentId}.${ext}`;
}

export function sketchSourceRelativePath(workspaceId: string, attachmentId: string): string {
  return `workspaces/${workspaceId}/sketches/${attachmentId}.sketch.json`;
}

/** Escribe un archivo temporal para compartir (caché de la app). */
export async function writeCacheExportFile(filename: string, data: Uint8Array, maxBytes?: number): Promise<string> {
  if (typeof maxBytes === 'number' && data.length > maxBytes) {
    throw new Error('El archivo de exportación excede el tamaño máximo permitido.');
  }
  const dir = new Directory(Paths.cache, 'margen-exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const safeName = filename.replace(/[^A-Za-z0-9_.-]/g, '_') || 'margen-export';
  const file = new File(dir, safeName);
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(data);
  return file.uri;
}
