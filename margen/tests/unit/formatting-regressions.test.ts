import { describe, expect, test } from 'bun:test';
import { applyMarkdownFormat, parseMarkdown, type MarkdownFormatAction } from '../../src/domain/markdown';
import { deriveSummary, truncate } from '../../src/domain/text';
import { summarize } from '../../src/features/editor/commands';
import { generateSuggestions } from '../../src/domain/suggestions';
import type { Edge, Suggestion } from '../../src/domain/types';

const formatted = (action: MarkdownFormatAction, text: string, start: number, end: number) =>
  applyMarkdownFormat(action, text, start, end);
const bs = String.fromCharCode(92);

describe('encabezados', () => {
  test('cada nivel h1..h6 alterna con h2 y conserva el cursor tras el prefijo', () => {
    for (let level = 1; level <= 6; level++) {
      const prefix = '#'.repeat(level) + ' ';
      const source = prefix + 'Título';
      const first = formatted('heading', source, prefix.length, prefix.length);
      if (level === 2) {
        expect(first.text).toBe('Título');
        expect(first.selection).toEqual({ start: 0, end: 0 });
        const again = formatted('heading', first.text, 0, 0);
        expect(again.text).toBe('## Título');
        expect(again.selection).toEqual({ start: 3, end: 3 });
      } else {
        expect(first.text).toBe('## Título');
        expect(first.selection).toEqual({ start: 3, end: 3 });
        const again = formatted('heading', first.text, 3, 3);
        expect(again.text).toBe('Título');
        expect(again.selection).toEqual({ start: 0, end: 0 });
      }
    }
  });

  test('transforma cada línea de una selección mixta y conserva el contenido seleccionado', () => {
    const source = '### A\n\n###### B\n## C';
    const full = formatted('heading', source, 0, source.length);
    expect(full.text).toBe('## A\n\n## B\nC');
    expect(full.selection).toEqual({ start: 0, end: full.text.length });
    expect(full.text.slice(full.selection.start, full.selection.end)).toBe(full.text);

    const range = formatted('heading', source, 6, source.length);
    expect(range.text).toBe('### A\n\n## B\nC');
    expect(range.selection).toEqual({ start: 6, end: 13 });
    expect(range.text.slice(range.selection.start, range.selection.end)).toBe('\n## B\nC');
  });

  test('respeta la sangría y las líneas vacías en selecciones parciales', () => {
    const source = '  # Uno\n- dos\n### tres';
    const mixed = formatted('heading', source, 0, source.length);
    expect(mixed.text).toBe('  ## Uno\n## - dos\n## tres');
    expect(mixed.selection).toEqual({ start: 0, end: mixed.text.length });

    const blank = formatted('heading', 'uno\n\ndos', 0, 9);
    expect(blank.text).toBe('## uno\n\n## dos');
    expect(blank.text.slice(blank.selection.start, blank.selection.end)).toBe('uno\n\n## dos');
  });

  test('solo quita hashes finales precedidos de espacio (CommonMark)', () => {
    const headingText = (line: string) => {
      const block = parseMarkdown(line)[0];
      return block.type === 'heading' ? block.spans.map((span) => span.text).join('') : null;
    };
    expect(headingText('## C#')).toBe('C#');
    expect(headingText('#### Título#')).toBe('Título#');
    expect(headingText('### Título ###')).toBe('Título');
    expect(headingText('## Nota #real')).toBe('Nota #real');
    expect(headingText('### C# ###')).toBe('C#');
  });
});

describe('énfasis en línea', () => {
  test('alterna negrita y cursiva sobre los componentes de ***bold italic***', () => {
    expect(formatted('bold', '***hola***', 3, 7)).toEqual({
      text: '*hola*',
      selection: { start: 1, end: 5 },
    });
    expect(formatted('italic', '***hola***', 3, 7)).toEqual({
      text: '**hola**',
      selection: { start: 2, end: 6 },
    });
    expect(formatted('bold', '*hola*', 1, 5)).toEqual({
      text: '***hola***',
      selection: { start: 3, end: 7 },
    });
    expect(formatted('italic', '**hola**', 2, 6)).toEqual({
      text: '***hola***',
      selection: { start: 3, end: 7 },
    });
    expect(formatted('bold', '***hola mundo***', 3, 13)).toEqual({
      text: '*hola mundo*',
      selection: { start: 1, end: 11 },
    });
    expect(formatted('italic', '***hola mundo***', 3, 13)).toEqual({
      text: '**hola mundo**',
      selection: { start: 2, end: 12 },
    });
  });

  test('tachado y resaltado se anidan y se quitan sin tocar las marcas exteriores', () => {
    expect(formatted('strike', '***hola***', 3, 7)).toEqual({
      text: '***~~hola~~***',
      selection: { start: 5, end: 9 },
    });
    expect(formatted('highlight', '***hola***', 3, 7)).toEqual({
      text: '***==hola==***',
      selection: { start: 5, end: 9 },
    });
    expect(formatted('strike', '***~~hola~~***', 5, 9)).toEqual({
      text: '***hola***',
      selection: { start: 3, end: 7 },
    });
    expect(formatted('highlight', '~~hola~~', 2, 6)).toEqual({
      text: '~~==hola==~~',
      selection: { start: 4, end: 8 },
    });
    expect(formatted('strike', '==hola==', 2, 6)).toEqual({
      text: '==~~hola~~==',
      selection: { start: 4, end: 8 },
    });
  });

  test('tachado y resaltado desenvuelven toda la selección sin duplicar delimitadores', () => {
    expect(formatted('strike', '~~hola~~', 0, 8)).toEqual({
      text: 'hola',
      selection: { start: 0, end: 4 },
    });
    expect(formatted('highlight', '==hola==', 0, 8)).toEqual({
      text: 'hola',
      selection: { start: 0, end: 4 },
    });
    expect(formatted('strike', 'a ~~hola~~ b', 2, 10)).toEqual({
      text: 'a hola b',
      selection: { start: 2, end: 6 },
    });
    expect(formatted('highlight', 'x ==hola== y', 2, 10)).toEqual({
      text: 'x hola y',
      selection: { start: 2, end: 6 },
    });
    expect(formatted('strike', '~~==hola==~~', 0, 12)).toEqual({
      text: '==hola==',
      selection: { start: 0, end: 8 },
    });
    expect(formatted('strike', '==hola==', 0, 8)).toEqual({
      text: '~~==hola==~~',
      selection: { start: 2, end: 10 },
    });
    expect(formatted('highlight', '~~hola~~', 0, 8)).toEqual({
      text: '==~~hola~~==',
      selection: { start: 2, end: 10 },
    });
  });

  test('selecciones parciales dentro de marcas existentes no desenvuelven el exterior', () => {
    expect(formatted('bold', '*hola mundo*', 6, 11)).toEqual({
      text: '*hola **mundo***',
      selection: { start: 8, end: 13 },
    });
    expect(formatted('italic', '**hola mundo**', 7, 12)).toEqual({
      text: '**hola *mundo***',
      selection: { start: 8, end: 13 },
    });
    expect(formatted('strike', '***hola mundo***', 8, 13)).toEqual({
      text: '***hola ~~mundo~~***',
      selection: { start: 10, end: 15 },
    });
    expect(formatted('bold', 'hola mundo', 0, 4)).toEqual({
      text: '**hola** mundo',
      selection: { start: 2, end: 6 },
    });
  });

  test('los delimitadores escapados se conservan literales y el doble escape no oculta el énfasis', () => {
    expect(formatted('italic', `${bs}*hola${bs}*`, 2, 6)).toEqual({
      text: `${bs}**hola*${bs}*`,
      selection: { start: 3, end: 7 },
    });
    expect(formatted('bold', `${bs}*hola${bs}*`, 2, 6)).toEqual({
      text: `${bs}***hola**${bs}*`,
      selection: { start: 4, end: 8 },
    });
    expect(formatted('bold', `${bs}*hola${bs}*`, 0, 8)).toEqual({
      text: `**${bs}*hola${bs}***`,
      selection: { start: 2, end: 10 },
    });
    expect(formatted('bold', `a ${bs}*b${bs}* c`, 2, 7)).toEqual({
      text: `a **${bs}*b${bs}*** c`,
      selection: { start: 4, end: 9 },
    });
    expect(formatted('italic', `${bs}${bs}*hola*`, 3, 7)).toEqual({
      text: `${bs}${bs}hola`,
      selection: { start: 2, end: 6 },
    });
  });
});

describe('código con vallas múltiples', () => {
  test('envuelve con más comillas que la tirada interior y desenvuelve la valla exacta', () => {
    expect(formatted('code', 'hola', 0, 4)).toEqual({
      text: '`hola`',
      selection: { start: 1, end: 5 },
    });
    expect(formatted('code', '`hola`', 1, 5)).toEqual({
      text: 'hola',
      selection: { start: 0, end: 4 },
    });
    expect(formatted('code', 'a `` b', 0, 6)).toEqual({
      text: '```a `` b```',
      selection: { start: 3, end: 9 },
    });
    expect(formatted('code', '``a ` b``', 2, 7)).toEqual({
      text: 'a ` b',
      selection: { start: 0, end: 5 },
    });

    const wrapped = formatted('code', 'a ` b', 0, 5);
    expect(wrapped).toEqual({
      text: '``a ` b``',
      selection: { start: 2, end: 7 },
    });
    expect(formatted('code', wrapped.text, wrapped.selection.start, wrapped.selection.end)).toEqual({
      text: 'a ` b',
      selection: { start: 0, end: 5 },
    });
  });

  test('añade relleno cuando el contenido empieza o termina con comillas invertidas', () => {
    const padded = formatted('code', '`x', 0, 2);
    expect(padded).toEqual({
      text: '`` `x ``',
      selection: { start: 3, end: 5 },
    });
    expect(padded.text.slice(padded.selection.start, padded.selection.end)).toBe('`x');
  });

  test('una selección parcial dentro de código no inyecta ni quita énfasis', () => {
    expect(formatted('code', 'usa `cmd` aquí', 5, 7)).toEqual({
      text: 'usa `cmd` aquí',
      selection: { start: 5, end: 7 },
    });
    expect(formatted('bold', '`**no**`', 3, 5)).toEqual({
      text: '`**no**`',
      selection: { start: 3, end: 5 },
    });
  });
});

describe('deriveSummary', () => {
  test('no filtra marcas de aviso, pregunta, tarea, lista, cita ni regla', () => {
    const body = [
      '! **Importante** hoy',
      '? **Duda** pendiente',
      '- [x] Hecho',
      '- [ ] Pendiente',
      '- Viñeta',
      '1. Primero',
      '> Cita',
      '---',
      '![margen](adjunto://att_1)',
      '2. Final',
    ].join('\n');
    expect(deriveSummary(body)).toEqual({
      title: 'Importante hoy',
      excerpt: 'Duda pendiente Hecho Pendiente Viñeta Primero Cita Final',
    });
  });

  test('una nota solo de sintaxis queda sin título y sin extracto', () => {
    expect(deriveSummary('- [ ] \n---\n![margen](adjunto://att_1)')).toEqual({
      title: 'Sin título',
      excerpt: '',
    });
    expect(deriveSummary('[ ] Pendiente\n[x] Hecho')).toEqual({
      title: 'Pendiente',
      excerpt: 'Hecho',
    });
    expect(deriveSummary('![margen](adjunto://att_1)\n\n- [ ] Hecho real')).toEqual({
      title: 'Hecho real',
      excerpt: '',
    });
  });

  test('conserva la puntuación normal del texto y no confunde corchetes internos', () => {
    expect(deriveSummary('¡Hola! ¿Qué tal?')).toEqual({
      title: '¡Hola! ¿Qué tal?',
      excerpt: '',
    });
    expect(deriveSummary('Revisar [ ] tarea y - guion')).toEqual({
      title: 'Revisar [ ] tarea y - guion',
      excerpt: '',
    });
  });
});

describe('summarize', () => {
  test('conserva la puntuación original de las oraciones elegidas', () => {
    expect(summarize('¡Viaje largo! Otra cosa. Viaje.')).toBe('¡Viaje largo!');
    expect(summarize('¿De verdad?')).toBe('¿De verdad?');
    expect(summarize('Dijo: «Vamos ya!»')).toBe('Dijo: «Vamos ya!»');
    expect(summarize('El precio es 12.50 dólares.')).toBe('El precio es 12.50 dólares.');
    expect(summarize('Espera…')).toBe('Espera…');
    expect(summarize('¡Cuidado!')).toBe('¡Cuidado!');
  });

  test('omite bloques de código y medios aunque contengan puntuación o términos frecuentes', () => {
    expect(summarize('```ts\nconst viaje = "viaje viaje viaje.";\n```\nHola mundo.')).toBe('Hola mundo.');
    expect(summarize('~~~\nplan viaje viaje.\n~~~\nTexto real.')).toBe('Texto real.');
    expect(summarize('```\nSolo código con viaje.\n```')).toBe('');
    expect(summarize('![margen](adjunto://att_1)\n\n---\n\nHola mundo.')).toBe('Hola mundo.');
    expect(summarize('- Uno.\n- Dos.')).toBe('Dos.');
  });
});

describe('truncate', () => {
  test('respeta grafemas compuestos: ZWJ, tono de piel, banderas y keycaps', () => {
    expect(truncate('👩🏽‍🚀🚀🎉y', 2)).toBe('👩🏽‍🚀…');
    expect(truncate('👩🏽‍🚀🚀🎉y', 3)).toBe('👩🏽‍🚀🚀…');
    expect(truncate('👩🏽‍🚀🚀🎉y', 4)).toBe('👩🏽‍🚀🚀🎉y');
    expect(truncate('🇨🇷🇲🇽🇨🇷x', 2)).toBe('🇨🇷…');
    expect(truncate('🇨🇷🇲🇽🇨🇷x', 3)).toBe('🇨🇷🇲🇽…');
    expect(truncate('1️⃣2️⃣3️⃣x', 2)).toBe('1️⃣…');
    expect(truncate('1️⃣2️⃣3️⃣x', 3)).toBe('1️⃣2️⃣…');

    const accented = 'éáb́c';
    expect(truncate(accented, 2)).toBe('é…');
    expect(truncate(accented, 3)).toBe('éá…');
    expect(truncate('a👨‍👩‍👧‍👦b🇨🇷c', 4)).toBe('a👨‍👩‍👧‍👦b…');
  });

  test('nunca deja surrogados sueltos al cortar emojis o banderas', () => {
    for (const sample of ['👩🏽‍🚀🚀🎉y', '🇨🇷🇲🇽🇨🇷x', 'a👨‍👩‍👧‍👦b🇨🇷c', '1️⃣2️⃣3️⃣x']) {
      for (let max = 1; max <= 4; max++) {
        const out = truncate(sample, max);
        expect(out.length).toBeLessThanOrEqual(sample.length);
        expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(out)).toBe(false);
        expect(sample.startsWith(out.endsWith('…') ? out.slice(0, -1) : out)).toBe(true);
      }
    }
  });

  test('trunca por piso, recorta espacios antes del ellipsis y trata máximos no finitos', () => {
    expect(truncate('abcdef', 3.9)).toBe('ab…');
    expect(truncate('abcdef', Number.NaN)).toBe('');
    expect(truncate('abcdef', Infinity)).toBe('abcdef');
    expect(truncate('abcdef', -Infinity)).toBe('');
    expect(truncate('hola mundo', 6)).toBe('hola…');
    expect(truncate('hola mundo', 7)).toBe('hola m…');
  });
});

describe('sugerencias: dirección y clave canónica', () => {
  const noteIn = (id: string, body: string, revision = 1, workspaceId = 'w') => ({
    id,
    workspaceId,
    body,
    revision,
  });
  const edge = (sourceId: string, targetId: string, workspaceId = 'w'): Edge => ({
    id: 'e1',
    workspaceId,
    sourceId,
    targetId,
    type: 'relacionada',
    directed: false,
    provenance: 'manual',
    createdAt: '',
  });
  const suggestion = (overrides: Partial<Suggestion>): Suggestion => ({
    id: 'sug_1',
    workspaceId: 'w',
    sourceId: 'a',
    targetId: 'b',
    type: 'relacionada',
    directed: false,
    reason: '',
    engine: 'local-heuristica-v1',
    sourceRevision: 1,
    targetRevision: 1,
    status: 'pending',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  });

  test('un pendiente o rechazo vigente en dirección inversa bloquea el par', () => {
    const source = noteIn('a', 'memoria aprendizaje repaso', 1);
    const candidate = noteIn('b', 'memoria aprendizaje repaso', 2);
    const pendingReverse = suggestion({ sourceId: 'b', targetId: 'a', status: 'pending' });
    expect(generateSuggestions({
      source,
      candidates: [candidate],
      existingEdges: [],
      previousSuggestions: [pendingReverse],
    })).toEqual([]);

    const rejectedReverse = suggestion({
      sourceId: 'b',
      targetId: 'a',
      status: 'rejected',
      sourceRevision: 2,
      targetRevision: 1,
    });
    expect(generateSuggestions({
      source,
      candidates: [candidate],
      existingEdges: [],
      previousSuggestions: [rejectedReverse],
    })).toEqual([]);
    expect(generateSuggestions({
      source: noteIn('a', 'memoria aprendizaje repaso', 3),
      candidates: [candidate],
      existingEdges: [],
      previousSuggestions: [rejectedReverse],
    }).map((draft) => draft.targetId)).toEqual(['b']);
    expect(generateSuggestions({
      source,
      candidates: [noteIn('b', 'memoria aprendizaje repaso', 4)],
      existingEdges: [],
      previousSuggestions: [rejectedReverse],
    }).map((draft) => draft.targetId)).toEqual(['b']);

    const otherWorkspace = suggestion({ workspaceId: 'w2', sourceId: 'b', targetId: 'a' });
    expect(generateSuggestions({
      source,
      candidates: [candidate],
      existingEdges: [],
      previousSuggestions: [otherWorkspace],
    }).map((draft) => draft.targetId)).toEqual(['b']);
  });

  test('la clave canónica con longitud distingue pares que colisionarían al concatenar IDs', () => {
    const a = noteIn('a', 'alfa beta gamma');
    const bc = noteIn('bc', 'alfa beta gamma');
    const ab = noteIn('a:b', 'alfa beta gamma');
    const c = noteIn('c', 'alfa beta gamma');

    const otherPair = suggestion({ sourceId: 'a:b', targetId: 'c', status: 'pending' });
    expect(generateSuggestions({
      source: a,
      candidates: [bc],
      existingEdges: [],
      previousSuggestions: [otherPair],
    }).map((draft) => draft.targetId)).toEqual(['bc']);

    const otherPairReverse = suggestion({ sourceId: 'a', targetId: 'bc', status: 'pending' });
    expect(generateSuggestions({
      source: ab,
      candidates: [c],
      existingEdges: [],
      previousSuggestions: [otherPairReverse],
    }).map((draft) => draft.targetId)).toEqual(['c']);

    const samePairReverse = suggestion({ sourceId: 'bc', targetId: 'a', status: 'pending' });
    expect(generateSuggestions({
      source: a,
      candidates: [bc],
      existingEdges: [],
      previousSuggestions: [samePairReverse],
    })).toEqual([]);
  });

  test('mantiene origen y candidato, ordena por similitud y evalúa aristas sin dirección', () => {
    const source = noteIn('a', 'alfa beta gamma', 1);
    const candidates = [
      noteIn('d', 'alfa epsilon zeta', 4),
      noteIn('c', 'alfa beta delta', 3),
      noteIn('b', 'alfa beta gamma', 2),
      noteIn('b', 'alfa beta gamma', 2),
    ];
    const drafts = generateSuggestions({ source, candidates, existingEdges: [] });
    expect(drafts.map((draft) => draft.targetId)).toEqual(['b', 'c', 'd']);
    expect(drafts.every((draft) => draft.sourceId === 'a' && draft.workspaceId === 'w' && draft.directed === false)).toBe(true);
    expect(drafts.map((draft) => draft.score)).toEqual([1, 2 / 3, 1 / 3]);

    const reverse = generateSuggestions({
      source: noteIn('b', 'alfa beta gamma', 2),
      candidates: [source],
      existingEdges: [],
    });
    expect(reverse).toHaveLength(1);
    expect(reverse[0]).toMatchObject({ sourceId: 'b', targetId: 'a', score: 1 });

    expect(generateSuggestions({
      source,
      candidates: [noteIn('b', 'alfa beta gamma', 2)],
      existingEdges: [edge('b', 'a')],
    })).toEqual([]);
    expect(generateSuggestions({ source, candidates: [source], existingEdges: [] })).toEqual([]);
    expect(generateSuggestions({
      source,
      candidates: [noteIn('x', 'alfa beta gamma', 1, 'w2')],
      existingEdges: [],
    })).toEqual([]);
  });
});
