import { describe, expect, test } from 'bun:test';
import { canonicalEdgeEndpoints, createEdge, edgeDedupKey, isConnected, connectionCounts, describeEdge } from '../../src/domain/graph';
import { extractTerms, generateSuggestions, draftToSuggestion } from '../../src/domain/suggestions';
import {
  buildTagIndex,
  extractBacklinks,
  findDuplicates,
  noteStats,
  outlineFromBody,
} from '../../src/domain/knowledge';
import type { Edge, Note } from '../../src/domain/types';

describe('grafo', () => {
  test('simétricas ordenan extremos y dirigidas conservan dirección', () => {
    const sym = canonicalEdgeEndpoints('relacionada', 'b', 'a');
    expect(sym).toEqual({ sourceId: 'a', targetId: 'b', directed: false });
    const dir = canonicalEdgeEndpoints('dependencia', 'b', 'a');
    expect(dir).toEqual({ sourceId: 'b', targetId: 'a', directed: true });
    expect(edgeDedupKey('relacionada', 'a', 'b')).toBe(edgeDedupKey('relacionada', 'b', 'a'));
    expect(edgeDedupKey('dependencia', 'a', 'b')).not.toBe(edgeDedupKey('dependencia', 'b', 'a'));
  });
  test('rechaza auto-conexión y tipo desconocido', () => {
    expect(() => createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'a', type: 'relacionada' })).toThrow();
    expect(() => createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'inventada' as never })).toThrow();
  });
  test('rechaza tipos heredados de Object.prototype con el mensaje de tipo desconocido', () => {
    for (const type of ['toString', '__proto__', 'constructor', 'valueOf', 'hasOwnProperty']) {
      expect(() => canonicalEdgeEndpoints(type as never, 'a', 'b')).toThrow('Tipo de conexión desconocido.');
      expect(() => createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'b', type: type as never })).toThrow(
        'Tipo de conexión desconocido.',
      );
      expect(() => edgeDedupKey(type as never, 'a', 'b')).toThrow('Tipo de conexión desconocido.');
    }
  });
  test('connectionCounts cuenta una auto-conexión una sola vez', () => {
    const selfLoop: Edge = {
      id: 'self',
      workspaceId: 'w',
      sourceId: 'a',
      targetId: 'a',
      type: 'relacionada',
      directed: false,
      provenance: 'manual',
      createdAt: '',
    };
    expect(connectionCounts([selfLoop])).toEqual(new Map([['a', 1]]));
    const normal = createEdge({ id: 'e1', workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'pregunta' });
    expect(connectionCounts([normal, selfLoop])).toEqual(new Map([['a', 2], ['b', 1]]));
  });
  test('conteo y descripción', () => {
    const e1 = createEdge({ id: 'e1', workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'pregunta' });
    const e2 = createEdge({ id: 'e2', workspaceId: 'w', sourceId: 'c', targetId: 'a', type: 'complemento' });
    expect(isConnected([e1, e2], 'b', 'a')).toBe(true);
    expect(connectionCounts([e1, e2]).get('a')).toBe(2);
    const titles = new Map([['a', 'Nota A'], ['b', 'Nota B'], ['c', 'Nota C']]);
    expect(describeEdge(e1, titles)).toBe('De Nota A a Nota B (Pregunta)');
    expect(describeEdge(e2, titles)).toBe('Enlace mutuo: Nota A y Nota C (Complemento)');
  });
  test('describeEdge describe referencias con lenguaje natural', () => {
    const titles = new Map([['a', 'Hotel'], ['b', 'Ciudad']]);
    const base = createEdge({ id: 'e', workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'relacionada' });
    expect(describeEdge({ ...base, reference: 'mutual' }, titles)).toBe('Hotel y Ciudad se enlazan entre sí');
    expect(describeEdge({ ...base, reference: 'single', directed: true }, titles)).toBe('Hotel enlaza a Ciudad');
  });
});

describe('sugerencias locales', () => {
  const base = { workspaceId: 'w', revision: 1 };
  test('extrae términos sin palabras vacías ni acentos', () => {
    expect(extractTerms('Ideas sobre la MEMORIA y el aprendizaje')).toEqual(['aprendizaje', 'idear', 'memoria'].filter((t) => t !== 'idear'));
  });
  test('propone solo notas del mismo espacio, no conectadas y con coincidencia', () => {
    const source = { ...base, id: 'a', body: 'Ideas sobre memoria y aprendizaje' };
    const candidates = [
      { ...base, id: 'b', body: 'Aprendizaje y repaso espaciado' },
      { ...base, id: 'c', body: 'Receta de cocina con tomate' },
      { ...base, id: 'd', body: 'Memoria y aprendizaje en el aula', workspaceId: 'otro' },
    ];
    const drafts = generateSuggestions({ source, candidates, existingEdges: [] });
    expect(drafts.map((d) => d.targetId)).toEqual(['b']);
    expect(drafts[0].reason).toContain('aprendizaje');
    expect(drafts[0].engine).toBe('local-heuristica-v1');
    expect(drafts[0].directed).toBe(false);
  });
  test('excluye conexiones existentes, pendientes y rechazos vigentes', () => {
    const source = { ...base, id: 'a', body: 'memoria aprendizaje repaso' };
    const candidates = [
      { ...base, id: 'b', body: 'memoria aprendizaje' },
      { ...base, id: 'c', body: 'memoria aprendizaje repaso' },
      { ...base, id: 'd', body: 'memoria aprendizaje repaso' },
      { ...base, id: 'e', body: 'memoria aprendizaje repaso' },
    ];
    const edges = [createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'relacionada' })] as Edge[];
    const pending = draftToSuggestion(generateSuggestions({ source, candidates: [candidates[1]], existingEdges: [] })[0]);
    const rejected = { ...draftToSuggestion(generateSuggestions({ source, candidates: [candidates[2]], existingEdges: [] })[0]), status: 'rejected' as const };
    const drafts = generateSuggestions({ source, candidates, existingEdges: edges, previousSuggestions: [pending, rejected] });
    expect(drafts.map((d) => d.targetId)).toEqual(['e']);
    // Si la nota cambia de revisión, el rechazo deja de estar vigente.
    const changedSource = { ...source, revision: 2 };
    const drafts2 = generateSuggestions({ source: changedSource, candidates: [candidates[2], candidates[3]], existingEdges: [], previousSuggestions: [rejected] });
    expect(drafts2.map((d) => d.targetId)).toEqual(['d', 'e']);
  });
  test('limita a 5 propuestas', () => {
    const source = { ...base, id: 'a', body: 'memoria aprendizaje repaso constancia foco' };
    const candidates = Array.from({ length: 8 }, (_, i) => ({ ...base, id: 'n' + i, body: 'memoria aprendizaje repaso constancia foco ' + i }));
    expect(generateSuggestions({ source, candidates, existingEdges: [] }).length).toBe(5);
  });
  test('filtra previas por espacio y par canónico, con revisión direccional en rechazos', () => {
    const source = { ...base, id: 'a', body: 'memoria aprendizaje repaso' };
    const candidate = { ...base, id: 'b', body: 'memoria aprendizaje repaso' };
    const forward = draftToSuggestion(generateSuggestions({ source, candidates: [candidate], existingEdges: [] })[0]);
    const reverseDraft = generateSuggestions({
      source: { ...candidate, revision: 2 },
      candidates: [{ ...source, revision: 5 }],
      existingEdges: [],
    })[0];
    expect(reverseDraft.sourceId).toBe('b');
    const reversePending = { ...draftToSuggestion(reverseDraft), status: 'pending' as const };
    expect(
      generateSuggestions({ source, candidates: [candidate], existingEdges: [], previousSuggestions: [reversePending] }),
    ).toEqual([]);
    expect(
      generateSuggestions({
        source,
        candidates: [candidate],
        existingEdges: [],
        previousSuggestions: [{ ...reversePending, workspaceId: 'otro' }],
      }).map((d) => d.targetId),
    ).toEqual(['b']);

    const rejectedSame = { ...forward, status: 'rejected' as const };
    expect(
      generateSuggestions({ source, candidates: [candidate], existingEdges: [], previousSuggestions: [rejectedSame] }),
    ).toEqual([]);
    expect(
      generateSuggestions({
        source,
        candidates: [candidate],
        existingEdges: [],
        previousSuggestions: [{ ...rejectedSame, workspaceId: 'otro' }],
      }).map((d) => d.targetId),
    ).toEqual(['b']);

    const rejectedReverse = { ...draftToSuggestion(reverseDraft), status: 'rejected' as const };
    const sourceAt5 = { ...source, revision: 5 };
    const candidateAt2 = { ...candidate, revision: 2 };
    expect(
      generateSuggestions({
        source: sourceAt5,
        candidates: [candidateAt2],
        existingEdges: [],
        previousSuggestions: [rejectedReverse],
      }),
    ).toEqual([]);
    expect(
      generateSuggestions({
        source: { ...source, revision: 6 },
        candidates: [candidateAt2],
        existingEdges: [],
        previousSuggestions: [rejectedReverse],
      }).map((d) => d.targetId),
    ).toEqual(['b']);
    expect(
      generateSuggestions({
        source: sourceAt5,
        candidates: [{ ...candidate, revision: 3 }],
        existingEdges: [],
        previousSuggestions: [rejectedReverse],
      }).map((d) => d.targetId),
    ).toEqual(['b']);
  });
});

describe('conocimiento', () => {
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

  test('noteStats ignora medios y vallas, cuenta palabras Unicode y estima tokens', () => {
    const body = '# Hola mundo\n\nTexto de prueba.\n\n![margen](adjunto://att_1)\n\n```js\nconst x = 1;\n```';
    const stats = noteStats(body);
    const visible = 'Hola mundo\nTexto de prueba.\nconst x = 1;';
    expect(stats.characters).toBe(visible.length);
    expect(stats.words).toBe(8);
    expect(stats.readingMinutes).toBe(1);
    expect(stats.tokens).toBe(Math.ceil(visible.length / 4));
    expect(noteStats('![margen](adjunto://att_1)')).toEqual({
      characters: 0,
      words: 0,
      readingMinutes: 0,
      tokens: 0,
    });
    expect(noteStats('niño café 😀').words).toBe(2);
    expect(noteStats('palabra '.repeat(200).trim()).readingMinutes).toBe(1);
    expect(noteStats('palabra '.repeat(201).trim()).readingMinutes).toBe(2);
  });

  test('buildTagIndex agrupa por nota, ordena por frecuencia y etiqueta', () => {
    const notes = [
      note('a', '#Viaje #Arbol #Viaje'),
      note('b', '#viaje y #Zeta'),
      note('c', '#áRBOL'),
    ];
    expect(buildTagIndex(notes)).toEqual([
      { key: '#arbol', label: '#Arbol', count: 2, noteIds: ['a', 'c'] },
      { key: '#viaje', label: '#Viaje', count: 2, noteIds: ['a', 'b'] },
      { key: '#zeta', label: '#Zeta', count: 1, noteIds: ['b'] },
    ]);
    expect(buildTagIndex([])).toEqual([]);
  });

  test('extractBacklinks enlaza dentro del mismo espacio y excluye autoenlaces', () => {
    const notes = [
      note('a', 'Hola [B](nota://b)'),
      note('b', 'Ver [A](nota://a) y [A](nota://a) y [yo](nota://b) y [fuera](nota://x)'),
      note('x', 'Otro espacio', 'w2'),
      note('d', '[B](nota://b)', 'w2'),
    ];
    const backlinks = extractBacklinks(notes);
    expect(backlinks.get('a')).toEqual([{ noteId: 'b', title: 'Ver A y A y yo y fuera' }]);
    expect(backlinks.get('b')).toEqual([{ noteId: 'a', title: 'Hola B' }]);
    expect(backlinks.has('x')).toBe(false);
  });

  test('findDuplicates es determinista, acotado y filtra por espacio y umbral', () => {
    const notes = [
      note('a', 'Ideas sobre memoria y aprendizaje'),
      note('b', 'Memoria y aprendizaje en el aula'),
      note('c', 'Receta de cocina con tomate'),
      note('d', 'Ideas sobre memoria y aprendizaje'),
      note('e', 'Ideas sobre memoria y aprendizaje', 'otro'),
    ];
    expect(findDuplicates(notes, 0.9)).toEqual([{ aId: 'a', bId: 'd', score: 1 }]);
    const loose = findDuplicates(notes);
    expect(loose[0]).toEqual({ aId: 'a', bId: 'd', score: 1 });
    expect(loose.some((pair) => pair.aId === 'e' || pair.bId === 'e')).toBe(false);
    expect(loose.some((pair) => pair.aId === 'c' || pair.bId === 'c')).toBe(false);

    const many = Array.from({ length: 25 }, (_, index) => note(`n${String(index).padStart(2, '0')}`, 'misma nota repetida'));
    const bounded = findDuplicates(many, 0.99);
    expect(bounded.length).toBe(20);
    expect(bounded.every((pair) => pair.score === 1)).toBe(true);
    expect(findDuplicates(many, 0.99)).toEqual(bounded);
  });

  test('outlineFromBody extrae encabezados con nivel, texto limpio y desplazamiento', () => {
    const body = '# Uno\n\ntexto\n```\n# oculto\n```\n  ## Dos **fuerte**\n### Tres ###\r\n';
    expect(outlineFromBody(body)).toEqual([
      { level: 1, text: 'Uno', offset: 0 },
      { level: 2, text: 'Dos fuerte', offset: body.indexOf('  ## Dos') },
      { level: 3, text: 'Tres', offset: body.indexOf('### Tres') },
    ]);
    expect(outlineFromBody('sin encabezados')).toEqual([]);
  });
});
