// Reglas puras de nombres, rutas, MIME y tamaños para el almacenamiento de archivos.
// Sin dependencias nativas: se puede probar directamente con bun:test.

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const SPACE_MARGIN_BYTES = 4 * 1024 * 1024;
export const MAX_FILE_NAME_LENGTH = 120;
export const MAX_UNIQUE_NAME_ATTEMPTS = 1000;
export const MAX_RELATIVE_PATH_LENGTH = 300;
export const MAX_PATH_DEPTH = 16;

export const INVALID_PATH_MESSAGE = 'Ruta local inválida.';
export const NO_SPACE_MESSAGE =
  'No hay espacio suficiente en el dispositivo para guardar este adjunto. Tu texto sigue guardado.';

const ID_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const EXT_RE = /^[a-z0-9]{1,10}$/;
const MIME_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// Caracteres de control, bidi e invisibles que permiten suplantar nombres.
const INVISIBLE_RE = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

export function attachmentLimitMessage(maxBytes = MAX_ATTACHMENT_BYTES): string {
  const mb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  return `El archivo supera el máximo de ${mb} MB para adjuntos.`;
}

export function createAbortError(message = 'Operación cancelada.'): Error {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

export function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) throw createAbortError();
}

function isReservedWindowsName(name: string): boolean {
  const dot = name.indexOf('.');
  const base = (dot >= 0 ? name.slice(0, dot) : name).trim();
  return WINDOWS_RESERVED_RE.test(base);
}

/** Identificador seguro para usarse como un segmento de ruta. */
export function isSafePathSegment(value: unknown, maxLength = 128): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    ID_RE.test(value) &&
    !value.includes('..') &&
    !value.endsWith('.') &&
    !isReservedWindowsName(value)
  );
}

export function isSafeId(value: unknown, maxLength = 128): value is string {
  return isSafePathSegment(value, maxLength);
}

/** Ruta relativa POSIX estricta dentro de la carpeta de datos de la app. */
export function safeRelativePathSegments(path: unknown): string[] | null {
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_RELATIVE_PATH_LENGTH) return null;
  if (path.includes('\\') || path.startsWith('/') || path.endsWith('/') || path.includes('//')) return null;
  if (path.includes(':')) return null; // letras de unidad y flujos alternos de Windows
  const segments = path.split('/');
  if (!segments.length || segments.length > MAX_PATH_DEPTH) return null;
  for (const segment of segments) {
    if (!isSafePathSegment(segment)) return null;
  }
  return segments;
}

export function relativePathIsSafe(path: unknown): path is string {
  return safeRelativePathSegments(path) !== null;
}

export function assertRelativePath(path: unknown): string[] {
  const segments = safeRelativePathSegments(path);
  if (!segments) throw new Error(INVALID_PATH_MESSAGE);
  return segments;
}

/** Comprueba que un URI resuelto sigue contenido en el directorio raíz esperado. */
export function isResolvedInsideRoot(rootUri: string, candidateUri: string): boolean {
  if (typeof rootUri !== 'string' || typeof candidateUri !== 'string') return false;
  const root = rootUri.replace(/\/+$/, '');
  const candidate = candidateUri.replace(/\/+$/, '');
  if (!root || !candidate || !candidate.startsWith(`${root}/`)) return false;
  const relative = candidate.slice(root.length + 1);
  if (relative.includes('\\') || relative.includes('?') || relative.includes('#')) return false;
  if (relative.includes('..') || /%2e/i.test(relative)) return false;
  return relative.split('/').every((segment) => segment.length > 0);
}

export function normalizeExtension(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/^\.+/, '').toLowerCase();
  return EXT_RE.test(cleaned) ? cleaned : null;
}

export function extensionFromName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return null;
  return normalizeExtension(base.slice(dot + 1));
}

const MIME_CANONICAL: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'application/json': 'json',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'application/rtf': 'rtf',
  'application/epub+zip': 'epub',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  zip: 'application/zip',
  rtf: 'application/rtf',
  epub: 'application/epub+zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

export function normalizeMime(mime: unknown): string {
  if (typeof mime !== 'string') return 'application/octet-stream';
  const value = mime.split(';')[0].trim().toLowerCase();
  return MIME_RE.test(value) ? value : 'application/octet-stream';
}

export function extensionForMime(mime: unknown): string {
  const normalized = normalizeMime(mime);
  const mapped = MIME_CANONICAL[normalized];
  if (mapped) return mapped;
  const subtype = normalized.slice(normalized.indexOf('/') + 1);
  return EXT_RE.test(subtype) ? subtype : 'bin';
}

export function mimeForExtension(extOrName: unknown): string {
  if (typeof extOrName !== 'string') return 'application/octet-stream';
  const raw = extOrName.trim();
  if (!raw) return 'application/octet-stream';
  const ext = extensionFromName(raw) ?? normalizeExtension(raw);
  return (ext && EXT_MIME[ext]) || 'application/octet-stream';
}

/** Extensión segura para el archivo almacenado: primero el nombre, luego el MIME. */
export function safeAttachmentExtension(name: unknown, mime: unknown): string {
  return extensionFromName(name) ?? extensionForMime(mime);
}

type GraphemeSegmenter = {
  segment(input: string): Iterable<{ segment: string }>;
};

type SegmenterConstructor = new (
  locales?: string | string[],
  options?: { granularity?: 'grapheme' },
) => GraphemeSegmenter;

function splitGraphemes(value: string): string[] {
  if (typeof Intl !== 'undefined') {
    const Segmenter = (Intl as unknown as { Segmenter?: SegmenterConstructor }).Segmenter;
    if (typeof Segmenter === 'function') {
      try {
        const segmenter = new Segmenter('es', { granularity: 'grapheme' });
        const parts: string[] = [];
        for (const part of segmenter.segment(value)) parts.push(part.segment);
        return parts;
      } catch {
        // Segmenter no disponible o fallido: continuar con puntos de código.
      }
    }
  }
  return Array.from(value);
}

/** Recorta por grafemas completos para no partir pares sustitutos ni marcas combinantes. */
function truncateGraphemeSafe(value: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  if (value.length <= maxLength) return value;
  let result = '';
  for (const part of splitGraphemes(value)) {
    if (result.length + part.length > maxLength) break;
    result += part;
  }
  return result;
}

function tailGraphemeSafe(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const parts = splitGraphemes(value);
  let result = '';
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index];
    if (result.length + part.length > maxLength) break;
    result = part + result;
  }
  return result;
}

function truncateFileName(name: string, maxLength: number): string {
  if (name.length <= maxLength) return name;
  const dot = name.lastIndexOf('.');
  const rawExt = dot > 0 ? name.slice(dot) : '';
  const ext = rawExt.length > 1 && rawExt.length <= 16 && /^\.[A-Za-z0-9]+$/.test(rawExt) ? rawExt : '';
  if (!ext || maxLength <= ext.length) {
    return truncateGraphemeSafe(name, maxLength);
  }
  const stem = name.slice(0, dot);
  const budget = maxLength - ext.length;
  const baseCut = truncateGraphemeSafe(stem, budget);
  if (!baseCut) return truncateGraphemeSafe(name, maxLength);
  const trimmed = baseCut.replace(/[.\s]+$/g, '');
  return `${trimmed || baseCut}${ext}`;
}

/**
 * Nombre visible seguro: sin componentes de ruta, caracteres de control ni
 * caracteres prohibidos en sistemas de archivos. Conserva acentos y espacios.
 */
export function sanitizeFileName(
  name: unknown,
  fallback = 'archivo',
  maxLength = MAX_FILE_NAME_LENGTH,
): string {
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : MAX_FILE_NAME_LENGTH;
  const raw = typeof name === 'string' ? name : '';
  const component = raw.split(/[\\/]/).pop() ?? '';
  // Los nombres absurdamente largos solo importan por su final (extensión).
  const bounded = tailGraphemeSafe(component, 1024);
  let cleaned = bounded
    .replace(INVISIBLE_RE, ' ')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (!cleaned) return fallback;
  cleaned = truncateFileName(cleaned, limit).replace(/[.\s]+$/g, '');
  if (!cleaned) return fallback;
  if (isReservedWindowsName(cleaned)) {
    cleaned = truncateGraphemeSafe(`_${cleaned}`, limit) || '_';
  }
  return cleaned;
}

/** Genera un nombre único dentro de un directorio usando un predicado de existencia. */
export function uniqueFileName(
  name: string,
  exists: (candidate: string) => boolean,
  maxAttempts = MAX_UNIQUE_NAME_ATTEMPTS,
): string {
  const base = sanitizeFileName(name, 'archivo', MAX_FILE_NAME_LENGTH);
  if (!exists(base)) return base;
  const dot = base.lastIndexOf('.');
  const hasExt = dot > 0 && dot < base.length - 1 && base.length - dot <= 17;
  const stem = hasExt ? base.slice(0, dot) : base;
  const ext = hasExt ? base.slice(dot) : '';
  const limit = Math.max(
    1,
    Math.min(9999, Math.floor(Number.isFinite(maxAttempts) ? maxAttempts : MAX_UNIQUE_NAME_ATTEMPTS)),
  );
  for (let attempt = 2; attempt <= limit; attempt += 1) {
    const candidate = `${stem} (${attempt})${ext}`;
    if (!exists(candidate)) return candidate;
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const candidate = sanitizeFileName(`${stem}-${suffix}${ext}`, base, MAX_FILE_NAME_LENGTH);
    if (!exists(candidate)) return candidate;
  }
  return sanitizeFileName(`${stem}-${Date.now().toString(36)}${ext}`, base, MAX_FILE_NAME_LENGTH);
}

/** Devuelve el mensaje de error en español si el tamaño declarado excede el límite. */
export function attachmentSizeError(
  size: number | null | undefined,
  maxBytes = MAX_ATTACHMENT_BYTES,
): string | null {
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return null;
  return size > maxBytes ? attachmentLimitMessage(maxBytes) : null;
}

export function isAttachmentSizeAllowed(
  size: number | null | undefined,
  maxBytes = MAX_ATTACHMENT_BYTES,
): boolean {
  return attachmentSizeError(size, maxBytes) === null;
}

/** True si hay espacio para `requiredBytes` dejando un margen de seguridad. */
export function hasEnoughDiskSpace(
  availableBytes: number,
  requiredBytes: number | null | undefined,
  marginBytes = SPACE_MARGIN_BYTES,
): boolean {
  if (typeof requiredBytes !== 'number' || !Number.isFinite(requiredBytes) || requiredBytes <= 0) return true;
  if (typeof availableBytes !== 'number' || !Number.isFinite(availableBytes)) return true;
  const margin = Number.isFinite(marginBytes) && marginBytes > 0 ? marginBytes : 0;
  return requiredBytes <= availableBytes - margin;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) {
    const rounded = Math.round(bytes);
    if (rounded >= 1024) return `${Math.round(rounded / 1024)} KB`;
    return `${rounded} B`;
  }
  if (bytes < 1024 * 1024) {
    if (bytes < 10240) return `${(bytes / 1024).toFixed(1)} KB`;
    const roundedKb = Math.round(bytes / 1024);
    if (roundedKb >= 1024) return `${Math.round(roundedKb / 1024)} MB`;
    return `${roundedKb} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
