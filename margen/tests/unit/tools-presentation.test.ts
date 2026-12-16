import { describe, expect, test } from 'bun:test';
import { NOTE_TEMPLATES } from '../../src/domain/templates';
import type { Edge, NoteWithPlacement } from '../../src/domain/types';
import {
  buildToolsDuplicates,
  buildToolsHub,
  buildToolsStats,
  buildToolsTags,
  buildToolsTemplates,
  buildWorkspaceToolsSummary,
  formatConnectionCount,
  formatMediaNoteCount,
  formatNoteCount,
  formatReadingTime,
  formatSimilarityPercent,
  formatTagCount,
  formatToolsNumber,
  formatWordCount,
  pluralize,
  templateIconName,
  TOOLS_TOP_NOTES,
  TOOLS_TOP_TAGS,
  TOOLS_TEMPLATE_ICON_FALLBACK,
  TOOLS_VISIBLE_DUPLICATES,
} from '../../src/features/tools/toolsPresentation';

function note(id: string, body: string, extra: Partial<NoteWithPlacement> = {}): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    attachmentCount: 0,
    placement: { noteId: id, workspaceId: 'w', x: 0, y: 0, width: 208, height: 104 },
    ...extra,
  };
}

function edge(id: string, sourceId: string, targetId: string): Edge {
  return {
    id,
    workspaceId: 'w',
    sourceId,
    targetId,
    type: 'relacionada',
    directed: false,
    provenance: 'manual',
    createdAt: '',
  };
}

function repeated(word: string, count: number): string {
  return Array.from({ length: count }, () => word).join(' ');
}

describe('resumen del espacio', () => {
  test('un espacio vacío produce ceros y listas vacías', () => {
    expect(buildWorkspaceToolsSummary([], [])).toEqual({
      noteCount: 0,
      edgeCount: 0,
      wordCount: 0,
      characterCount: 0,
      readingMinutes: 0,
      tagCount: 0,
      notesWithMedia: 0,
      largestNotes: [],
      mostConnectedNotes: [],
    });
    expect(buildToolsTags([])).toEqual([]);
    expect(buildToolsDuplicates([])).toEqual([]);
    expect(buildToolsTemplates().map((entry) => entry.id)).toEqual(NOTE_TEMPLATES.map((template) => template.id));
  });

  test('suma palabras, caracteres, etiquetas, medios y conexiones incidentes', () => {
    const notes = [
      note('a', 'Memoria y aprendizaje #viaje', { attachmentCount: 1 }),
      note('b', 'Aprendizaje y memoria', { imageUri: 'file://memoria.png' }),
      note('c', 'Receta de cocina', { hasSketch: true }),
      note('d', 'Otra nota', { sketchAttachmentId: 'sk_1' }),
      note('e', 'Sin medios', { imageUri: null, hasSketch: false }),
    ];
    const edges = [
      edge('e1', 'a', 'b'),
      edge('e2', 'a', 'c'),
      edge('e3', 'b', 'c'),
      edge('e4', 'c', 'missing'),
    ];
    const summary = buildWorkspaceToolsSummary(notes, edges);

    expect(summary.noteCount).toBe(5);
    expect(summary.edgeCount).toBe(4);
    expect(summary.wordCount).toBe(14);
    expect(summary.characterCount).toBe(84);
    expect(summary.readingMinutes).toBe(1);
    expect(summary.tagCount).toBe(1);
    expect(summary.notesWithMedia).toBe(4);

    expect(summary.largestNotes.map((entry) => [entry.noteId, entry.words])).toEqual([
      ['a', 4],
      ['b', 3],
      ['c', 3],
    ]);
    expect(summary.mostConnectedNotes.map((entry) => [entry.noteId, entry.connectionCount])).toEqual([
      ['c', 3],
      ['b', 2],
      ['a', 2],
    ]);
    expect(summary.mostConnectedNotes[0].title).toBe('Receta de cocina');
    expect(summary.mostConnectedNotes[2].title).toBe('Memoria y aprendizaje #viaje');
  });

  test('el tiempo de lectura se calcula sobre el total y redondea hacia arriba', () => {
    expect(buildWorkspaceToolsSummary([note('a', repeated('palabra', 200))], []).readingMinutes).toBe(1);
    expect(buildWorkspaceToolsSummary([note('a', repeated('palabra', 201))], []).readingMinutes).toBe(2);
    // 240 palabras en tres notas: 2 min sobre el total, no la suma de redondeos por nota (3).
    const split = [
      note('a', repeated('palabra', 80)),
      note('b', repeated('palabra', 80)),
      note('c', repeated('palabra', 80)),
    ];
    expect(buildWorkspaceToolsSummary(split, []).readingMinutes).toBe(2);
    expect(buildWorkspaceToolsSummary([note('vacia', '   ')], []).readingMinutes).toBe(0);
  });

  test('largestNotes ordena por palabras, excluye notas sin texto y limita a tres', () => {
    const notes = [
      note('a', 'uno dos'),
      note('b', 'uno dos tres cuatro'),
      note('c', 'alfa beta gamma delta epsilon'),
      note('d', 'uno dos tres'),
      note('e', '   '),
      note('f', 'otra cosa'),
    ];
    const summary = buildWorkspaceToolsSummary(notes, []);
    expect(TOOLS_TOP_NOTES).toBe(3);
    expect(summary.largestNotes.map((entry) => [entry.noteId, entry.words])).toEqual([
      ['c', 5],
      ['b', 4],
      ['d', 3],
    ]);
    expect(summary.largestNotes).toHaveLength(TOOLS_TOP_NOTES);
    expect(summary.largestNotes.some((entry) => entry.noteId === 'e')).toBe(false);
  });

  test('desempata largestNotes por título normalizado y luego por id sin mutar la entrada', () => {
    const notes = [
      note('z', 'Zeta uno'),
      note('b', 'árbol dos'),
      note('a', 'Abeja tres'),
      note('c', 'Abeja tres'),
    ];
    const before = notes.map((item) => item.id);
    const summary = buildWorkspaceToolsSummary(notes, []);
    expect(summary.largestNotes.map((entry) => [entry.noteId, entry.words])).toEqual([
      ['a', 2],
      ['c', 2],
      ['b', 2],
    ]);
    expect(notes.map((item) => item.id)).toEqual(before);
  });

  test('mostConnectedNotes ordena por conexiones incidentes y desempata por título', () => {
    const notes = [
      note('a', 'Alfa'),
      note('b', 'Beta'),
      note('c', 'Zeta'),
      note('d', 'árbol'),
      note('e', 'Abeja'),
    ];
    const edges = [
      edge('e1', 'a', 'b'),
      edge('e2', 'a', 'c'),
      edge('e3', 'a', 'd'),
      edge('e4', 'b', 'e'),
      edge('e5', 'b', 'a'),
    ];
    const summary = buildWorkspaceToolsSummary(notes, edges);
    expect(summary.mostConnectedNotes.map((entry) => [entry.noteId, entry.connectionCount])).toEqual([
      ['a', 4],
      ['b', 3],
      ['e', 1],
    ]);
    // Las notas sin conexiones quedan fuera de la lista.
    const partial = buildWorkspaceToolsSummary(notes, [edge('e1', 'a', 'b')]);
    expect(partial.mostConnectedNotes.map((entry) => entry.noteId)).toEqual(['a', 'b']);
  });

  test('una auto-conexión cuenta una sola vez y las conexiones a notas ausentes no inventan filas', () => {
    const selfLoop = buildWorkspaceToolsSummary([note('x', 'Sola')], [edge('s', 'x', 'x')]);
    expect(selfLoop.mostConnectedNotes).toEqual([
      { noteId: 'x', title: 'Sola', words: 1, connectionCount: 1 },
    ]);
    const dangling = buildWorkspaceToolsSummary([note('a', 'Alfa')], [edge('e', 'a', 'missing')]);
    expect(dangling.mostConnectedNotes.map((entry) => entry.noteId)).toEqual(['a']);
    expect(dangling.edgeCount).toBe(1);
  });
});

describe('etiquetas', () => {
  test('buildToolsTags respeta el orden del índice, conserva # y aplica el límite', () => {
    const notes = [
      note('a', 'Hola #beta y #alfa'),
      note('b', 'Otra #alfa #gama'),
      note('c', 'Tercera #alfa #gama'),
    ];
    expect(buildToolsTags(notes)).toEqual([
      { key: '#alfa', label: '#alfa', count: 3 },
      { key: '#gama', label: '#gama', count: 2 },
      { key: '#beta', label: '#beta', count: 1 },
    ]);
    expect(buildToolsTags(notes, 2)).toEqual([
      { key: '#alfa', label: '#alfa', count: 3 },
      { key: '#gama', label: '#gama', count: 2 },
    ]);
    expect(buildToolsTags(notes, 0)).toEqual([]);
    expect(buildToolsTags(notes, -4)).toEqual([]);
    expect(buildToolsTags(notes, Number.NEGATIVE_INFINITY)).toEqual([]);
    expect(buildToolsTags(notes, Number.POSITIVE_INFINITY)).toHaveLength(3);
    expect(buildToolsTags(notes, Number.NaN)).toHaveLength(3);
  });

  test('limita por defecto a las primeras N etiquetas', () => {
    expect(TOOLS_TOP_TAGS).toBe(12);
    const notes = Array.from({ length: TOOLS_TOP_TAGS + 4 }, (_, index) =>
      note(`n${index}`, `Texto #comun #etiqueta${index}`),
    );
    const tags = buildToolsTags(notes);
    expect(tags).toHaveLength(TOOLS_TOP_TAGS);
    expect(tags[0]).toEqual({ key: '#comun', label: '#comun', count: TOOLS_TOP_TAGS + 4 });
    expect(buildToolsTags(notes, 100)).toHaveLength(TOOLS_TOP_TAGS + 5);
  });
});

describe('duplicados', () => {
  test('formatea los pares con títulos derivados y porcentaje de similitud', () => {
    const notes = [
      note('a', '# Memoria\n\nIdeas sobre memoria y aprendizaje'),
      note('b', '# Memoria\n\nIdeas sobre memoria y aprendizaje'),
      note('c', 'Receta de cocina con tomate'),
      note('d', '# Memoria\n\nIdeas sobre memoria y aprendizaje', { workspaceId: 'otro' }),
    ];
    const duplicates = buildToolsDuplicates(notes);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({
      key: 'a:b',
      aId: 'a',
      bId: 'b',
      aTitle: 'Memoria',
      bTitle: 'Memoria',
      score: 1,
      similarityPercent: 100,
    });
    expect(duplicates.some((entry) => entry.aId === 'd' || entry.bId === 'd')).toBe(false);
  });

  test('propaga el umbral y redondea la similitud de cada par', () => {
    const notes = [
      note('a', 'Ideas sobre memoria y aprendizaje'),
      note('b', 'Memoria y aprendizaje en el aula'),
      note('c', 'Ideas sobre memoria y aprendizaje'),
    ];
    const strict = buildToolsDuplicates(notes, 0.99);
    expect(strict.map((entry) => entry.key)).toEqual(['a:c']);
    const loose = buildToolsDuplicates(notes, 0.2);
    expect(loose.length).toBeGreaterThan(1);
    for (const entry of loose) {
      expect(entry.similarityPercent).toBe(Math.round(entry.score * 100));
      expect(entry.similarityPercent).toBeGreaterThanOrEqual(0);
      expect(entry.similarityPercent).toBeLessThanOrEqual(100);
      expect(entry.aTitle.length).toBeGreaterThan(0);
      expect(entry.bTitle.length).toBeGreaterThan(0);
    }
    expect(buildToolsDuplicates(notes, 2)).toEqual([]);
    expect(buildToolsDuplicates(notes, -0.1)).toEqual([]);
  });

  test('conserva todos los pares candidatos y el pliegue visual empieza en cinco', () => {
    expect(TOOLS_VISIBLE_DUPLICATES).toBe(5);
    const notes = ['a', 'b', 'c', 'd'].map((id) => note(id, '# Repetida\n\nMisma nota repetida'));
    const duplicates = buildToolsDuplicates(notes);
    expect(duplicates).toHaveLength(6);
    expect(duplicates.map((entry) => entry.key)).toEqual([
      'a:b', 'a:c', 'a:d', 'b:c', 'b:d', 'c:d',
    ]);
  });

  test('formatSimilarityPercent usa porcentaje entero con espacio antes del signo', () => {
    expect(formatSimilarityPercent(0.876)).toBe('88 %');
    expect(formatSimilarityPercent(1)).toBe('100 %');
    expect(formatSimilarityPercent(0)).toBe('0 %');
    expect(formatSimilarityPercent(0.5)).toBe('50 %');
    expect(formatSimilarityPercent(1.7)).toBe('100 %');
    expect(formatSimilarityPercent(-1)).toBe('0 %');
    expect(formatSimilarityPercent(Number.NaN)).toBe('0 %');
  });
});

describe('plantillas', () => {
  test('mapea NOTE_TEMPLATES con etiquetas, descripciones e iconos válidos', () => {
    const entries = buildToolsTemplates();
    expect(entries.map((entry) => entry.id)).toEqual(NOTE_TEMPLATES.map((template) => template.id));
    expect(entries.map((entry) => entry.label)).toEqual(NOTE_TEMPLATES.map((template) => template.label));
    expect(entries.map((entry) => entry.description)).toEqual(NOTE_TEMPLATES.map((template) => template.description));
    expect(entries.map((entry) => entry.icon)).toEqual(NOTE_TEMPLATES.map((template) => templateIconName(template.icon)));
    for (const entry of entries) {
      expect(entry.icon.trim().length).toBeGreaterThan(0);
    }
  });

  test('templateIconName usa el respaldo con iconos ausentes o desconocidos', () => {
    expect(templateIconName('tag')).toBe('tag');
    expect(templateIconName('sparkle')).toBe('sparkle');
    expect(templateIconName('icono-inventado')).toBe(TOOLS_TEMPLATE_ICON_FALLBACK);
    expect(templateIconName('toString')).toBe(TOOLS_TEMPLATE_ICON_FALLBACK);
    expect(templateIconName(undefined)).toBe('template');
    expect(templateIconName('')).toBe('template');
  });
});

describe('formato de números y texto', () => {
  test('formatToolsNumber agrupa miles con punto al estilo español', () => {
    expect(formatToolsNumber(0)).toBe('0');
    expect(formatToolsNumber(999)).toBe('999');
    expect(formatToolsNumber(1000)).toBe('1.000');
    expect(formatToolsNumber(1234)).toBe('1.234');
    expect(formatToolsNumber(9999)).toBe('9.999');
    expect(formatToolsNumber(10000)).toBe('10.000');
    expect(formatToolsNumber(1234567)).toBe('1.234.567');
    expect(formatToolsNumber(1234567890123)).toBe('1.234.567.890.123');
    expect(formatToolsNumber(12.9)).toBe('12');
    expect(formatToolsNumber(-5)).toBe('0');
    expect(formatToolsNumber(Number.NaN)).toBe('0');
    expect(formatToolsNumber(Number.POSITIVE_INFINITY)).toBe('0');
    expect(formatToolsNumber(Number.NEGATIVE_INFINITY)).toBe('0');
  });

  test('formatToolsNumber evita notación científica en números grandes', () => {
    expect(formatToolsNumber(1e21)).toBe('1.000.000.000.000.000.000.000');
    expect(formatToolsNumber(1e22)).toBe('10.000.000.000.000.000.000.000');
    expect(formatToolsNumber(1e30)).toBe('1.000.000.000.000.000.000.000.000.000.000');
    const max = formatToolsNumber(Number.MAX_VALUE);
    expect(max).not.toMatch(/[eE+]/);
    expect(max).toMatch(/^\d{1,3}(?:\.\d{3})+$/);
  });

  test('pluralize y helpers usan singular, plural y conteos formateados', () => {
    expect(pluralize(0, 'nota', 'notas')).toBe('0 notas');
    expect(pluralize(1, 'nota', 'notas')).toBe('1 nota');
    expect(pluralize(2, 'nota', 'notas')).toBe('2 notas');
    expect(pluralize(1200, 'palabra', 'palabras')).toBe('1.200 palabras');
    expect(pluralize(Number.NaN, 'nota', 'notas')).toBe('0 notas');
    expect(pluralize(-3, 'nota', 'notas')).toBe('0 notas');
    expect(pluralize(1.9, 'nota', 'notas')).toBe('1 nota');

    expect(formatNoteCount(1)).toBe('1 nota');
    expect(formatNoteCount(3)).toBe('3 notas');
    expect(formatWordCount(201)).toBe('201 palabras');
    expect(formatWordCount(1000)).toBe('1.000 palabras');
    expect(formatConnectionCount(0)).toBe('0 conexiones');
    expect(formatConnectionCount(1)).toBe('1 conexión');
    expect(formatConnectionCount(2)).toBe('2 conexiones');
    expect(formatTagCount(1)).toBe('1 etiqueta');
    expect(formatTagCount(15)).toBe('15 etiquetas');
    expect(formatMediaNoteCount(1)).toBe('1 nota con medios');
    expect(formatMediaNoteCount(2)).toBe('2 notas con medios');
  });

  test('formatReadingTime redondea hacia arriba y formatea minutos', () => {
    expect(formatReadingTime(0)).toBe('0 min');
    expect(formatReadingTime(1)).toBe('1 min');
    expect(formatReadingTime(2)).toBe('2 min');
    expect(formatReadingTime(1200)).toBe('1.200 min');
    expect(formatReadingTime(1.2)).toBe('2 min');
    expect(formatReadingTime(Number.NaN)).toBe('0 min');
    expect(formatReadingTime(-2)).toBe('0 min');
  });
});

describe('buildToolsStats', () => {
  test('devuelve los cuatro tiles en orden con los conteos formateados', () => {
    const summary = buildWorkspaceToolsSummary(
      [
        note('a', 'Memoria y aprendizaje #viaje', { attachmentCount: 1 }),
        note('b', 'Aprendizaje y memoria'),
      ],
      [edge('e1', 'a', 'b')],
    );
    expect(buildToolsStats(summary)).toEqual([
      { key: 'notes', label: 'Notas', value: '2' },
      { key: 'edges', label: 'Conexiones', value: '1' },
      { key: 'words', label: 'Palabras', value: '7' },
      { key: 'tags', label: 'Etiquetas', value: '1' },
    ]);
  });

  test('un resumen vacío produce ceros y los miles usan punto', () => {
    expect(buildToolsStats(buildWorkspaceToolsSummary([], []))).toEqual([
      { key: 'notes', label: 'Notas', value: '0' },
      { key: 'edges', label: 'Conexiones', value: '0' },
      { key: 'words', label: 'Palabras', value: '0' },
      { key: 'tags', label: 'Etiquetas', value: '0' },
    ]);
    const big = buildWorkspaceToolsSummary([note('a', repeated('palabra', 1200))], []);
    expect(buildToolsStats(big).find((stat) => stat.key === 'words')?.value).toBe('1.200');
  });
});

describe('buildToolsHub', () => {
  test('reúne resumen, etiquetas, duplicados y plantillas igual que los constructores individuales', () => {
    const notes = [
      note('a', '# Viaje\n\nPlaya con sol #viaje #idea'),
      note('b', '# Viaje\n\nPlaya con sol #viaje #idea'),
      note('c', 'Nota distinta #viaje'),
    ];
    const edges = [edge('e1', 'a', 'b'), edge('e2', 'b', 'c')];
    const hub = buildToolsHub(notes, edges);
    expect(hub.summary).toEqual(buildWorkspaceToolsSummary(notes, edges));
    expect(hub.tags).toEqual(buildToolsTags(notes));
    expect(hub.duplicates).toEqual(buildToolsDuplicates(notes));
    expect(hub.templates).toEqual(buildToolsTemplates());
    expect(hub.duplicates).toHaveLength(1);
    expect(hub.tags[0]).toEqual({ key: '#viaje', label: '#viaje', count: 3 });

    const limited = buildToolsHub(notes, edges, { tagLimit: 1, duplicateThreshold: 0.99 });
    expect(limited.tags).toEqual(buildToolsTags(notes, 1));
    expect(limited.duplicates).toEqual(buildToolsDuplicates(notes, 0.99));
    expect(limited.summary).toEqual(hub.summary);

    expect(buildToolsHub(notes, edges, { tagLimit: Number.NEGATIVE_INFINITY }).tags).toEqual([]);
  });

  test('un espacio vacío devuelve un modelo vacío con plantillas disponibles', () => {
    const hub = buildToolsHub([], []);
    expect(hub.summary.noteCount).toBe(0);
    expect(hub.summary.largestNotes).toEqual([]);
    expect(hub.summary.mostConnectedNotes).toEqual([]);
    expect(hub.tags).toEqual([]);
    expect(hub.duplicates).toEqual([]);
    expect(hub.templates).toHaveLength(NOTE_TEMPLATES.length);
  });
});
