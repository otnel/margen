import { describe, expect, test } from 'bun:test';
import { composeNote } from '../../src/features/canvas/composition';
import {
  arrangeInGrid,
  gridColumnsForViewport,
  type ArrangeGridOptions,
} from '../../src/features/canvas/arrange';
import {
  runCommand,
  summarize,
  writingChoices,
  writingTrigger,
  type Command,
} from '../../src/features/editor/commands';
import {
  formatSpanishDate,
  formatStatCount,
  templateIcon,
} from '../../src/features/editor/screen/noteTools';
import { isEdgeType } from '../../src/domain/graph';
import { NOTE_TEMPLATES, insertTemplate, templateBody } from '../../src/domain/templates';
import { gridLines } from '../../src/features/sketch/sketchTools';
import {
  buildToolsTags,
  formatReadingTime,
  formatSimilarityPercent,
  pluralize,
} from '../../src/features/tools/toolsPresentation';
import {
  MAX_PATH_DEPTH,
  MAX_RELATIVE_PATH_LENGTH,
  createAbortError,
  extensionFromName,
  isResolvedInsideRoot,
  normalizeExtension,
  relativePathIsSafe,
  safeRelativePathSegments,
  sanitizeFileName,
} from '../../src/infrastructure/files/filePolicy';
import type { NoteWithPlacement } from '../../src/domain/types';

function makeNote(
  id: string,
  x: number,
  y: number,
  width = 300,
  height = 120,
  body = 'Nota de prueba',
): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    placement: { noteId: id, workspaceId: 'w', x, y, width, height },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
  };
}

describe('noteTools: catálogo de iconos, fecha y estadísticas', () => {
  test('templateIcon acepta los iconos del catálogo y usa template para el resto', () => {
    const catalog = ['sparkle', 'list', 'clock', 'check-square', 'bookmark', 'compass', 'folder', 'swap'];
    for (const icon of catalog) expect(templateIcon(icon)).toBe(icon as ReturnType<typeof templateIcon>);
    for (const template of NOTE_TEMPLATES) expect(templateIcon(template.icon)).toBe(template.icon as ReturnType<typeof templateIcon>);
    for (const icon of ['tag', 'template', 'edit', 'toString', 'constructor', '', '  ', null, undefined]) {
      expect(templateIcon(icon as string | undefined)).toBe('template');
    }
  });

  test('formatSpanishDate formatea fechas locales en español y tolera valores inválidos', () => {
    expect(formatSpanishDate(new Date(2026, 11, 16))).toBe('16 de diciembre de 2026');
    expect(formatSpanishDate(new Date(2024, 1, 29))).toBe('29 de febrero de 2024');
    expect(formatSpanishDate(new Date(2026, 0, 1))).toBe('1 de enero de 2026');
    expect(formatSpanishDate(new Date(Number.NaN))).toBe('');
    expect(formatSpanishDate(new Date('esto no es una fecha'))).toBe('');
    expect(formatSpanishDate({} as Date)).toBe('');
    expect(formatSpanishDate(null as unknown as Date)).toBe('');
  });

  test('formatStatCount agrupa miles en español y sanea valores no finitos', () => {
    expect(formatStatCount(0)).toBe('0');
    expect(formatStatCount(999)).toBe('999');
    expect(formatStatCount(10000)).toBe('10.000');
    expect(formatStatCount(1_234_567)).toBe('1.234.567');
    expect(formatStatCount(-42)).toBe('-42');
    expect(formatStatCount(Number.NaN)).toBe('0');
    expect(formatStatCount(Number.POSITIVE_INFINITY)).toBe('0');
    expect(formatStatCount(Number.NEGATIVE_INFINITY)).toBe('0');
  });
});

describe('templates: límites de selección no cubiertos', () => {
  test('insertTemplate redondea selecciones fraccionarias hacia abajo', () => {
    const idea = templateBody('idea')!;
    const result = insertTemplate('abcdef', { start: 1.9, end: 4.9 }, 'idea')!;
    expect(result.text).toBe('a\n\n' + idea + '\n\nef');
    expect(result.text.slice(result.selection.start, result.selection.end)).toBe('[Título de la idea]');
    expect(result.selection.start).toBe(5);
    expect(result.selection.end).toBe(5 + '[Título de la idea]'.length);
  });

  test('insertTemplate acepta selecciones infinitas como documento completo', () => {
    const idea = templateBody('idea')!;
    const result = insertTemplate(
      'abc',
      { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY },
      'idea',
    )!;
    expect(result.text).toBe(idea);
    expect(result.selection).toEqual({ start: 2, end: 2 + '[Título de la idea]'.length });
  });
});

describe('filePolicy: fronteras exactas de rutas, extensiones y nombres', () => {
  test('safeRelativePathSegments acepta el máximo de profundidad y longitud y rechaza uno más', () => {
    const atDepth = Array.from({ length: MAX_PATH_DEPTH }, () => 'a').join('/');
    const overDepth = [...Array.from({ length: MAX_PATH_DEPTH }, () => 'a'), 'b'].join('/');
    expect(safeRelativePathSegments(atDepth)).toHaveLength(MAX_PATH_DEPTH);
    expect(safeRelativePathSegments(overDepth)).toBeNull();

    const atLength = `${'a'.repeat(128)}/${'b'.repeat(128)}/${'c'.repeat(MAX_RELATIVE_PATH_LENGTH - 128 * 2 - 2)}`;
    expect(atLength).toHaveLength(MAX_RELATIVE_PATH_LENGTH);
    expect(relativePathIsSafe(atLength)).toBe(true);
    expect(relativePathIsSafe(`${atLength}x`)).toBe(false);
  });

  test('normalizeExtension y extensionFromName respetan el límite de 10 caracteres y los puntos', () => {
    expect(normalizeExtension('abcdefghij')).toBe('abcdefghij');
    expect(normalizeExtension('abcdefghijk')).toBeNull();
    expect(normalizeExtension('..PNG')).toBe('png');
    expect(extensionFromName('a.' + 'b'.repeat(10))).toBe('b'.repeat(10));
    expect(extensionFromName('a.' + 'b'.repeat(11))).toBeNull();
    expect(extensionFromName('archive.')).toBeNull();
    expect(extensionFromName('.hidden.txt')).toBe('txt');
  });

  test('isResolvedInsideRoot normaliza barras finales múltiples y rechaza la raíz sola', () => {
    expect(isResolvedInsideRoot('file:///r///', 'file:///r/a/')).toBe(true);
    expect(isResolvedInsideRoot('file:///r/', 'file:///r/')).toBe(false);
    expect(isResolvedInsideRoot('file:///r', 'file:///r/a//b')).toBe(false);
    expect(isResolvedInsideRoot('file:///r', 'file:///r/a/%2E%2E/b')).toBe(false);
  });

  test('sanitizeFileName conserva el límite exacto y usa el respaldo con invisibles', () => {
    expect(sanitizeFileName('a'.repeat(40), 'archivo', 40)).toBe('a'.repeat(40));
    expect(sanitizeFileName('a'.repeat(41), 'archivo', 40)).toBe('a'.repeat(40));
    expect(sanitizeFileName('​⁦', 'Respaldo')).toBe('Respaldo');
    expect(sanitizeFileName('CON .txt')).toBe('_CON .txt');
  });

  test('createAbortError acepta un mensaje personalizado', () => {
    const error = createAbortError('Cancelado por el usuario.');
    expect(error.name).toBe('AbortError');
    expect(error.message).toBe('Cancelado por el usuario.');
  });
});

describe('graph: claves heredadas de Object.prototype', () => {
  test('isEdgeType rechaza claves que no son tipos de conexión reales', () => {
    for (const value of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf', 'prototype']) {
      expect(isEdgeType(value)).toBe(false);
    }
  });
});

describe('sketchTools: límite de líneas en ambas direcciones', () => {
  test('gridLines aplica maxLines de forma independiente al eje vertical y horizontal', () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 200 };
    expect(gridLines(bounds, 50, 3)).toEqual({ vertical: [0, 50, 100], horizontal: [] });
    expect(gridLines(bounds, 50, 5)).toEqual({
      vertical: [0, 50, 100],
      horizontal: [0, 50, 100, 150, 200],
    });
  });
});

describe('commands: resumen, comandos desconocidos y disparadores límite', () => {
  test('runCommand Resumen inserta una cita y conserva CRLF y selección final', () => {
    const body = 'Viaje. Viaje.\r\n/res';
    const trigger = writingTrigger(body, { start: body.length, end: body.length })!;
    expect(trigger).toEqual({ start: 15, end: 19, kind: '/', query: 'res' });
    const result = runCommand(body, trigger, 'Resumen')!;
    expect(result).toEqual({
      text: 'Viaje. Viaje.\r\n> Viaje.\r\n',
      selection: { start: 25, end: 25 },
    });
    expect(result.selection.start).toBe(result.text.length);
  });

  test('runCommand devuelve null para un comando desconocido sin tocar el texto', () => {
    const body = 'hola /x';
    const trigger = writingTrigger(body, { start: body.length, end: body.length })!;
    expect(runCommand(body, trigger, 'Desconocido' as Command)).toBeNull();
  });

  test('writingTrigger funciona al inicio del documento y rechaza marcas combinantes contiguas', () => {
    expect(writingTrigger('/x', { start: 2, end: 2 })).toEqual({ start: 0, end: 2, kind: '/', query: 'x' });
    expect(writingTrigger('hola /́', { start: 6, end: 6 })).toBeNull();
  });

  test('summarize devuelve cadena vacía con texto solo de espacios', () => {
    expect(summarize('  \r\n\t ')).toBe('');
    expect(summarize('')).toBe('');
  });

  test('writingChoices ordena etiquetas por frecuencia entre notas y excluye referencias ya enlazadas', async () => {
    const candidates = [
      { id: 'n1', body: '# A\n#viaje #idea' },
      { id: 'n2', body: '# B\n#idea #viaje #otra' },
    ];
    const tags = await writingChoices('#', '', candidates);
    expect(tags.map((choice) => choice.label)).toEqual(['#viaje', '#idea', '#otra']);

    const suggestions = await writingChoices('/', 'Plan de viaje [A](nota://n1)', [
      { id: 'n1', body: '# A\nviaje' },
      { id: 'n2', body: '# B\nviaje' },
    ]);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      label: 'B',
      value: '[B](nota://n2)',
      hint: 'viaje',
    });
  });
});

describe('toolsPresentation: límites fraccionarios y valores no finitos', () => {
  test('formatReadingTime redondea fracciones positivas y agrupa miles', () => {
    expect(formatReadingTime(0.1)).toBe('1 min');
    expect(formatReadingTime(1.0001)).toBe('2 min');
    expect(formatReadingTime(12000)).toBe('12.000 min');
    expect(formatReadingTime(Number.POSITIVE_INFINITY)).toBe('0 min');
  });

  test('pluralize y formatSimilarityPercent sanean valores no finitos', () => {
    expect(pluralize(Number.POSITIVE_INFINITY, 'nota', 'notas')).toBe('0 notas');
    expect(pluralize(Number.NEGATIVE_INFINITY, 'nota', 'notas')).toBe('0 notas');
    expect(formatSimilarityPercent(Number.POSITIVE_INFINITY)).toBe('0 %');
    expect(formatSimilarityPercent(Number.NEGATIVE_INFINITY)).toBe('0 %');
  });

  test('buildToolsTags trunca límites fraccionarios', () => {
    const notes = [
      makeNote('a', 0, 0, 208, 104, '#uno #dos'),
      makeNote('b', 0, 0, 208, 104, '#uno #dos'),
      makeNote('c', 0, 0, 208, 104, '#uno #tres'),
    ];
    expect(buildToolsTags(notes, 1.9).map((entry) => entry.key)).toEqual(['#uno']);
    expect(buildToolsTags(notes, 2.9).map((entry) => entry.key)).toEqual(['#uno', '#dos']);
  });
});

describe('arrange: dimensiones compuestas, opciones saneadas e identidad', () => {
  test('usa las dimensiones compuestas cuando placement no tiene tamaño', () => {
    const a = makeNote('a', 10, 20, 0, 0, 'Nota corta');
    const b = makeNote('b', 30, 40, 0, 0, 'Otra nota');
    const c = makeNote('c', 50, 60, 0, 0, '');
    const compose = (body: string) =>
      composeNote({ body, attachmentCount: 0, imageUri: null, hasSketch: false, sketchAttachmentId: null });
    const first = compose('Nota corta');
    const second = compose('Otra nota');
    const third = compose('');
    const col0 = Math.max(first.width, third.width);
    const row0 = Math.max(first.estimatedHeight, second.estimatedHeight);

    const result = arrangeInGrid([a, b, c], { columns: 2 });
    expect(result.map((note) => [note.id, note.placement.x, note.placement.y])).toEqual([
      ['a', 10, 20],
      ['b', 10 + col0 + 24, 20],
      ['c', 10, 20 + row0 + 24],
    ]);
  });

  test('sanea separación negativa o no finita, columnas no finitas y origen parcial', () => {
    const a = makeNote('a', 10, 20, 300, 120);
    const b = makeNote('b', 30, 40, 300, 120);
    const positions = (options: ArrangeGridOptions) =>
      arrangeInGrid([a, b], options).map((note) => [note.placement.x, note.placement.y]);

    expect(positions({ columns: 2, gap: -5 })).toEqual([[10, 20], [310, 20]]);
    expect(positions({ columns: 2, gap: Number.NaN })).toEqual([[10, 20], [334, 20]]);
    expect(positions({ columns: Number.NaN })).toEqual([[10, 20], [334, 20]]);
    expect(positions({ columns: 2, origin: { x: 7, y: Number.NaN } })).toEqual([[7, 20], [331, 20]]);
  });

  test('devuelve la misma nota cuando ya está colocada y sanea dimensiones inválidas del viewport', () => {
    const single = makeNote('s', 140, 90, 300, 120);
    expect(arrangeInGrid([single])[0]).toBe(single);

    expect(gridColumnsForViewport({ width: Number.NaN, height: -10 }, 4)).toBe(2);
    expect(gridColumnsForViewport({ width: Number.POSITIVE_INFINITY, height: 0 }, 9)).toBe(3);
    expect(gridColumnsForViewport({ width: 600, height: 600 }, -5)).toBe(1);
  });
});
