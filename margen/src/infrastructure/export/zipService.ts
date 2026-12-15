import { unzipSync, zipSync } from 'fflate';
import { isSafePackPath, MAX_PACK_FILES, MAX_PACK_TOTAL_BYTES } from '@/domain/contextPack';

/** Comprime el mapa de archivos del Context Pack. */
export function zipPackFiles(files: Record<string, Uint8Array>): Uint8Array {
  return zipSync(files, { level: 6 });
}

/** Descomprime con límites para reducir riesgo de ZIP bombs antes de descomprimir cada entrada. */
export function unzipPackBytes(zipBytes: Uint8Array): { ok: true; files: Record<string, Uint8Array> } | { ok: false; error: string } {
  if (!(zipBytes instanceof Uint8Array) || zipBytes.length === 0) return { ok: false, error: 'El archivo está vacío.' };
  let total = 0;
  let count = 0;
  let rejected = '';
  try {
    const files = unzipSync(zipBytes, {
      filter: (info) => {
        const name = info.name;
        const isMeta = name === 'manifest.json' || name === 'contexto.md' || name === 'grafo.json';
        if (!isMeta && !isSafePackPath(name)) {
          rejected = `El paquete contiene una ruta no permitida: ${name}`;
          return false;
        }
        if (name.endsWith('/')) return false;
        count += 1;
        total += info.originalSize;
        if (count > MAX_PACK_FILES) {
          rejected = 'El paquete contiene demasiados archivos.';
          return false;
        }
        if (!Number.isFinite(info.originalSize) || info.originalSize > MAX_PACK_TOTAL_BYTES || total > MAX_PACK_TOTAL_BYTES) {
          rejected = 'El paquete excede el tamaño máximo permitido.';
          return false;
        }
        return true;
      },
    });
    if (rejected) return { ok: false, error: rejected };
    return { ok: true, files };
  } catch {
    return { ok: false, error: 'No se pudo leer el archivo ZIP. ¿Está dañado o incompleto?' };
  }
}
