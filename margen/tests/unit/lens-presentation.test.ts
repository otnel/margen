import { describe, expect, test } from 'bun:test';
import {
  evaluateLens,
  LENS_META,
  LENS_ORDER,
  lensActiveOn,
  type LensId,
} from '../../src/features/lenses/lensPresentation';
import type { Edge, NoteWithPlacement } from '../../src/domain/types';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const RECENT_ISO = new Date(NOW).toISOString();

function note(
  id: string,
  body: string,
  updatedAt = RECENT_ISO,
  createdAt = updatedAt,
  workspaceId = 'w',
): NoteWithPlacement {
  return {
    id,
    workspaceId,
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt,
    updatedAt,
    placement: { noteId: id, workspaceId, x: 0, y: 0, width: 208, height: 104 },
    attachmentCount: 0,
  };
}

function edge(id: string, sourceId: string, targetId: string, extra: Partial<Edge> = {}): Edge {
  return {
    id,
    workspaceId: 'w',
    sourceId,
    targetId,
    type: 'relacionada',
    directed: false,
    provenance: 'manual',
    createdAt: '',
    ...extra,
  };
}

const ids = (set: ReadonlySet<string>) => [...set].sort();
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();

describe('lentes de pensamiento: metadatos', () => {
  test('orden, etiquetas, descripciones e iconos válidos', () => {
    expect(LENS_ORDER).toEqual(['explorar', 'preguntar', 'relacionar', 'recordar', 'enfocar']);
    expect(LENS_META.explorar).toEqual({
      id: 'explorar', label: 'Explorar', description: 'Todas las ideas y sus relaciones', icon: 'eye',
    });
    expect(LENS_META.preguntar).toEqual({
      id: 'preguntar', label: 'Preguntar', description: 'Preguntas abiertas', icon: 'search',
    });
    expect(LENS_META.relacionar).toEqual({
      id: 'relacionar', label: 'Relacionar', description: 'Ideas conectadas y sus enlaces', icon: 'link',
    });
    expect(LENS_META.recordar).toEqual({
      id: 'recordar', label: 'Recordar', description: 'Pensamientos antiguos', icon: 'clock',
    });
    expect(LENS_META.enfocar).toEqual({
      id: 'enfocar', label: 'Enfocar', description: 'Una idea y su entorno', icon: 'fit',
    });
    expect(new Set(LENS_ORDER.map(id => LENS_META[id].icon)).size).toBe(5);
  });
});

describe('lente explorar', () => {
  test('resalta todas las notas y todas las aristas dibujadas, incluidas referencias', () => {
    const notes = [
      note('a', 'Idea A'),
      note('b', 'Idea B'),
      note('c', 'Enlaza [Idea B](nota://b)'),
    ];
    const edges = [edge('e_ab', 'a', 'b')];
    const result = evaluateLens({ lens: 'explorar', notes, edges });
    expect(ids(result.highlightedNoteIds)).toEqual(['a', 'b', 'c']);
    expect(ids(result.highlightedEdgeIds)).toEqual(['e_ab', 'ref:b:c']);
    expect(result.highlightedCount).toBe(3);
    expect(result.totalCount).toBe(3);
    expect(result.hint).toBeNull();
    expect(result.lens).toBe('explorar');
  });

  test('grafo vacío: conjuntos vacíos y sin pista', () => {
    const result = evaluateLens({ lens: 'explorar', notes: [], edges: [] });
    expect(result.highlightedNoteIds.size).toBe(0);
    expect(result.highlightedEdgeIds.size).toBe(0);
    expect(result.highlightedCount).toBe(0);
    expect(result.totalCount).toBe(0);
    expect(result.hint).toBeNull();
  });
});

describe('lente preguntar', () => {
  test('detecta preguntas abiertas sin falsos positivos de código', () => {
    const cases: [body: string, expected: boolean][] = [
      ['¿Por qué escribimos?', true],
      ['¿...?', true],
      ['  ¿Con espacios al inicio?  ', true],
      ['? Pregunta', true],
      ['? texto', true],
      ['  ? Pregunta con sangría', true],
      ['# ¿Por qué?', true],
      ['**¿Cómo?**', true],
      ['¿Y si hay énfasis *aquí*?', true],
      ['```ts\nconst q = a ? b : c;\n```', false],
      ['```\n¿Pregunta dentro de código?\n```', false],
      ['`const q = a ? b : c`', false],
      ['`solo código?`', false],
      ['Texto normal', false],
      ['', false],
      ['   \n\n  ', false],
      ['Hola\n\n¿Pregunta tardía?', false],
      ['? ', false],
      ['---', false],
      ['![margen](adjunto://a1)', false],
      ['```\ncode?\n```\n\n¿Y ahora?', true],
      ['![margen](adjunto://a1)\n\n¿Con medio antes?', true],
      ['# Título\n\n? Pregunta', true],
    ];
    for (const [body, expected] of cases) {
      const result = evaluateLens({ lens: 'preguntar', notes: [note('q', body)], edges: [] });
      expect({ body, highlighted: result.highlightedNoteIds.has('q') }).toEqual({ body, highlighted: expected });
    }
  });

  test('resalta solo aristas cuyos dos extremos son pregunta, incluidas referencias', () => {
    const notes = [
      note('q1', '¿Por qué?'),
      note('q2', '# ¿Cómo?'),
      note('q3', '? Pregunta\n\nVer [q1](nota://q1)'),
      note('plain', 'Texto normal\n\nVer [q3](nota://q3)'),
    ];
    const edges = [
      edge('e_qq', 'q1', 'q2'),
      edge('e_qp', 'q1', 'plain'),
    ];
    const result = evaluateLens({ lens: 'preguntar', notes, edges });
    expect(ids(result.highlightedNoteIds)).toEqual(['q1', 'q2', 'q3']);
    // e_qq y ref:q1:q3 unen preguntas; e_qp y ref:plain:q3 tienen un extremo sin pregunta.
    expect(ids(result.highlightedEdgeIds)).toEqual(['e_qq', 'ref:q1:q3']);
    expect(result.highlightedCount).toBe(3);
    expect(result.totalCount).toBe(4);
    expect(result.hint).toBeNull();
  });

  test('sin preguntas: no resalta nada y ofrece pista', () => {
    const notes = [
      note('a', 'Afirmación'),
      note('b', '```\nconst x = y ? 1 : 0;\n```'),
    ];
    const edges = [edge('e_ab', 'a', 'b')];
    const result = evaluateLens({ lens: 'preguntar', notes, edges });
    expect(result.highlightedNoteIds.size).toBe(0);
    expect(result.highlightedEdgeIds.size).toBe(0);
    expect(result.highlightedCount).toBe(0);
    expect(result.totalCount).toBe(2);
    expect(result.hint).toBe('Sin preguntas abiertas');
  });
});

describe('lente relacionar', () => {
  test('resalta notas conectadas y todas las aristas dibujadas: manual, referencia y mutua', () => {
    const notes = [
      note('a', 'Idea A'),
      note('b', 'Idea B\n\nEnlaza a [c](nota://c)'),
      note('c', 'Idea C\n\nEnlaza a [d](nota://d)'),
      note('d', 'Idea D\n\nEnlaza a [c](nota://c)'),
      note('e', 'Idea aislada'),
    ];
    const edges = [edge('e_ab', 'a', 'b')];
    const result = evaluateLens({ lens: 'relacionar', notes, edges });
    expect(ids(result.highlightedNoteIds)).toEqual(['a', 'b', 'c', 'd']);
    // Las referencias mutuas c<->d comparten una sola línea dirigida.
    expect(ids(result.highlightedEdgeIds)).toEqual(['e_ab', 'ref:b:c', 'ref:c:d']);
    expect(result.highlightedCount).toBe(4);
    expect(result.totalCount).toBe(5);
    expect(result.hint).toBeNull();
  });

  test('sin conexiones: no resalta nada y ofrece pista', () => {
    const notes = [note('a', 'Idea A'), note('b', 'Idea B')];
    const result = evaluateLens({ lens: 'relacionar', notes, edges: [] });
    expect(result.highlightedNoteIds.size).toBe(0);
    expect(result.highlightedEdgeIds.size).toBe(0);
    expect(result.highlightedCount).toBe(0);
    expect(result.totalCount).toBe(2);
    expect(result.hint).toBe('Sin conexiones todavía');
  });

  test('una sola nota sin aristas no cuenta como relacionada', () => {
    const result = evaluateLens({ lens: 'relacionar', notes: [note('a', 'Idea A')], edges: [] });
    expect(result.highlightedNoteIds.size).toBe(0);
    expect(result.highlightedEdgeIds.size).toBe(0);
    expect(result.hint).toBe('Sin conexiones todavía');
  });
});

describe('lente recordar', () => {
  test('resalta notas con 7 días o más sin actualizar y aristas entre ellas', () => {
    const notes = [
      note('old1', 'Vieja 1', daysAgo(8)),
      note('old2', 'Vieja 2\n\n[Vieja 3](nota://old3)', daysAgo(7)),
      note('old3', 'Vieja 3', 'no-es-fecha', daysAgo(10)),
      note('almost', 'Casi reciente', new Date(NOW - (7 * DAY - 1)).toISOString()),
      note('recent', 'Reciente', daysAgo(1)),
    ];
    const edges = [
      edge('e_old', 'old1', 'old2'),
      edge('e_recent', 'old1', 'recent'),
    ];
    const result = evaluateLens({ lens: 'recordar', notes, edges, now: NOW });
    expect(ids(result.highlightedNoteIds)).toEqual(['old1', 'old2', 'old3']);
    expect(ids(result.highlightedEdgeIds)).toEqual(['e_old', 'ref:old2:old3']);
    expect(result.highlightedCount).toBe(3);
    expect(result.totalCount).toBe(5);
    expect(result.hint).toBe('3 pensamientos antiguos');
  });

  test('usa singular con una sola nota antigua', () => {
    const notes = [
      note('old', 'Vieja', daysAgo(10)),
      note('new', 'Nueva', daysAgo(0)),
    ];
    const result = evaluateLens({ lens: 'recordar', notes, edges: [], now: NOW });
    expect(ids(result.highlightedNoteIds)).toEqual(['old']);
    expect(result.hint).toBe('1 pensamiento antiguo');
  });

  test('si ninguna es antigua, resalta el cuarto más antiguo con desempate por id', () => {
    const notes = [
      note('h', 'H', daysAgo(0.5)),
      note('c', 'C', daysAgo(5)),
      note('b', 'B', daysAgo(6)),
      note('e', 'E', daysAgo(3)),
      note('a', 'A', daysAgo(6)),
      note('g', 'G', daysAgo(1)),
      note('d', 'D', daysAgo(4)),
      note('f', 'F', daysAgo(2)),
    ];
    const edges = [
      edge('e_ab', 'a', 'b'),
      edge('e_ac', 'a', 'c'),
    ];
    const result = evaluateLens({ lens: 'recordar', notes, edges, now: NOW });
    // 25% de 8 = 2; a y b empatan como más antiguas y se ordena por id.
    expect(ids(result.highlightedNoteIds)).toEqual(['a', 'b']);
    expect(ids(result.highlightedEdgeIds)).toEqual(['e_ab']);
    expect(result.highlightedCount).toBe(2);
    expect(result.totalCount).toBe(8);
    expect(result.hint).toBe('2 pensamientos antiguos');

    const reversed = evaluateLens({ lens: 'recordar', notes: [...notes].reverse(), edges, now: NOW });
    expect(ids(reversed.highlightedNoteIds)).toEqual(['a', 'b']);
    expect(ids(reversed.highlightedEdgeIds)).toEqual(['e_ab']);
  });

  test('con una sola nota reciente, el respaldo resalta al menos una', () => {
    const result = evaluateLens({
      lens: 'recordar',
      notes: [note('only', 'Solo', daysAgo(0.01))],
      edges: [],
      now: NOW,
    });
    expect(ids(result.highlightedNoteIds)).toEqual(['only']);
    expect(result.highlightedCount).toBe(1);
    expect(result.hint).toBe('1 pensamiento antiguo');
  });
});

describe('lente enfocar', () => {
  const notes = [
    note('a', 'A'),
    note('b', 'B\n\n[c](nota://c)'),
    note('c', 'C'),
    note('d', 'D'),
  ];
  const edges = [
    edge('e_ab', 'a', 'b'),
    edge('e_cd', 'c', 'd'),
  ];

  test('selección individual: nota, vecinos directos y aristas incidentes', () => {
    const a = evaluateLens({ lens: 'enfocar', notes, edges, selectedIds: new Set(['a']) });
    expect(ids(a.highlightedNoteIds)).toEqual(['a', 'b']);
    expect(ids(a.highlightedEdgeIds)).toEqual(['e_ab']);
    expect(a.highlightedCount).toBe(2);
    expect(a.totalCount).toBe(4);
    expect(a.hint).toBeNull();

    // b incluye su vecino por referencia c, pero no la arista c-d que no toca la selección.
    const b = evaluateLens({ lens: 'enfocar', notes, edges, selectedIds: new Set(['b']) });
    expect(ids(b.highlightedNoteIds)).toEqual(['a', 'b', 'c']);
    expect(ids(b.highlightedEdgeIds)).toEqual(['e_ab', 'ref:b:c']);
    expect(b.hint).toBeNull();
  });

  test('selección múltiple: une vecinos y solo resalta aristas incidentes a lo seleccionado', () => {
    const selected = evaluateLens({ lens: 'enfocar', notes, edges, selectedIds: new Set(['a', 'd']) });
    expect(ids(selected.highlightedNoteIds)).toEqual(['a', 'b', 'c', 'd']);
    // ref:b:c conecta dos vecinos, no la selección a-d.
    expect(ids(selected.highlightedEdgeIds)).toEqual(['e_ab', 'e_cd']);

    const withC = evaluateLens({ lens: 'enfocar', notes, edges, selectedIds: new Set(['a', 'c']) });
    expect(ids(withC.highlightedNoteIds)).toEqual(['a', 'b', 'c', 'd']);
    // ref:b:c es incidente a c, que sí está seleccionada.
    expect(ids(withC.highlightedEdgeIds)).toEqual(['e_ab', 'e_cd', 'ref:b:c']);
  });

  test('sin selección o con selección inexistente: nada resaltado y pista', () => {
    for (const selectedIds of [undefined, new Set<string>(), new Set(['fantasma'])]) {
      const result = evaluateLens({ lens: 'enfocar', notes, edges, selectedIds });
      expect(result.highlightedNoteIds.size).toBe(0);
      expect(result.highlightedEdgeIds.size).toBe(0);
      expect(result.highlightedCount).toBe(0);
      expect(result.totalCount).toBe(4);
      expect(result.hint).toBe('Selecciona una nota para enfocar');
    }
  });

  test('una nota aislada seleccionada se resalta sola, sin aristas ni pista', () => {
    const result = evaluateLens({
      lens: 'enfocar',
      notes: [note('a', 'A'), note('b', 'B')],
      edges: [],
      selectedIds: new Set(['a']),
    });
    expect(ids(result.highlightedNoteIds)).toEqual(['a']);
    expect(result.highlightedEdgeIds.size).toBe(0);
    expect(result.highlightedCount).toBe(1);
    expect(result.totalCount).toBe(2);
    expect(result.hint).toBeNull();
  });
});

describe('grafo vacío y casos transversales', () => {
  test('cada lente sobre grafo vacío responde sin fallar', () => {
    const empty = evaluateLens({ lens: 'preguntar', notes: [], edges: [] });
    expect(empty.hint).toBe('Sin preguntas abiertas');
    const related = evaluateLens({ lens: 'relacionar', notes: [], edges: [] });
    expect(related.hint).toBe('Sin conexiones todavía');
    const old = evaluateLens({ lens: 'recordar', notes: [], edges: [], now: NOW });
    expect(old.hint).toBe('Sin pensamientos antiguos');
    expect(old.highlightedCount).toBe(0);
    const focus = evaluateLens({ lens: 'enfocar', notes: [], edges: [] });
    expect(focus.hint).toBe('Selecciona una nota para enfocar');
    for (const result of [empty, related, old, focus]) {
      expect(result.highlightedNoteIds.size).toBe(0);
      expect(result.highlightedEdgeIds.size).toBe(0);
      expect(result.totalCount).toBe(0);
    }
  });

  test('deterministas en llamadas repetidas y sin mutar notas, aristas ni selección', () => {
    const notes = [
      note('a', '¿Pregunta?', daysAgo(9)),
      note('b', '# Tema\n\nEnlaza [a](nota://a)', daysAgo(1)),
      note('c', 'Texto normal', daysAgo(9)),
    ];
    const edges = [edge('e_ac', 'a', 'c')];
    const selected = new Set(['a']);
    const notesBefore = JSON.parse(JSON.stringify(notes));
    const edgesBefore = JSON.parse(JSON.stringify(edges));
    const selectedBefore = [...selected];
    const lenses: LensId[] = ['explorar', 'preguntar', 'relacionar', 'recordar', 'enfocar'];
    for (const lens of lenses) {
      const first = evaluateLens({ lens, notes, edges, selectedIds: selected, now: NOW });
      const second = evaluateLens({ lens, notes, edges, selectedIds: selected, now: NOW });
      expect(ids(first.highlightedNoteIds)).toEqual(ids(second.highlightedNoteIds));
      expect(ids(first.highlightedEdgeIds)).toEqual(ids(second.highlightedEdgeIds));
      expect(first.highlightedCount).toBe(second.highlightedCount);
      expect(first.totalCount).toBe(second.totalCount);
      expect(first.hint).toBe(second.hint);
    }
    expect(notes).toEqual(notesBefore);
    expect(edges).toEqual(edgesBefore);
    expect([...selected]).toEqual(selectedBefore);
  });

  test('lensActiveOn comprueba lente, notas y conexiones resaltadas', () => {
    const question = evaluateLens({
      lens: 'preguntar',
      notes: [note('q', '¿Sí?'), note('plain', 'No')],
      edges: [],
    });
    expect(lensActiveOn('preguntar', question, 'q')).toBe(true);
    expect(lensActiveOn('preguntar', question, 'plain')).toBe(false);
    expect(lensActiveOn('explorar', question, 'q')).toBe(false);

    const related = evaluateLens({
      lens: 'relacionar',
      notes: [note('a', 'A'), note('b', 'B')],
      edges: [edge('e_ab', 'a', 'b')],
    });
    expect(lensActiveOn('relacionar', related, 'a')).toBe(true);
    expect(lensActiveOn('relacionar', related, 'e_ab')).toBe(true);
    expect(lensActiveOn('enfocar', related, 'a')).toBe(false);
  });

  test('sanity de escala lineal en un grafo grande', () => {
    const size = 2000;
    const notes: NoteWithPlacement[] = [
      note('n0', 'Nodo 0\n\nEnlace [n500](nota://n500)', RECENT_ISO),
    ];
    for (let i = 1; i < size; i++) {
      const body = i % 10 === 0 ? `¿Pregunta ${i}?` : `Nodo ${i}`;
      notes.push(note(`n${i}`, body, RECENT_ISO));
    }
    const edges: Edge[] = [];
    for (let i = 0; i < size - 1; i++) {
      edges.push(edge(`e${i}`, `n${i}`, `n${i + 1}`));
    }

    const started = Date.now();
    const explorar = evaluateLens({ lens: 'explorar', notes, edges });
    const preguntar = evaluateLens({ lens: 'preguntar', notes, edges });
    const relacionar = evaluateLens({ lens: 'relacionar', notes, edges });
    const recordar = evaluateLens({ lens: 'recordar', notes, edges, now: NOW });
    const enfocar = evaluateLens({ lens: 'enfocar', notes, edges, selectedIds: new Set(['n0']) });
    const elapsed = Date.now() - started;

    expect(explorar.highlightedCount).toBe(size);
    // 1999 relaciones manuales + 1 referencia n0 -> n500.
    expect(explorar.highlightedEdgeIds.size).toBe(size);
    // Preguntas en i = 10, 20, ..., 1990; ninguna es vecina directa de otra pregunta.
    expect(preguntar.highlightedCount).toBe(199);
    expect(preguntar.highlightedEdgeIds.size).toBe(0);
    expect(relacionar.highlightedCount).toBe(size);
    expect(relacionar.highlightedEdgeIds.size).toBe(size);
    // Todas recientes: respaldo del 25% más antiguo.
    expect(recordar.highlightedCount).toBe(500);
    // n0, su vecino manual n1 y su vecino por referencia n500.
    expect(ids(enfocar.highlightedNoteIds)).toEqual(['n0', 'n1', 'n500']);
    expect(enfocar.highlightedEdgeIds.size).toBe(2);
    expect(elapsed).toBeLessThan(3000);
  });
});
