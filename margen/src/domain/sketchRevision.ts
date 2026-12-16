import { sha256Hex } from './sha256';

export interface SketchRevisionStorage {
  write: (path: string, bytes: Uint8Array) => Promise<{size:number; sha256:string}>;
  read: (path: string) => Promise<Uint8Array>;
  publish: (path: string, info: {size:number; sha256:string}) => Promise<void>;
  cleanup: (path: string) => void;
  currentPath: () => Promise<string | null>;
}

/** Limpieza best-effort: un fallo al borrar no debe perder la fuente verificada ni ocultar el error original. */
function safeCleanup(storage: SketchRevisionStorage, path: string): void {
  try {
    storage.cleanup(path);
  } catch {
    /* El archivo huérfano es preferible a perder la revisión publicada. */
  }
}

/** Keep the previous revision until a verified immutable source is published. */
export async function commitSketchRevision(previous: string | null, next: string, bytes: Uint8Array, storage: SketchRevisionStorage) {
  if (previous === next) throw new Error('La revisión necesita una ruta nueva.');
  let info: {size:number; sha256:string};
  try {
    info = await storage.write(next, bytes);
    const saved = await storage.read(next);
    if (info.size !== bytes.length || saved.length !== bytes.length ||
      info.sha256 !== sha256Hex(bytes) || sha256Hex(saved) !== info.sha256) {
      throw new Error('No se pudo verificar la nueva revisión del boceto.');
    }
  } catch (error) {
    safeCleanup(storage, next);
    throw error;
  }
  try {
    await storage.publish(next, info);
  } catch (error) {
    // If commit status is ambiguous, never discard a source that may be referenced.
    let path: string | null | undefined;
    try { path = await storage.currentPath(); } catch { /* retain staged bytes */ }
    if (path === next) { if (previous !== null) safeCleanup(storage, previous); return info; }
    if (path !== undefined) safeCleanup(storage, next);
    throw error;
  }
  if (previous !== null) safeCleanup(storage, previous);
  return info;
}
