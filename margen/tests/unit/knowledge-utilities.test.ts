import { describe, expect, test } from 'bun:test';
import {
  buildTagIndex,
  extractBacklinks,
  findDuplicates,
  noteStats,
  outlineFromBody,
} from '../../src/domain/knowledge';
import type { Note } from '../../src/domain/types';

const note = (id: string, body: string, workspaceId = 'w'): Note => ({
  id,
  workspaceId,
  body,
  bodyFormat: 'markdown',
  preview: '',
  createdAt: '',
  updatedAt: '',
  revision: 1,
});

describe('noteStats', () => {
  test('cuerpo vacío, solo espacios o sin texto visible devuelve ceros', () => {
    const zeros = { characters: 0, words: 0, readingMinutes: 0, tokens: 0 };
    expect(noteStats('')).toEqual(zeros);
    expect(noteStats(' \t\n\r\n ')).toEqual(zeros);
    expect(noteStats('![margen](adjunto://att_1?w=0.5)')).toEqual(zeros);
    expect(noteStats('---')).toEqual(zeros);
    expect(noteStats('```\n```')).toEqual(zeros);
    expect(noteStats('~~~\n   \n~~~')).toEqual(zeros);
  });

  test('cuenta palabras Unicode y no inventa palabras con emojis', () => {
    expect(noteStats('Hola 👋🏽 mundo 🌎 世界')).toEqual({
      characters: 18,
      words: 3,
      readingMinutes: 1,
      tokens: 5,
    });
    expect(noteStats('Memoría ÁRBOL')).toEqual({
      characters: 15,
      words: 2,
      readingMinutes: 1,
      tokens: 4,
    });
    expect(noteStats('niño cooperación 日本語 123')).toMatchObject({ words: 4 });
    expect(noteStats('👩🏽‍🚀')).toEqual({
      characters: 4,
      words: 0,
      readingMinutes: 0,
      tokens: 1,
    });
  });

  test('ignora medios, URLs y marcadores de bloque pero conserva el texto visible', () => {
    expect(noteStats('![margen](adjunto://att_1?w=0.5)\n\n---\n\nHola')).toEqual({
      characters: 4,
      words: 1,
      readingMinutes: 1,
      tokens: 1,
    });
    expect(noteStats('[etiqueta](https://ejemplo.com/muy-largo)')).toEqual({
      characters: 8,
      words: 1,
      readingMinutes: 1,
      tokens: 2,
    });
    expect(noteStats('# Título\n! Aviso\n? Duda\n> Cita\n- [x] Tarea')).toEqual({
      characters: 28,
      words: 5,
      readingMinutes: 1,
      tokens: 7,
    });
    expect(noteStats('**hola** *mundo* `código` [enlace](https://x.test)')).toEqual({
      characters: 24,
      words: 4,
      readingMinutes: 1,
      tokens: 6,
    });
  });

  test('las vallas no cuentan, pero el contenido de código sí, incluso sin cerrar', () => {
    expect(noteStats('```ts\nconst x = 1;\n```')).toEqual({
      characters: 12,
      words: 3,
      readingMinutes: 1,
      tokens: 3,
    });
    expect(noteStats('~~~py\nprint(1)\n~~~\n\nTexto')).toEqual({
      characters: 14,
      words: 3,
      readingMinutes: 1,
      tokens: 4,
    });
    expect(noteStats('```\nconst x = 1;')).toEqual({
      characters: 12,
      words: 3,
      readingMinutes: 1,
      tokens: 3,
    });
    expect(noteStats('Usa `npm run test` ahora')).toEqual({
      characters: 22,
      words: 5,
      readingMinutes: 1,
      tokens: 6,
    });
  });

  test('redondea minutos hacia arriba a 200 palabras y estima tokens cada 4 caracteres', () => {
    const words = (count: number) => Array.from({ length: count }, () => 'palabra').join(' ');
    expect(noteStats(words(1)).readingMinutes).toBe(1);
    expect(noteStats(words(200)).readingMinutes).toBe(1);
    expect(noteStats(words(201)).readingMinutes).toBe(2);
    expect(noteStats(words(400)).readingMinutes).toBe(2);
    expect(noteStats(words(401)).readingMinutes).toBe(3);
    expect(noteStats('hola')).toEqual({ characters: 4, words: 1, readingMinutes: 1, tokens: 1 });
    expect(noteStats('holas')).toEqual({ characters: 5, words: 1, readingMinutes: 1, tokens: 2 });
    expect(noteStats('palabra '.repeat(201).trim()).readingMinutes).toBe(2);
  });
});

describe('buildTagIndex', () => {
  test('distingue etiquetas de encabezados, código, enlaces, URLs y escapes', () => {
    const body = [
      '# Encabezado',
      '## Subtítulo #real',
      '#viaje #Viaje **#Diseño-2**',
      '`#prueba` [enlace #oculta](https://x.test/#frag) \\#escapada',
      '~~~',
      '#ignora',
      '~~~',
    ].join('\n');
    const index = buildTagIndex([note('a', body)]);
    expect(index.map((entry) => entry.key).sort()).toEqual(['#diseno-2', '#real', '#viaje']);
    expect(index.find((entry) => entry.key === '#viaje')).toEqual({
      key: '#viaje',
      label: '#Viaje',
      count: 1,
      noteIds: ['a'],
    });
    expect(index.find((entry) => entry.key === '#diseno-2')?.label).toBe('#Diseño-2');
  });

  test('notas sin etiquetas o con # solo en enlaces no producen entradas', () => {
    expect(buildTagIndex([])).toEqual([]);
    expect(buildTagIndex([note('a', '# Título\n## Subtítulo\nhttps://x.test/#frag')])).toEqual([]);
  });

  test('reconoce etiquetas en listas, avisos, citas y junto a puntuación', () => {
    const body = '- #lista\n! Aviso #callout\n? Duda #pregunta\n> #cita\nHola (#uno), #dos; ¿#tres? #cuatro: abc#cinco';
    const keys = buildTagIndex([note('a', body)]).map((entry) => entry.key).sort();
    expect(keys).toEqual(['#callout', '#cita', '#cuatro', '#dos', '#lista', '#pregunta', '#tres', '#uno']);
    expect(keys).not.toContain('#cinco');
  });

  test('agrupa por clave normalizada, cuenta una vez por nota y conserva la primera etiqueta', () => {
    const notes = [
      note('a', '#diseño #Zeta'),
      note('b', '#DISENO #zeta #zeta'),
      note('c', '#Diseño #ZETA'),
    ];
    expect(buildTagIndex(notes)).toEqual([
      { key: '#diseno', label: '#diseño', count: 3, noteIds: ['a', 'b', 'c'] },
      { key: '#zeta', label: '#Zeta', count: 3, noteIds: ['a', 'b', 'c'] },
    ]);
  });

  test('ordena por frecuencia descendente y luego por etiqueta', () => {
    const notes = [
      note('n1', '#Gamma #Alfa'),
      note('n2', '#Alfa #Beta #Gamma'),
      note('n3', '#Beta #Gamma #Delta'),
    ];
    const index = buildTagIndex(notes);
    expect(index.map(({ key, count }) => [key, count])).toEqual([
      ['#gamma', 3],
      ['#alfa', 2],
      ['#beta', 2],
      ['#delta', 1],
    ]);
    expect(index[0].noteIds).toEqual(['n1', 'n2', 'n3']);
  });
});

describe('extractBacklinks', () => {
  test('un enlace es unidireccional y deriva el título de la fuente', () => {
    const backlinks = extractBacklinks([
      note('a', '# Nota A\n[b](nota://b)'),
      note('b', 'Nota B'),
    ]);
    expect(backlinks.get('b')).toEqual([{ noteId: 'a', title: 'Nota A' }]);
    expect(backlinks.has('a')).toBe(false);
    expect(backlinks.size).toBe(1);
  });

  test('enlaces mutuos producen entradas en ambos sentidos', () => {
    const backlinks = extractBacklinks([
      note('a', '# A\n[B](nota://b)'),
      note('b', '# B\n[A](nota://a)'),
    ]);
    expect(backlinks.get('a')).toEqual([{ noteId: 'b', title: 'B' }]);
    expect(backlinks.get('b')).toEqual([{ noteId: 'a', title: 'A' }]);
  });

  test('excluye autoenlaces, destinos ausentes y notas de otros espacios', () => {
    const backlinks = extractBacklinks([
      note('a', '# A\n[yo](nota://a) [falta](nota://missing) [otro](nota://x)'),
      note('x', '# X', 'w2'),
      note('b', '# B\n[A](nota://a)', 'w2'),
    ]);
    expect(backlinks.size).toBe(0);
  });

  test('ignora enlaces literales en código y deduplica referencias repetidas', () => {
    const backlinks = extractBacklinks([
      note('a', '# Fuente\n[B](nota://b) y [B de nuevo](nota://b)'),
      note('b', '# Destino'),
      note('c', '`[B](nota://b)` y\n```\n[B](nota://b)\n```'),
    ]);
    expect(backlinks.get('b')).toEqual([{ noteId: 'a', title: 'Fuente' }]);
    expect(backlinks.has('c')).toBe(false);
    expect([...backlinks.keys()]).toEqual(['b']);
  });

  test('agrupa varias fuentes en orden de entrada y limpia el título', () => {
    const backlinks = extractBacklinks([
      note('t', '# Destino'),
      note('c', '# Fuente C\n[t](nota://t)'),
      note('a', '![margen](adjunto://att_1)\n# **Fuente** A\n[t](nota://t)'),
      note('b', '# Fuente B\n- [t](nota://t)'),
    ]);
    expect(backlinks.get('t')).toEqual([
      { noteId: 'c', title: 'Fuente C' },
      { noteId: 'a', title: 'Fuente A' },
      { noteId: 'b', title: 'Fuente B' },
    ]);
  });
});

describe('findDuplicates', () => {
  test('no devuelve falsos positivos para notas vacías o sin texto', () => {
    expect(findDuplicates([
      note('a', ''),
      note('b', '   \n\t '),
      note('c', ''),
      note('d', 'texto único para comparar'),
    ])).toEqual([]);
    expect(findDuplicates([note('a', 'misma nota'), note('a', 'misma nota')])).toEqual([]);
  });

  test('detecta duplicados exactos normalizando formato, mayúsculas y espacios', () => {
    const duplicates = findDuplicates([
      note('b', 'hola   mundo'),
      note('a', '**Hola** mundo'),
    ]);
    expect(duplicates).toEqual([{ aId: 'a', bId: 'b', score: 1 }]);
  });

  test('no marca como duplicadas notas con solo medios, reglas o texto vacío', () => {
    expect(findDuplicates([
      note('a', '![margen](adjunto://att_1)'),
      note('b', '![margen](adjunto://att_2)'),
    ])).toEqual([]);
    expect(findDuplicates([
      note('a', '---'),
      note('b', '---'),
    ])).toEqual([]);
    expect(findDuplicates([
      note('a', '![margen](adjunto://att_1)'),
      note('b', '---'),
      note('c', '***'),
      note('d', ''),
    ], 0)).toEqual([]);
    expect(findDuplicates([
      note('a', '---\n![margen](adjunto://att_1)\n'),
      note('b', '![margen](adjunto://att_2)\n---'),
    ], 0)).toEqual([]);
    expect(findDuplicates([
      note('a', '![margen](adjunto://att_1)\nHola mundo'),
      note('b', 'Hola mundo'),
    ])).toEqual([{ aId: 'a', bId: 'b', score: 1 }]);
  });

  test('rechaza umbrales fuera de rango y usa el valor por defecto solo con NaN', () => {
    const exact = [note('a', 'mismo texto'), note('b', 'mismo texto')];
    expect(findDuplicates(exact, Infinity)).toEqual([]);
    expect(findDuplicates(exact, -Infinity)).toEqual([]);
    expect(findDuplicates(exact, -0.5)).toEqual([]);
    expect(findDuplicates(exact, 1.0001)).toEqual([]);
    expect(findDuplicates(exact, Number.NaN)).toEqual([{ aId: 'a', bId: 'b', score: 1 }]);
    expect(findDuplicates(exact, 0)).toEqual([{ aId: 'a', bId: 'b', score: 1 }]);
  });

  test('calcula similitud por coseno de términos y respeta el umbral', () => {
    const notes = [note('a', 'alfa beta gamma delta'), note('b', 'alfa dos tres')];
    const score = 1 / Math.sqrt(12);
    expect(findDuplicates(notes, score)).toEqual([{ aId: 'a', bId: 'b', score }]);
    expect(findDuplicates(notes, score + 1e-6)).toEqual([]);
    expect(findDuplicates(notes, 1)).toEqual([]);
    expect(findDuplicates(notes, 2)).toEqual([]);

    expect(findDuplicates([
      note('a', 'viaje hotel oaxaca'),
      note('b', 'viaje hotel oaxaca playa'),
    ])).toEqual([{ aId: 'a', bId: 'b', score: 3 / Math.sqrt(12) }]);

    const exact = [note('a', 'mismo texto'), note('b', 'mismo texto')];
    expect(findDuplicates(exact, 1)).toEqual([{ aId: 'a', bId: 'b', score: 1 }]);
    expect(findDuplicates(exact, 1.01)).toEqual([]);
  });

  test('umbral 0 sigue exigiendo al menos un término compartido', () => {
    expect(findDuplicates([note('a', 'alfa beta'), note('b', 'gamma delta')], 0)).toEqual([]);
    expect(findDuplicates([note('a', 'alfa beta gamma delta'), note('b', 'alfa dos tres')], 0)).toHaveLength(1);
  });

  test('nunca compara notas de espacios distintos', () => {
    const notes = [
      note('a', 'mismo texto único', 'w1'),
      note('b', 'mismo texto único', 'w2'),
      note('c', 'alfa beta gamma delta', 'w1'),
      note('d', 'alfa dos tres', 'w2'),
    ];
    expect(findDuplicates(notes, 0)).toEqual([]);
  });

  test('ordena por similitud descendente y luego por IDs, sin depender del orden de entrada', () => {
    const notes = [
      note('p2', 'alfa dos tres'),
      note('x2', 'mismo texto prueba'),
      note('p1', 'alfa beta gamma delta'),
      note('x1', 'mismo texto prueba'),
    ];
    const expected = [
      { aId: 'x1', bId: 'x2', score: 1 },
      { aId: 'p1', bId: 'p2', score: 1 / Math.sqrt(12) },
    ];
    expect(findDuplicates(notes, 0.25)).toEqual(expected);
    expect(findDuplicates([...notes].reverse(), 0.25)).toEqual(expected);

    const tied = findDuplicates([
      note('z', 'tres texto igual'),
      note('m', 'tres texto igual'),
      note('a', 'tres texto igual'),
    ], 1);
    expect(tied).toEqual([
      { aId: 'a', bId: 'm', score: 1 },
      { aId: 'a', bId: 'z', score: 1 },
      { aId: 'm', bId: 'z', score: 1 },
    ]);
  });

  test('limita a 20 pares incluso cuando un grupo de 7 notas produce 21', () => {
    const notes = Array.from({ length: 7 }, (_, index) => note(`n${index}`, 'nota repetida idéntica'));
    expect(findDuplicates(notes)).toHaveLength(20);
  });
});

describe('outlineFromBody', () => {
  test('extrae los seis niveles y descarta niveles inválidos o con sangría de cuatro espacios', () => {
    const body = [
      '# Nivel 1',
      '## Nivel 2',
      '### Nivel 3',
      '#### Nivel 4',
      '##### Nivel 5',
      '###### Nivel 6',
      '####### Nivel 7',
      '    # Cuatro espacios',
      '#sin-espacio',
      '#',
    ].join('\n');
    const outline = outlineFromBody(body);
    expect(outline.map((heading) => heading.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(outline.map((heading) => heading.text)).toEqual([
      'Nivel 1', 'Nivel 2', 'Nivel 3', 'Nivel 4', 'Nivel 5', 'Nivel 6',
    ]);
    for (const heading of outline) {
      expect(body.slice(heading.offset, heading.offset + heading.level + 1)).toBe('#'.repeat(heading.level) + ' ');
    }
  });

  test('limpia formato inline, enlaces, escapes y hashes finales con espacio', () => {
    const bs = String.fromCharCode(92);
    const body = [
      '  ## Título **fuerte** *cursiva* `código` [enlace](https://x.test)',
      `# Título ${bs}*literal${bs}* ##`,
      '### Título ###',
      '## Nota #real',
    ].join('\n');
    expect(outlineFromBody(body).map((heading) => heading.text)).toEqual([
      'Título fuerte cursiva código enlace',
      'Título *literal*',
      'Título',
      'Nota #real',
    ]);
  });

  test('conserva hashes finales sin espacio previo como en C# o Título#', () => {
    const body = [
      '## C#',
      '#### Título#',
      '### Título ###',
      '### C# ###',
      '## Nota #real',
    ].join('\n');
    expect(outlineFromBody(body).map((heading) => heading.text)).toEqual([
      'C#',
      'Título#',
      'Título',
      'C#',
      'Nota #real',
    ]);
  });

  test('ignora encabezados dentro de vallas de código, abiertas o sin cerrar', () => {
    const body = [
      '# Antes',
      '```md',
      '# dentro de comillas',
      '```',
      '~~~',
      '# dentro de tildes',
      '~~~',
      '## Después',
      '```',
      '# cola dentro de valla sin cerrar',
    ].join('\n');
    const outline = outlineFromBody(body);
    expect(outline.map((heading) => [heading.level, heading.text])).toEqual([
      [1, 'Antes'],
      [2, 'Después'],
    ]);
    expect(outline[1].offset).toBe(body.indexOf('## Después'));
  });

  test('no confunde citas, listas, hashes sueltos ni etiquetas con encabezados', () => {
    const body = [
      '- # en lista',
      '> # en cita',
      '#',
      '##',
      '#viaje',
      '##  Dos espacios  ',
    ].join('\n');
    expect(outlineFromBody(body)).toEqual([
      { level: 2, text: 'Dos espacios', offset: body.indexOf('##  Dos espacios') },
    ]);
  });

  test('cuerpo vacío devuelve lista vacía y los offsets respetan CRLF', () => {
    expect(outlineFromBody('')).toEqual([]);
    expect(outlineFromBody('sin encabezados')).toEqual([]);
    const body = 'texto\r\n~~~\r\n# no\r\n~~~\r\n## Sí **fuerte**\r\n';
    expect(outlineFromBody(body)).toEqual([
      { level: 2, text: 'Sí fuerte', offset: body.indexOf('## Sí') },
    ]);
  });
});
