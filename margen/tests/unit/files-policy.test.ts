import { describe, expect, test } from 'bun:test';
import {
  MAX_ATTACHMENT_BYTES,
  SPACE_MARGIN_BYTES,
  INVALID_PATH_MESSAGE,
  attachmentLimitMessage,
  attachmentSizeError,
  assertRelativePath,
  createAbortError,
  extensionForMime,
  extensionFromName,
  formatBytes,
  hasEnoughDiskSpace,
  isAttachmentSizeAllowed,
  isResolvedInsideRoot,
  isSafeId,
  isSafePathSegment,
  mimeForExtension,
  normalizeExtension,
  normalizeMime,
  relativePathIsSafe,
  safeAttachmentExtension,
  safeRelativePathSegments,
  sanitizeFileName,
  throwIfAborted,
  uniqueFileName,
} from '../../src/infrastructure/files/filePolicy';

describe('sanitizeFileName', () => {
  test('conserva nombres normales, acentos y espacios', () => {
    expect(sanitizeFileName('Mi documento (1).pdf')).toBe('Mi documento (1).pdf');
    expect(sanitizeFileName('ñandú 🪶.png')).toBe('ñandú 🪶.png');
  });

  test('descarta componentes de ruta y traversal', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\ana\\foto.JPG')).toBe('foto.JPG');
    expect(sanitizeFileName('a/b/../c.txt')).toBe('c.txt');
    expect(sanitizeFileName('..\\..\\secreto')).toBe('secreto');
  });

  test('reemplaza caracteres prohibidos y elimina controles e invisibles', () => {
    expect(sanitizeFileName('a<b>c:d"e|f?g*h.txt')).toBe('a_b_c_d_e_f_g_h.txt');
    expect(sanitizeFileName('a\u0000b\u0007c\u200bd.txt')).toBe('a b c d.txt');
    expect(sanitizeFileName('  ..hola..  ')).toBe('hola');
  });

  test('usa el fallback cuando no queda nombre', () => {
    expect(sanitizeFileName('')).toBe('archivo');
    expect(sanitizeFileName('   ')).toBe('archivo');
    expect(sanitizeFileName('...')).toBe('archivo');
    expect(sanitizeFileName('/', 'Imagen')).toBe('Imagen');
    expect(sanitizeFileName(undefined, 'Archivo')).toBe('Archivo');
    expect(sanitizeFileName(null, 'Archivo')).toBe('Archivo');
    // El fallback se devuelve intacto (p. ej. «Boceto 16 dic, 07:30»).
    expect(sanitizeFileName('', 'Boceto 16 dic, 07:30')).toBe('Boceto 16 dic, 07:30');
  });

  test('neutraliza nombres reservados de Windows', () => {
    expect(sanitizeFileName('CON.txt')).toBe('_CON.txt');
    expect(sanitizeFileName('nul')).toBe('_nul');
    expect(sanitizeFileName('COM1.pdf')).toBe('_COM1.pdf');
    expect(sanitizeFileName('console.txt')).toBe('console.txt');
  });

  test('recorta nombres largos conservando la extensión', () => {
    const long = sanitizeFileName('a'.repeat(300) + '.pdf', 'archivo', 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith('.pdf')).toBe(true);
    const huge = sanitizeFileName('b'.repeat(5000));
    expect(huge.length).toBeLessThanOrEqual(120);
    const noExt = sanitizeFileName('c'.repeat(200), 'archivo', 30);
    expect(noExt).toBe('c'.repeat(30));
  });
});

describe('rutas relativas e identificadores', () => {
  test('acepta rutas internas válidas', () => {
    expect(relativePathIsSafe('workspaces/ws_1/attachments/att_1.png')).toBe(true);
    expect(relativePathIsSafe('workspaces/ws_1/sketches/att_1.rev_2.sketch.json')).toBe(true);
    expect(safeRelativePathSegments('workspaces/ws_1/attachments/att_1.png')).toEqual([
      'workspaces',
      'ws_1',
      'attachments',
      'att_1.png',
    ]);
    expect(relativePathIsSafe('a/b')).toBe(true);
  });

  test('rechaza traversal, rutas absolutas y segmentos inválidos', () => {
    const invalid = [
      '',
      '/abs/path',
      'a//b',
      'a/',
      'a\\b',
      'a/../b',
      'a/./b',
      'a/..',
      '..',
      '.',
      'a:b',
      'C:/x/y',
      'a/\u0000b',
      'a/ b',
      'a/.hidden',
      'a/trail.',
      'a/con',
      'a/b..c',
      'a/b/'.repeat(20),
      'x'.repeat(301),
      null,
      123,
    ];
    for (const candidate of invalid) {
      expect(relativePathIsSafe(candidate)).toBe(false);
      expect(safeRelativePathSegments(candidate)).toBeNull();
    }
    expect(() => assertRelativePath('a/../b')).toThrow(INVALID_PATH_MESSAGE);
    expect(assertRelativePath('workspaces/ws_1/attachments/att_1.png')).toHaveLength(4);
  });

  test('isSafeId valida ids usados como nombre de archivo', () => {
    expect(isSafeId('att_123')).toBe(true);
    expect(isSafeId('ws_abc-def')).toBe(true);
    expect(isSafeId('att_1.rev_2')).toBe(true);
    expect(isSafePathSegment('_tmp')).toBe(true);
    for (const bad of ['', '../x', 'a/b', 'a\\b', '.x', 'x.', 'a..b', 'con', 'NUL.txt', 'a b', 'a:b', 'x'.repeat(129), null]) {
      expect(isSafeId(bad)).toBe(false);
    }
  });

  test('isResolvedInsideRoot confina el destino al directorio de la app', () => {
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen/workspaces/ws/a.png')).toBe(true);
    expect(isResolvedInsideRoot('file:///data/margen/', 'file:///data/margen/a')).toBe(true);
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen2/a.png')).toBe(false);
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen')).toBe(false);
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen/../secreto')).toBe(false);
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen/%2e%2e/secreto')).toBe(false);
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen/a\\b')).toBe(false);
    expect(isResolvedInsideRoot('file:///data/margen', 'file:///data/margen/a?x=1')).toBe(false);
    expect(isResolvedInsideRoot('', 'file:///a')).toBe(false);
  });
});

describe('extensiones y MIME', () => {
  test('normaliza extensiones', () => {
    expect(normalizeExtension(' .JPG ')).toBe('jpg');
    expect(normalizeExtension('.jpeg')).toBe('jpeg');
    expect(normalizeExtension('png')).toBe('png');
    expect(normalizeExtension('../png')).toBeNull();
    expect(normalizeExtension('verylongextension')).toBeNull();
    expect(normalizeExtension('')).toBeNull();
    expect(normalizeExtension(null)).toBeNull();
  });

  test('extrae la extensión del nombre', () => {
    expect(extensionFromName('foto.JPEG')).toBe('jpeg');
    expect(extensionFromName('archive.tar.gz')).toBe('gz');
    expect(extensionFromName('C:\\fotos\\foto.PNG')).toBe('png');
    expect(extensionFromName('.gitignore')).toBeNull();
    expect(extensionFromName('sin-extension')).toBeNull();
    expect(extensionFromName('bad.verylongextension')).toBeNull();
  });

  test('normalizeMime limpia parámetros y rechaza valores inválidos', () => {
    expect(normalizeMime(' Image/JPEG ; charset=utf-8')).toBe('image/jpeg');
    expect(normalizeMime('application/vnd.margen.sketch+json')).toBe('application/vnd.margen.sketch+json');
    expect(normalizeMime('text/plain')).toBe('text/plain');
    expect(normalizeMime('no-es-mime')).toBe('application/octet-stream');
    expect(normalizeMime('image/*')).toBe('application/octet-stream');
    expect(normalizeMime('image/png\r\nX: y')).toBe('application/octet-stream');
    expect(normalizeMime(null)).toBe('application/octet-stream');
  });

  test('extensionForMime usa mapa conocido, subtipo simple o bin', () => {
    expect(extensionForMime('image/jpeg')).toBe('jpg');
    expect(extensionForMime('IMAGE/PNG')).toBe('png');
    expect(extensionForMime('application/pdf')).toBe('pdf');
    expect(extensionForMime('text/markdown')).toBe('md');
    expect(extensionForMime('image/svg+xml')).toBe('svg');
    expect(extensionForMime('image/avif')).toBe('avif');
    expect(extensionForMime('image/flac')).toBe('flac');
    expect(extensionForMime('application/octet-stream')).toBe('bin');
    expect(extensionForMime('application/vnd.margen.sketch+json')).toBe('bin');
    expect(extensionForMime('')).toBe('bin');
    expect(extensionForMime('basura')).toBe('bin');
  });

  test('mimeForExtension hace el mapeo inverso con fallback', () => {
    expect(mimeForExtension('jpg')).toBe('image/jpeg');
    expect(mimeForExtension('JPEG')).toBe('image/jpeg');
    expect(mimeForExtension('foto.png')).toBe('image/png');
    expect(mimeForExtension('.pdf')).toBe('application/pdf');
    expect(mimeForExtension('docx')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(mimeForExtension('mp4')).toBe('video/mp4');
    expect(mimeForExtension('bin')).toBe('application/octet-stream');
    expect(mimeForExtension('desconocido')).toBe('application/octet-stream');
    expect(mimeForExtension('')).toBe('application/octet-stream');
    expect(mimeForExtension(null)).toBe('application/octet-stream');
  });

  test('safeAttachmentExtension prioriza nombre y cae al MIME', () => {
    expect(safeAttachmentExtension('foto.HEIC', 'image/jpeg')).toBe('heic');
    expect(safeAttachmentExtension('archivo', 'image/png')).toBe('png');
    expect(safeAttachmentExtension('archivo', 'application/x-unknown')).toBe('bin');
    expect(safeAttachmentExtension('notas.txt', 'application/pdf')).toBe('txt');
    expect(safeAttachmentExtension('../..', 'IMAGE/JPEG')).toBe('jpg');
  });
});

describe('tamaños y espacio', () => {
  test('constantes de límite y margen', () => {
    expect(MAX_ATTACHMENT_BYTES).toBe(25 * 1024 * 1024);
    expect(SPACE_MARGIN_BYTES).toBe(4 * 1024 * 1024);
    expect(attachmentLimitMessage()).toContain('25 MB');
  });

  test('attachmentSizeError solo rechaza tamaños conocidos mayores al límite', () => {
    expect(attachmentSizeError(MAX_ATTACHMENT_BYTES)).toBeNull();
    expect(attachmentSizeError(0)).toBeNull();
    expect(attachmentSizeError(-1)).toBeNull();
    expect(attachmentSizeError(undefined)).toBeNull();
    expect(attachmentSizeError(null)).toBeNull();
    expect(attachmentSizeError(Number.NaN)).toBeNull();
    expect(attachmentSizeError(MAX_ATTACHMENT_BYTES + 1)).toContain('25 MB');
    expect(attachmentSizeError(2048, 1024)).toContain('MB');
  });

  test('isAttachmentSizeAllowed refleja el límite', () => {
    expect(isAttachmentSizeAllowed(MAX_ATTACHMENT_BYTES)).toBe(true);
    expect(isAttachmentSizeAllowed(MAX_ATTACHMENT_BYTES + 1)).toBe(false);
    expect(isAttachmentSizeAllowed(undefined)).toBe(true);
  });

  test('hasEnoughDiskSpace respeta el margen de seguridad', () => {
    const mb = 1024 * 1024;
    expect(hasEnoughDiskSpace(100 * mb, 25 * mb)).toBe(true);
    expect(hasEnoughDiskSpace(29 * mb, 25 * mb)).toBe(true); // 25 <= 29 - 4
    expect(hasEnoughDiskSpace(28 * mb, 25 * mb)).toBe(false); // 25 > 28 - 4
    expect(hasEnoughDiskSpace(0, 1)).toBe(false);
    expect(hasEnoughDiskSpace(10, 10, 0)).toBe(true);
    expect(hasEnoughDiskSpace(9, 10, 0)).toBe(false);
    expect(hasEnoughDiskSpace(Number.MAX_SAFE_INTEGER, 25 * mb)).toBe(true);
    expect(hasEnoughDiskSpace(Number.NaN, 25 * mb)).toBe(true);
    expect(hasEnoughDiskSpace(100, 0)).toBe(true);
    expect(hasEnoughDiskSpace(100, undefined)).toBe(true);
    expect(hasEnoughDiskSpace(100, Number.NaN)).toBe(true);
  });

  test('formatBytes formatea bytes, KB y MB', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10240)).toBe('10 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatBytes(-1)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });
});

describe('uniqueFileName', () => {
  test('devuelve el nombre saneado cuando no hay colisión', () => {
    expect(uniqueFileName('../foto.png', () => false)).toBe('foto.png');
    expect(uniqueFileName('notas.pdf', (candidate) => candidate === 'otro.pdf')).toBe('notas.pdf');
  });

  test('añade sufijos incrementales antes de la extensión', () => {
    const existing = new Set(['foto.png', 'foto (2).png']);
    expect(uniqueFileName('foto.png', (candidate) => existing.has(candidate))).toBe('foto (3).png');
    const noExt = new Set(['nota']);
    expect(uniqueFileName('nota', (candidate) => noExt.has(candidate))).toBe('nota (2)');
  });

  test('tras agotar intentos añade entropía sin perder la extensión', () => {
    const candidate = uniqueFileName('doc.txt', () => true, 3);
    expect(candidate).not.toBe('doc.txt');
    expect(candidate.startsWith('doc-')).toBe(true);
    expect(candidate.endsWith('.txt')).toBe(true);
  });
});

describe('cancelación', () => {
  test('throwIfAborted respeta la señal', () => {
    expect(() => throwIfAborted(undefined)).not.toThrow();
    expect(() => throwIfAborted({ aborted: false } as AbortSignal)).not.toThrow();
    expect(() => throwIfAborted({ aborted: true } as AbortSignal)).toThrow('Operación cancelada.');
    try {
      throwIfAborted({ aborted: true } as AbortSignal);
    } catch (error) {
      expect((error as Error).name).toBe('AbortError');
    }
  });

  test('createAbortError produce un error con nombre AbortError', () => {
    const error = createAbortError();
    expect(error.name).toBe('AbortError');
    expect(error.message).toBe('Operación cancelada.');
  });
});
