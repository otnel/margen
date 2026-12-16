import { unzipSync, zipSync, type Zippable } from 'fflate';
import {
  ContextPackBuildError,
  isSafePackEntryPath,
  MAX_PACK_FILES,
  MAX_PACK_TOTAL_BYTES,
  PACK_LIMIT_MESSAGES,
} from '@/domain/contextPack';

/** Margen acotado para cabeceras ZIP; una carga comprimida mayor no puede ser un paquete válido. */
export const MAX_PACK_ZIP_BYTES = MAX_PACK_TOTAL_BYTES + 16 * 1024 * 1024;
/** Límite de expansión por entrada (protección extra contra ZIP bombs). */
export const MAX_PACK_COMPRESSION_RATIO = 200;
const RATIO_CHECK_MIN_BYTES = 1024 * 1024;

const ZIP_TOO_LARGE = 'El paquete comprimido excede el tamaño máximo permitido.';
const ZIP_CORRUPT = 'No se pudo leer el archivo ZIP. ¿Está dañado o incompleto?';

/** Formatos ya comprimidos: se almacenan sin volver a deflate para ahorrar CPU y no expandirlos. */
const STORED_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif', 'avif', 'ico',
  'mp3', 'm4a', 'aac', 'ogg', 'opus', 'mp4', 'mov', 'webm',
  'zip', 'gz', 'br', 'xz', '7z',
]);

/** Nivel de compresión por entrada; `0` (almacenar) para medios ya comprimidos. */
export function zipEntryCompressionLevel(path: string): 0 | 6 {
  const dot = path.lastIndexOf('.');
  const ext = dot >= 0 ? path.slice(dot + 1).toLowerCase() : '';
  return STORED_EXTENSIONS.has(ext) ? 0 : 6;
}

/** Comprime el mapa de archivos del Context Pack aplicando los mismos límites que la importación. */
export function zipPackFiles(files: Record<string, Uint8Array>): Uint8Array {
  const names = Object.keys(files);
  if (names.length > MAX_PACK_FILES) {
    throw new ContextPackBuildError('too_many_files', PACK_LIMIT_MESSAGES.tooManyFiles);
  }
  let total = 0;
  const zippable: Zippable = {};
  for (const name of names) {
    if (!isSafePackEntryPath(name)) {
      throw new ContextPackBuildError('unsafe_path', `Ruta no permitida en el paquete: ${name}`);
    }
    const bytes = files[name];
    if (!(bytes instanceof Uint8Array)) {
      throw new ContextPackBuildError('invalid_input', `Archivo inválido en el paquete: ${name}`);
    }
    if (bytes.length > MAX_PACK_TOTAL_BYTES - total) {
      throw new ContextPackBuildError('too_large', PACK_LIMIT_MESSAGES.tooLarge);
    }
    total += bytes.length;
    zippable[name] = zipEntryCompressionLevel(name) === 0 ? [bytes, { level: 0 }] : bytes;
  }
  const zipped = zipSync(zippable, { level: 6 });
  if (zipped.length > MAX_PACK_ZIP_BYTES) {
    throw new ContextPackBuildError('too_large', PACK_LIMIT_MESSAGES.tooLarge);
  }
  return zipped;
}

/** Descomprime con límites para reducir riesgo de ZIP bombs antes y después de descomprimir. */
export function unzipPackBytes(zipBytes: Uint8Array): { ok: true; files: Record<string, Uint8Array> } | { ok: false; error: string } {
  if (!(zipBytes instanceof Uint8Array) || zipBytes.length === 0) return { ok: false, error: 'El archivo está vacío.' };
  if (zipBytes.length > MAX_PACK_ZIP_BYTES) return { ok: false, error: ZIP_TOO_LARGE };

  let declaredTotal = 0;
  let declaredCount = 0;
  let compressedTotal = 0;
  const seen = new Set<string>();
  let rejected = '';

  try {
    const files = unzipSync(zipBytes, {
      filter: (info) => {
        if (rejected) return false;
        const name = info.name;
        if (name.endsWith('/')) return false;
        if (!isSafePackEntryPath(name)) {
          rejected = `El paquete contiene una ruta no permitida: ${name}`;
          return false;
        }
        if (seen.has(name)) {
          rejected = `El paquete contiene archivos duplicados: ${name}`;
          return false;
        }
        seen.add(name);
        declaredCount += 1;
        if (declaredCount > MAX_PACK_FILES) {
          rejected = PACK_LIMIT_MESSAGES.tooManyFiles;
          return false;
        }
        const originalSize = info.originalSize;
        const compressedSize = info.size;
        if (!Number.isFinite(originalSize) || originalSize < 0 || originalSize > MAX_PACK_TOTAL_BYTES - declaredTotal) {
          rejected = PACK_LIMIT_MESSAGES.tooLarge;
          return false;
        }
        if (!Number.isFinite(compressedSize) || compressedSize < 0 || compressedSize > MAX_PACK_ZIP_BYTES - compressedTotal) {
          rejected = ZIP_TOO_LARGE;
          return false;
        }
        if (originalSize > RATIO_CHECK_MIN_BYTES) {
          if (compressedSize === 0 || originalSize > compressedSize * MAX_PACK_COMPRESSION_RATIO) {
            rejected = 'El paquete comprimido tiene una expansión anormal.';
            return false;
          }
        }
        declaredTotal += originalSize;
        compressedTotal += compressedSize;
        return true;
      },
    });
    if (rejected) return { ok: false, error: rejected };

    // Verificación posterior sobre tamaños reales: no confiar solo en las cabeceras declaradas.
    let actualTotal = 0;
    let actualCount = 0;
    for (const name of Object.keys(files)) {
      if (!isSafePackEntryPath(name)) return { ok: false, error: `El paquete contiene una ruta no permitida: ${name}` };
      const bytes = files[name];
      if (!(bytes instanceof Uint8Array)) return { ok: false, error: ZIP_CORRUPT };
      actualCount += 1;
      if (actualCount > MAX_PACK_FILES) return { ok: false, error: PACK_LIMIT_MESSAGES.tooManyFiles };
      if (bytes.length > MAX_PACK_TOTAL_BYTES - actualTotal) return { ok: false, error: PACK_LIMIT_MESSAGES.tooLarge };
      actualTotal += bytes.length;
    }
    return { ok: true, files };
  } catch {
    return { ok: false, error: ZIP_CORRUPT };
  }
}
