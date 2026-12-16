import { describe, expect, test } from 'bun:test';
import {
  EDGE_TYPE_INFO,
  EDGE_TYPE_ORDER,
  canonicalEdgeEndpoints,
  connectionCounts,
  createEdge,
  describeEdge,
  edgeDedupKey,
  edgeLinks,
  edgesForNote,
  isConnected,
  isEdgeType,
  otherEnd,
} from '../../src/domain/graph';
import { bytesToHex, sha256Bytes, sha256Hex, utf8Encode } from '../../src/domain/sha256';
import { insertTemplate, templateBody } from '../../src/domain/templates';
import {
  formatAngle,
  formatMeasurement,
  gridLinePositions,
  gridLines,
  measureAngle,
  measureBetween,
  measureElement,
  measureSegment,
  pointAtAngle,
  protractorArcParams,
  snapDrawingPoint,
} from '../../src/features/sketch/sketchTools';
import { canvasText, composeNote, type NoteCompositionInput } from '../../src/features/canvas/composition';
import { createArc, createCircle, createSegment } from '../../src/domain/geometry';
import { EDGE_TYPE_VALUES, type Edge, type EdgeType } from '../../src/domain/types';

const DIRECTED_TYPES: EdgeType[] = ['continuacion', 'dependencia', 'pregunta'];
const SYMMETRIC_TYPES: EdgeType[] = ['relacionada', 'complemento', 'contradiccion'];

function edgeFixture(overrides: Partial<Edge> = {}): Edge {
  return {
    id: 'edge_fixture',
    workspaceId: 'ws',
    sourceId: 'a',
    targetId: 'b',
    type: 'relacionada',
    directed: false,
    provenance: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteCompositionInput> = {}): NoteCompositionInput {
  return {
    body: 'Nota breve',
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
    sketchAttachmentId: null,
    ...overrides,
  };
}

describe('grafo: tipos y validación', () => {
  test('EDGE_TYPE_INFO y EDGE_TYPE_ORDER cubren todos los tipos con dirección coherente', () => {
    expect([...EDGE_TYPE_ORDER]).toEqual([...EDGE_TYPE_VALUES]);
    expect(Object.keys(EDGE_TYPE_INFO).sort()).toEqual([...EDGE_TYPE_VALUES].sort());
    expect(SYMMETRIC_TYPES.every((type) => EDGE_TYPE_INFO[type].directed === false)).toBe(true);
    expect(DIRECTED_TYPES.every((type) => EDGE_TYPE_INFO[type].directed === true)).toBe(true);
    for (const type of EDGE_TYPE_VALUES) {
      const info = EDGE_TYPE_INFO[type];
      expect(info.type).toBe(type);
      expect(info.label.trim().length).toBeGreaterThan(0);
      expect(info.description.trim().length).toBeGreaterThan(0);
    }
    expect(Object.fromEntries(EDGE_TYPE_VALUES.map((type) => [type, EDGE_TYPE_INFO[type].label]))).toEqual({
      relacionada: 'Relacionada',
      complemento: 'Complemento',
      continuacion: 'Continuación',
      dependencia: 'Dependencia',
      contradiccion: 'Contradicción',
      pregunta: 'Pregunta',
    });
  });

  test('isEdgeType acepta solo los seis tipos y rechaza cualquier otro valor', () => {
    for (const type of EDGE_TYPE_VALUES) expect(isEdgeType(type)).toBe(true);
    const invalids: unknown[] = [
      '',
      'Relacionada',
      'RELACIONADA',
      ' relacionada',
      'relacionada ',
      'otra',
      null,
      undefined,
      0,
      1,
      true,
      false,
      {},
      [],
      ['relacionada'],
      () => 'relacionada',
      Symbol('relacionada'),
    ];
    for (const value of invalids) expect(isEdgeType(value)).toBe(false);
  });

  test('canonicalEdgeEndpoints ordena simétricas y conserva dirigidas', () => {
    for (const type of SYMMETRIC_TYPES) {
      expect(canonicalEdgeEndpoints(type, 'zeta', 'alfa')).toEqual({
        sourceId: 'alfa',
        targetId: 'zeta',
        directed: false,
      });
      expect(canonicalEdgeEndpoints(type, 'alfa', 'zeta')).toEqual({
        sourceId: 'alfa',
        targetId: 'zeta',
        directed: false,
      });
    }
    for (const type of DIRECTED_TYPES) {
      expect(canonicalEdgeEndpoints(type, 'zeta', 'alfa')).toEqual({
        sourceId: 'zeta',
        targetId: 'alfa',
        directed: true,
      });
      expect(canonicalEdgeEndpoints(type, 'alfa', 'zeta')).toEqual({
        sourceId: 'alfa',
        targetId: 'zeta',
        directed: true,
      });
    }
  });

  test('canonicalEdgeEndpoints valida extremos vacíos, auto-conexión y tipo desconocido', () => {
    expect(() => canonicalEdgeEndpoints('relacionada', '', 'b')).toThrow('La conexión necesita dos notas.');
    expect(() => canonicalEdgeEndpoints('relacionada', 'a', '')).toThrow('La conexión necesita dos notas.');
    expect(() => canonicalEdgeEndpoints('relacionada', 'a', 'a')).toThrow(
      'Una nota no puede conectarse consigo misma.',
    );
    expect(() => canonicalEdgeEndpoints('inventada' as EdgeType, 'a', 'b')).toThrow(
      'Tipo de conexión desconocido.',
    );
    const first = canonicalEdgeEndpoints('relacionada', 'b', 'a');
    first.sourceId = 'mutado';
    expect(canonicalEdgeEndpoints('relacionada', 'b', 'a')).toEqual({
      sourceId: 'a',
      targetId: 'b',
      directed: false,
    });
  });

  test('edgeDedupKey usa prefijos u: y d: y canonicaliza solo las simétricas', () => {
    for (const type of SYMMETRIC_TYPES) {
      expect(edgeDedupKey(type, 'a', 'b')).toBe('u:a:b');
      expect(edgeDedupKey(type, 'b', 'a')).toBe('u:a:b');
    }
    for (const type of DIRECTED_TYPES) {
      expect(edgeDedupKey(type, 'a', 'b')).toBe('d:a:b');
      expect(edgeDedupKey(type, 'b', 'a')).toBe('d:b:a');
    }
    expect(() => edgeDedupKey('relacionada', 'a', 'a')).toThrow('Una nota no puede conectarse consigo misma.');
  });
});

describe('grafo: creación y consultas de aristas', () => {
  test('createEdge aplica valores por defecto, canonicaliza y genera ids únicos', () => {
    const before = Date.now();
    const first = createEdge({ workspaceId: 'ws', sourceId: 'b', targetId: 'a', type: 'complemento' });
    const second = createEdge({ workspaceId: 'ws', sourceId: 'a', targetId: 'b', type: 'complemento' });
    expect(first.id.startsWith('edge_')).toBe(true);
    expect(second.id.startsWith('edge_')).toBe(true);
    expect(first.id).not.toBe(second.id);
    expect(first).toMatchObject({
      workspaceId: 'ws',
      sourceId: 'a',
      targetId: 'b',
      type: 'complemento',
      directed: false,
      provenance: 'manual',
    });
    expect(Number.isNaN(Date.parse(first.createdAt))).toBe(false);
    expect(Date.parse(first.createdAt)).toBeGreaterThanOrEqual(before - 1000);

    const custom = createEdge({
      id: 'edge_fijo',
      workspaceId: 'ws',
      sourceId: 'x',
      targetId: 'y',
      type: 'continuacion',
      provenance: 'sugerencia',
      createdAt: '2026-02-03T04:05:06.000Z',
    });
    expect(custom).toEqual({
      id: 'edge_fijo',
      workspaceId: 'ws',
      sourceId: 'x',
      targetId: 'y',
      type: 'continuacion',
      directed: true,
      provenance: 'sugerencia',
      createdAt: '2026-02-03T04:05:06.000Z',
    });
  });

  test('createEdge rechaza entradas inválidas', () => {
    expect(() =>
      createEdge({ workspaceId: 'ws', sourceId: '', targetId: 'b', type: 'relacionada' }),
    ).toThrow('La conexión necesita dos notas.');
    expect(() => createEdge({ workspaceId: 'ws', sourceId: 'a', targetId: 'a', type: 'pregunta' })).toThrow(
      'Una nota no puede conectarse consigo misma.',
    );
    expect(() =>
      createEdge({ workspaceId: 'ws', sourceId: 'a', targetId: 'b', type: 'inventada' as EdgeType }),
    ).toThrow('Tipo de conexión desconocido.');
  });

  test('edgeLinks y otherEnd localizan ambos extremos', () => {
    const edge = createEdge({ id: 'e1', workspaceId: 'ws', sourceId: 'b', targetId: 'c', type: 'dependencia' });
    expect(edgeLinks(edge, 'b')).toBe(true);
    expect(edgeLinks(edge, 'c')).toBe(true);
    expect(edgeLinks(edge, 'a')).toBe(false);
    expect(otherEnd(edge, 'b')).toBe('c');
    expect(otherEnd(edge, 'c')).toBe('b');
  });

  test('isConnected considera cualquier tipo y dirección entre el mismo par', () => {
    const related = createEdge({ id: 'e1', workspaceId: 'ws', sourceId: 'b', targetId: 'a', type: 'relacionada' });
    const directed = createEdge({ id: 'e2', workspaceId: 'ws', sourceId: 'a', targetId: 'b', type: 'pregunta' });
    const other = createEdge({ id: 'e3', workspaceId: 'ws', sourceId: 'b', targetId: 'c', type: 'dependencia' });
    expect(isConnected([related], 'a', 'b')).toBe(true);
    expect(isConnected([related], 'b', 'a')).toBe(true);
    expect(isConnected([directed], 'b', 'a')).toBe(true);
    expect(isConnected([other], 'a', 'b')).toBe(false);
    expect(isConnected([], 'a', 'b')).toBe(false);
  });

  test('edgesForNote filtra conservando el orden y sin duplicar aristas que tocan la nota', () => {
    const first = createEdge({ id: 'e1', workspaceId: 'ws', sourceId: 'a', targetId: 'b', type: 'relacionada' });
    const second = createEdge({ id: 'e2', workspaceId: 'ws', sourceId: 'b', targetId: 'c', type: 'dependencia' });
    const third = createEdge({ id: 'e3', workspaceId: 'ws', sourceId: 'd', targetId: 'a', type: 'pregunta' });
    expect(edgesForNote([first, second, third], 'a')).toEqual([first, third]);
    expect(edgesForNote([first, second, third], 'c')).toEqual([second]);
    expect(edgesForNote([first, second, third], 'z')).toEqual([]);
  });

  test('connectionCounts suma cada arista a sus dos extremos', () => {
    const a = createEdge({ workspaceId: 'ws', sourceId: 'a', targetId: 'b', type: 'relacionada' });
    const b = createEdge({ workspaceId: 'ws', sourceId: 'b', targetId: 'c', type: 'dependencia' });
    const c = createEdge({ workspaceId: 'ws', sourceId: 'd', targetId: 'a', type: 'pregunta' });
    const counts = connectionCounts([a, b, c]);
    expect(counts.get('a')).toBe(2);
    expect(counts.get('b')).toBe(2);
    expect(counts.get('c')).toBe(1);
    expect(counts.get('d')).toBe(1);
    expect(counts.get('z')).toBeUndefined();
    expect(counts.size).toBe(4);
    expect(connectionCounts([]).size).toBe(0);
  });
});

describe('grafo: descripción de aristas', () => {
  const titles = new Map([
    ['a', 'Hotel'],
    ['b', 'Ciudad'],
  ]);

  test('describe cada tipo con su dirección natural y etiqueta', () => {
    for (const type of EDGE_TYPE_VALUES) {
      const info = EDGE_TYPE_INFO[type];
      const edge = edgeFixture({ type, directed: info.directed });
      const expected = info.directed
        ? `De Hotel a Ciudad (${info.label})`
        : `Enlace mutuo: Hotel y Ciudad (${info.label})`;
      expect(describeEdge(edge, titles)).toBe(expected);
    }
  });

  test('las referencias naturales tienen prioridad sobre dirección y tipo', () => {
    const base = edgeFixture({ type: 'dependencia', directed: true });
    expect(describeEdge({ ...base, reference: 'mutual' }, titles)).toBe('Hotel y Ciudad se enlazan entre sí');
    expect(describeEdge({ ...base, reference: 'single' }, titles)).toBe('Hotel enlaza a Ciudad');
    expect(describeEdge({ ...base, directed: false, reference: 'single' }, titles)).toBe('Hotel enlaza a Ciudad');
  });

  test('usa Nota cuando falta el título y el tipo crudo si es desconocido', () => {
    expect(describeEdge(edgeFixture({ type: 'dependencia', directed: true }), new Map())).toBe(
      'De Nota a Nota (Dependencia)',
    );
    const partial = describeEdge(edgeFixture({ type: 'dependencia', directed: true }), new Map([['a', 'Hotel']]));
    expect(partial).toBe('De Hotel a Nota (Dependencia)');
    const missingSource = describeEdge(
      edgeFixture({ sourceId: 'z', targetId: 'b', directed: false }),
      titles,
    );
    expect(missingSource).toBe('Enlace mutuo: Nota y Ciudad (Relacionada)');
    const unknown = edgeFixture({ type: 'personalizada' as unknown as EdgeType, directed: false });
    expect(describeEdge(unknown, titles)).toBe('Enlace mutuo: Hotel y Ciudad (personalizada)');
  });
});

describe('sha256: vectores y entradas multibloque', () => {
  test('vectores NIST de 56 y 112 bytes', () => {
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    expect(
      sha256Hex(
        'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
      ),
    ).toBe('cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1');
  });

  test('fronteras de bloques de 55, 56, 57, 63, 64 y 65 bytes', () => {
    expect(sha256Hex('a'.repeat(55))).toBe('9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318');
    expect(sha256Hex('a'.repeat(56))).toBe('b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a');
    expect(sha256Hex('a'.repeat(57))).toBe('f13b2d724659eb3bf47f2dd6af1accc87b81f09f59f2b75e5c0bed6589dfe8c6');
    expect(sha256Hex('a'.repeat(63))).toBe('7d3e74a05d7db15bce4ad9ec0658ea98e3f06eeecf16b4c6fff2da457ddc2f34');
    expect(sha256Hex('a'.repeat(64))).toBe('ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb');
    expect(sha256Hex('a'.repeat(65))).toBe('635361c48bb9eab14198e76ea8ab7f1a41685d6ad62aa9146d301d4f17eb0ae0');
  });

  test('hash largo de un millón de bytes coincide con el vector estándar', () => {
    expect(sha256Hex('a'.repeat(1_000_000))).toBe(
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
    );
  });

  test('entrada binaria con sha256Bytes/sha256Hex y bytesToHex', () => {
    const abc = new Uint8Array([0x61, 0x62, 0x63]);
    const copy = abc.slice();
    expect(sha256Hex(abc)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(Array.from(abc)).toEqual(Array.from(copy));
    const digest = sha256Bytes(abc);
    expect(digest.length).toBe(32);
    expect(Array.from(digest.slice(0, 3))).toEqual([0xba, 0x78, 0x16]);
    expect(bytesToHex(digest)).toBe(sha256Hex('abc'));
    expect(bytesToHex(new Uint8Array([0, 1, 15, 16, 127, 128, 255]))).toBe('00010f107f80ff');
    expect(bytesToHex(new Uint8Array())).toBe('');
    expect(sha256Hex(new Uint8Array())).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe(sha256Hex('abc'));
    expect(sha256Hex(new Uint8Array([0, 0x61, 0x62, 0x63]).subarray(1))).toBe(sha256Hex('abc'));
    expect(Array.from(sha256Bytes(abc))).toEqual(Array.from(digest));
  });

  test('utf8Encode codifica ASCII, dos, tres y cuatro bytes por punto de código', () => {
    expect(Array.from(utf8Encode(''))).toEqual([]);
    expect(Array.from(utf8Encode('AZ'))).toEqual([0x41, 0x5a]);
    expect(Array.from(utf8Encode('ñ'))).toEqual([0xc3, 0xb1]);
    expect(Array.from(utf8Encode('€'))).toEqual([0xe2, 0x82, 0xac]);
    expect(Array.from(utf8Encode('🪶'))).toEqual([0xf0, 0x9f, 0xaa, 0xb6]);
    expect(Array.from(utf8Encode('Añ€🪶'))).toEqual([
      0x41, 0xc3, 0xb1, 0xe2, 0x82, 0xac, 0xf0, 0x9f, 0xaa, 0xb6,
    ]);
    expect(sha256Hex('ñandú 🪶')).toBe('a3502090e06519e2ebcb34beff290a41eed35ebf75b0a8fcb9b83806ca753072');
    expect(sha256Hex('hola\r\nmundo')).toBe('4bb7689d86bd18f4cd30c8c404d8ce9d9300144045ad6a5abb4211f6a65cb15f');
  });
});

describe('plantillas: casos límite de inserción', () => {
  const idea = templateBody('idea')!;
  const diary = templateBody('diario')!;
  const editableIdea = '[Título de la idea]';

  test('documentos con CR solos usan CR como salto y separan bloques', () => {
    const diaryCR = diary.replace(/\n/g, '\r');
    const appended = insertTemplate('Antes\r', { start: 6, end: 6 }, 'diario')!;
    expect(appended.text).toBe('Antes\r\r' + diaryCR);
    expect(appended.text.replace(/\r/g, '')).not.toMatch(/[\r\n]/);
    expect(appended.selection).toEqual({ start: 9, end: 25 });
    expect(appended.text.slice(appended.selection.start, appended.selection.end)).toBe('Diario — [fecha]');

    const prepended = insertTemplate('\rDespués', { start: 0, end: 0 }, 'diario')!;
    expect(prepended.text).toBe(diaryCR + '\r\rDespués');
    expect(prepended.text.replace(/\r/g, '')).not.toMatch(/[\r\n]/);
    expect(prepended.selection).toEqual({ start: 2, end: 18 });
    expect(prepended.text.slice(prepended.selection.start, prepended.selection.end)).toBe('Diario — [fecha]');
  });

  test('no añade líneas en blanco de más si ya hay dos saltos antes o después', () => {
    expect(insertTemplate('Hola\n\n', { start: 6, end: 6 }, 'idea')!.text).toBe('Hola\n\n' + idea);
    expect(insertTemplate('\n\nResto', { start: 0, end: 0 }, 'idea')!.text).toBe(idea + '\n\nResto');
    const ideaCRLF = idea.replace(/\n/g, '\r\n');
    expect(insertTemplate('Hola\r\n\r\n', { start: 8, end: 8 }, 'idea')!.text).toBe('Hola\r\n\r\n' + ideaCRLF);
    expect(insertTemplate('\r\n\r\nResto', { start: 0, end: 0 }, 'idea')!.text).toBe(
      ideaCRLF + '\r\n\r\nResto',
    );
  });

  test('un único salto antes o después se completa con exactamente una línea en blanco', () => {
    const expected = 'A\n\n' + idea + '\n\nB';
    const beforeBoundary = insertTemplate('A\nB', { start: 2, end: 2 }, 'idea')!;
    const afterBoundary = insertTemplate('A\nB', { start: 1, end: 1 }, 'idea')!;
    expect(beforeBoundary.text).toBe(expected);
    expect(afterBoundary.text).toBe(expected);
    expect(beforeBoundary.text).not.toContain('\n\n\n');
    expect(beforeBoundary.selection.start).toBe(5);
    expect(afterBoundary.selection.start).toBe(5);
  });

  test('redondea selecciones fraccionarias y acota infinitos y NaN', () => {
    const fractional = insertTemplate('abcdef', { start: 1.9, end: 3.7 }, 'idea')!;
    expect(fractional.text).toBe('a\n\n' + idea + '\n\ndef');
    expect(fractional.text).not.toContain('bc');

    const fractionalCaret = insertTemplate('abcdef', { start: 1.9, end: 1.9 }, 'idea')!;
    expect(fractionalCaret.text).toBe('a\n\n' + idea + '\n\nbcdef');

    const infinite = insertTemplate('abc', { start: -Infinity, end: Infinity }, 'idea')!;
    expect(infinite.text).toBe(idea);
    expect(infinite.selection).toEqual({ start: 2, end: 2 + editableIdea.length });

    const nanEnd = insertTemplate('abc', { start: 2, end: Number.NaN }, 'idea')!;
    expect(nanEnd.text).toBe(idea + '\n\nc');
  });

  test('una selección completa conserva el estilo de salto del documento original', () => {
    const crlf = insertTemplate('A\r\nB', { start: 0, end: 4 }, 'idea')!;
    expect(crlf.text).toBe(idea.replace(/\n/g, '\r\n'));
    expect(crlf.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(crlf.selection).toEqual({ start: 2, end: 2 + editableIdea.length });

    const cr = insertTemplate('A\rB', { start: 0, end: 3 }, 'idea')!;
    expect(cr.text).toBe(idea.replace(/\n/g, '\r'));
    expect(cr.text.replace(/\r/g, '')).not.toMatch(/[\r\n]/);

    const lf = insertTemplate('A\nB', { start: 0, end: 3 }, 'idea')!;
    expect(lf.text).toBe(idea);
  });

  test('un cursor dentro de un emoji o CRLF al final del documento se desplaza a la unidad completa', () => {
    const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    const emoji = insertTemplate('a😀', { start: 2, end: 2 }, 'idea')!;
    expect(emoji.text).toBe('a😀\n\n' + idea);
    expect(loneSurrogate.test(emoji.text)).toBe(false);
    expect(emoji.selection.start).toBe(7);

    const crlf = insertTemplate('A\r\n', { start: 2, end: 2 }, 'idea')!;
    expect(crlf.text).toBe('A\r\n\r\n' + idea.replace(/\n/g, '\r\n'));
    expect(crlf.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(crlf.selection.start).toBe(7);
  });

  test('id desconocido devuelve null incluso con selección no finita', () => {
    expect(insertTemplate('hola', { start: Number.NaN, end: Infinity }, 'no-existe')).toBeNull();
    expect(insertTemplate('hola', { start: 0, end: 0 }, 'toString')).toBeNull();
    expect(insertTemplate('hola', { start: 0, end: 0 }, '__proto__')).toBeNull();
  });
});

describe('sketchTools: formato de medidas y ángulos', () => {
  test('formatMeasurement redondea a milésimas y trata valores no finitos', () => {
    expect(formatMeasurement(12.3456)).toBe('12.346 u');
    expect(formatMeasurement(12.3454, 'mm')).toBe('12.345 mm');
    expect(formatMeasurement(5, '')).toBe('5');
    expect(formatMeasurement(-2.5)).toBe('-2.5 u');
    expect(formatMeasurement(0)).toBe('0 u');
    expect(formatMeasurement(-0)).toBe('0 u');
    expect(formatMeasurement(-0.0004)).toBe('0 u');
    expect(formatMeasurement(Number.NaN, 'mm')).toBe('0 mm');
    expect(formatMeasurement(Infinity)).toBe('0 u');
    expect(formatMeasurement(-Infinity, 'cm')).toBe('0 cm');
  });

  test('formatAngle formatea grados y sanea valores no finitos o -0', () => {
    expect(formatAngle(90)).toBe('90°');
    expect(formatAngle(45.5)).toBe('45.5°');
    expect(formatAngle(44.9999)).toBe('45°');
    expect(formatAngle(0)).toBe('0°');
    expect(formatAngle(-0)).toBe('0°');
    expect(formatAngle(Number.NaN)).toBe('0°');
    expect(formatAngle(Infinity)).toBe('0°');
    expect(formatAngle(-Infinity)).toBe('0°');
  });
});

describe('sketchTools: medición entre puntos', () => {
  test('measureBetween normaliza ángulos en los cuatro cuadrantes', () => {
    const right = measureBetween({ x: 0, y: 0 }, { x: 10, y: 0 });
    expect(right.distance).toBe(10);
    expect(right.angleRad).toBe(0);
    expect(right.angleDeg).toBe(0);
    expect(right.angleLabel).toBe('0°');

    const down = measureBetween({ x: 0, y: 0 }, { x: 0, y: 10 });
    expect(down.angleDeg).toBeCloseTo(90);
    expect(down.angleLabel).toBe('90°');

    const left = measureBetween({ x: 10, y: 10 }, { x: 0, y: 10 });
    expect(left.dx).toBe(-10);
    expect(left.dy).toBe(0);
    expect(left.angleDeg).toBeCloseTo(180);
    expect(left.angleLabel).toBe('180°');

    const up = measureBetween({ x: 0, y: 10 }, { x: 0, y: 0 });
    expect(up.dy).toBe(-10);
    expect(up.angleDeg).toBeCloseTo(270);
    expect(up.label).toBe('10 u');
    expect(up.angleLabel).toBe('270°');

    const diagonal = measureBetween({ x: 0, y: 0 }, { x: -1, y: -1 });
    expect(diagonal.distance).toBeCloseTo(Math.SQRT2, 10);
    expect(diagonal.angleDeg).toBeCloseTo(225);
    expect(diagonal.label).toBe('1.414 u');
    expect(diagonal.angleLabel).toBe('225°');
  });

  test('measureBetween admite unidad personalizada y devuelve copias de los extremos', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 3, y: 4 };
    const m = measureBetween(start, end, 'mm');
    expect(m.label).toBe('5 mm');
    expect(m.angleLabel).toBe('53.13°');
    start.x = 99;
    end.x = 99;
    expect(m.start).toEqual({ x: 0, y: 0 });
    expect(m.end).toEqual({ x: 3, y: 4 });
    expect(measureBetween({ x: 7, y: -2 }, { x: 7, y: -2 })).toMatchObject({
      dx: 0,
      dy: 0,
      distance: 0,
      angleRad: 0,
      angleDeg: 0,
      label: '0 u',
      angleLabel: '0°',
    });
  });

  test('measureBetween rechaza extremos no finitos con mensajes por extremo', () => {
    expect(() => measureBetween({ x: Number.NaN, y: 0 }, { x: 1, y: 1 })).toThrow(
      'Inicio necesita coordenadas finitas.',
    );
    expect(() => measureBetween({ x: 0, y: 0 }, { x: 1, y: Infinity })).toThrow(
      'Fin necesita coordenadas finitas.',
    );
  });

  test('measureSegment y measureElement respetan la unidad y la forma', () => {
    const seg = measureSegment(createSegment(0, 0, 3, 4, 'seg'), 'mm');
    expect(seg.label).toBe('5 mm');
    expect(seg.start).toEqual({ x: 0, y: 0 });
    expect(seg.end).toEqual({ x: 3, y: 4 });
    expect(seg.angleLabel).toBe('53.13°');

    const circle = measureElement(createCircle(10, 20, 25, 'c'), 'cm');
    expect(circle.label).toBe('25 cm');
    expect(circle.start).toEqual({ x: 10, y: 20 });
    expect(circle.end).toEqual({ x: 35, y: 20 });
    expect(circle.angleDeg).toBe(0);
    expect(circle.angleLabel).toBe('0°');

    const arc = measureElement(createArc(4, 6, 12, Math.PI / 3, Math.PI, 'a'), 'px');
    expect(arc.label).toBe('12 px');
    expect(arc.start).toEqual({ x: 4, y: 6 });
    expect(arc.end).toEqual({ x: 16, y: 6 });
    expect(arc.angleDeg).toBe(0);
  });
});

describe('sketchTools: ángulo interior, punto polar y arco del transportador', () => {
  test('measureAngle mide el ángulo no orientado y tolera rayos nulos', () => {
    const vertex = { x: 0, y: 0 };
    const from = { x: 10, y: 0 };
    const to = { x: 10, y: 10 };
    const angle = measureAngle(vertex, from, to);
    expect(angle.angleDeg).toBeCloseTo(45);
    expect(angle.label).toBe('45°');
    expect(angle.vertex).toEqual(vertex);
    expect(angle.from).toEqual(from);
    expect(angle.to).toEqual(to);
    vertex.x = 99;
    from.x = 99;
    to.x = 99;
    expect(angle.vertex).toEqual({ x: 0, y: 0 });
    expect(angle.from).toEqual({ x: 10, y: 0 });
    expect(angle.to).toEqual({ x: 10, y: 10 });

    expect(measureAngle({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }).angleDeg).toBe(0);
    expect(measureAngle({ x: 0, y: 0 }, { x: 10, y: 2 }, { x: -10, y: -2 }).angleDeg).toBeCloseTo(180);
    const obtuse = measureAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -1, y: 1 });
    expect(obtuse.angleDeg).toBeCloseTo(135);
    expect(obtuse.label).toBe('135°');
    expect(measureAngle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }).angleDeg).toBe(0);
    expect(measureAngle({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }).angleDeg).toBe(0);
  });

  test('measureAngle valida los tres puntos con su nombre', () => {
    expect(() => measureAngle({ x: NaN, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 })).toThrow(
      'Vértice necesita coordenadas finitas.',
    );
    expect(() => measureAngle({ x: 0, y: 0 }, { x: 1, y: Infinity }, { x: 0, y: 1 })).toThrow(
      'Origen del ángulo necesita coordenadas finitas.',
    );
    expect(() => measureAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: Number.NaN })).toThrow(
      'Destino del ángulo necesita coordenadas finitas.',
    );
  });

  test('pointAtAngle gira en sentido horario de pantalla y normaliza el ángulo', () => {
    const origin = { x: 10, y: 20 };
    expect(pointAtAngle(origin, 0, 30)).toEqual({ x: 40, y: 20 });
    const ninety = pointAtAngle(origin, 90, 30);
    expect(ninety.x).toBeCloseTo(10);
    expect(ninety.y).toBeCloseTo(50);
    const oneEighty = pointAtAngle(origin, 180, 30);
    expect(oneEighty.x).toBeCloseTo(-20);
    expect(oneEighty.y).toBeCloseTo(20);
    const twoSeventy = pointAtAngle(origin, 270, 30);
    expect(twoSeventy.x).toBeCloseTo(10);
    expect(twoSeventy.y).toBeCloseTo(-10);
    const wrapped = pointAtAngle(origin, 450, 30);
    expect(wrapped.x).toBeCloseTo(10);
    expect(wrapped.y).toBeCloseTo(50);
    const negative = pointAtAngle(origin, -90, 30);
    expect(negative.x).toBeCloseTo(10);
    expect(negative.y).toBeCloseTo(-10);
    const full = pointAtAngle(origin, 360, 30);
    expect(full.x).toBeCloseTo(40);
    expect(full.y).toBeCloseTo(20);
    const zero = pointAtAngle(origin, 180, 0);
    expect(zero.x).toBeCloseTo(10);
    expect(zero.y).toBeCloseTo(20);
  });

  test('pointAtAngle valida origen, ángulo y longitud', () => {
    expect(() => pointAtAngle({ x: Number.NaN, y: 0 }, 0, 1)).toThrow('Origen necesita coordenadas finitas.');
    expect(() => pointAtAngle({ x: 0, y: 0 }, Infinity, 1)).toThrow('angleDeg debe ser un número finito.');
    expect(() => pointAtAngle({ x: 0, y: 0 }, 0, -1)).toThrow(
      'La longitud debe ser un número finito no negativo.',
    );
    expect(() => pointAtAngle({ x: 0, y: 0 }, 0, Number.NaN)).toThrow(
      'La longitud debe ser un número finito no negativo.',
    );
    expect(() => pointAtAngle({ x: 0, y: 0 }, 0, Infinity)).toThrow(
      'La longitud debe ser un número finito no negativo.',
    );
  });

  test('protractorArcParams rechaza rayos nulos, ángulo cero y radios inválidos', () => {
    const vertex = { x: 0, y: 0 };
    expect(() => protractorArcParams(vertex, { x: 0, y: 0 }, { x: 10, y: 0 })).toThrow(
      'El arco necesita dos rayos con longitud.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: 0, y: 0 })).toThrow(
      'El arco necesita dos rayos con longitud.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: 20, y: 0 })).toThrow(
      'El ángulo del arco debe ser mayor que cero.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: 0, y: 10 }, 0)).toThrow(
      'El radio del arco debe ser mayor que cero.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: 0, y: 10 }, -5)).toThrow(
      'El radio del arco debe ser mayor que cero.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: 0, y: 10 }, Number.NaN)).toThrow(
      'El radio del arco debe ser un número finito.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: 0, y: 10 }, Infinity)).toThrow(
      'El radio del arco debe ser un número finito.',
    );
    expect(() => protractorArcParams({ x: NaN, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 })).toThrow(
      'Vértice necesita coordenadas finitas.',
    );
    expect(() => protractorArcParams(vertex, { x: Infinity, y: 0 }, { x: 0, y: 10 })).toThrow(
      'Origen del ángulo necesita coordenadas finitas.',
    );
    expect(() => protractorArcParams(vertex, { x: 10, y: 0 }, { x: Number.NaN, y: 10 })).toThrow(
      'Destino del ángulo necesita coordenadas finitas.',
    );
  });

  test('protractorArcParams elige el barrido menor y el radio del rayo más corto', () => {
    const vertex = { x: 0, y: 0 };
    const wrapped = protractorArcParams(vertex, { x: 100, y: 0 }, { x: 0, y: -100 });
    expect(wrapped.startRad).toBeCloseTo(0);
    expect(wrapped.sweepRad).toBeCloseTo(-Math.PI / 2);
    expect(wrapped.r).toBe(100);
    const short = protractorArcParams(vertex, { x: 80, y: 0 }, { x: 0, y: 40 });
    expect(short.r).toBe(40);
    expect(short.sweepRad).toBeCloseTo(Math.PI / 2);
  });
});

describe('sketchTools: cuadrícula y ajuste de puntos', () => {
  test('gridLinePositions incluye extremos alineados, redondea y normaliza -0', () => {
    expect(gridLinePositions(0, 100, 25)).toEqual([0, 25, 50, 75, 100]);
    expect(gridLinePositions(1, 100, 25)).toEqual([25, 50, 75, 100]);
    expect(gridLinePositions(-12, 13, 5)).toEqual([-10, -5, 0, 5, 10]);
    expect(gridLinePositions(0, 0.3, 0.1)).toEqual([0, 0.1, 0.2, 0.3]);
    const crossedZero = gridLinePositions(-1, 1, 10);
    expect(crossedZero).toEqual([0]);
    expect(Object.is(crossedZero[0], -0)).toBe(false);
  });

  test('gridLinePositions respeta maxLines y rechaza parámetros inválidos', () => {
    expect(gridLinePositions(0, 100, 10, 11)).toHaveLength(11);
    expect(gridLinePositions(0, 100, 10, 10)).toEqual([]);
    expect(gridLinePositions(0, 399, 1)).toHaveLength(400);
    expect(gridLinePositions(0, 400, 1)).toEqual([]);
    expect(gridLinePositions(0, 100, 10, 0)).toEqual([]);
    expect(gridLinePositions(0, 100, 10, -1)).toEqual([]);
    expect(gridLinePositions(0, 100, 10, Number.NaN)).toEqual([]);
    expect(gridLinePositions(0, 100, 10, Infinity)).toEqual([]);
    expect(gridLinePositions(0, 100, 0)).toEqual([]);
    expect(gridLinePositions(0, 100, -5)).toEqual([]);
    expect(gridLinePositions(0, 100, Number.NaN)).toEqual([]);
    expect(gridLinePositions(0, 100, Infinity)).toEqual([]);
    expect(gridLinePositions(Number.NaN, 100, 10)).toEqual([]);
    expect(gridLinePositions(0, Infinity, 10)).toEqual([]);
    expect(gridLinePositions(100, 100, 10)).toEqual([]);
    expect(gridLinePositions(100, -100, 10)).toEqual([]);
    expect(gridLinePositions(1, 4, 5)).toEqual([]);
  });

  test('gridLines devuelve listas vacías con bounds inválidos o degenerados', () => {
    expect(gridLines({ minX: -10, minY: 0, maxX: 10, maxY: 20 }, 10)).toEqual({
      vertical: [-10, 0, 10],
      horizontal: [0, 10, 20],
    });
    expect(gridLines({ minX: 0, minY: 0, maxX: 0, maxY: 10 }, 10)).toEqual({ vertical: [], horizontal: [] });
    expect(gridLines({ minX: 10, minY: 0, maxX: -10, maxY: 10 }, 10)).toEqual({
      vertical: [],
      horizontal: [],
    });
    expect(gridLines({ minX: Number.NaN, minY: 0, maxX: 10, maxY: 10 }, 10)).toEqual({
      vertical: [],
      horizontal: [],
    });
    expect(gridLines({ minX: 0, minY: 0, maxX: 10, maxY: Infinity }, 10)).toEqual({
      vertical: [],
      horizontal: [],
    });
  });

  test('snapDrawingPoint valida el punto y aplica tolerancia 0 ante valores inválidos', () => {
    expect(() => snapDrawingPoint({ point: { x: Number.NaN, y: 0 } })).toThrow(
      'Punto necesita coordenadas finitas.',
    );
    expect(() => snapDrawingPoint({ point: { x: 0, y: Infinity } })).toThrow(
      'Punto necesita coordenadas finitas.',
    );
    const exact = snapDrawingPoint({ point: { x: 10, y: 10 }, targets: [{ x: 10, y: 10 }], tolerance: -5 });
    expect(exact).toEqual({ point: { x: 10, y: 10 }, kind: 'point', targetIndex: 0 });
    const nanTolerance = snapDrawingPoint({
      point: { x: 10, y: 10 },
      targets: [{ x: 0, y: 0 }],
      tolerance: Number.NaN,
    });
    expect(nanTolerance).toEqual({ point: { x: 10, y: 10 }, kind: 'free', targetIndex: null });
    const infiniteTolerance = snapDrawingPoint({
      point: { x: 10, y: 10 },
      targets: [{ x: 0, y: 0 }],
      tolerance: Infinity,
    });
    expect(infiniteTolerance).toEqual({ point: { x: 10, y: 10 }, kind: 'free', targetIndex: null });
  });

  test('snapDrawingPoint elige el objetivo más cercano, conserva empates y omite objetivos inválidos', () => {
    const targets = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ];
    const tie = snapDrawingPoint({ point: { x: 10, y: 0 }, targets, tolerance: 10 });
    expect(tie).toEqual({ point: { x: 0, y: 0 }, kind: 'point', targetIndex: 0 });
    const nearest = snapDrawingPoint({
      point: { x: 96, y: 96 },
      targets: [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
      ],
      tolerance: 10,
    });
    expect(nearest).toEqual({ point: { x: 100, y: 100 }, kind: 'point', targetIndex: 1 });
    const withInvalid = snapDrawingPoint({
      point: { x: 5, y: 5 },
      targets: [
        { x: Number.NaN, y: 0 },
        { x: 5, y: 5 },
      ],
      tolerance: 1,
    });
    expect(withInvalid).toEqual({ point: { x: 5, y: 5 }, kind: 'point', targetIndex: 1 });
  });

  test('snapDrawingPoint usa la cuadrícula con origen, tolera tamaños inválidos y devuelve copias', () => {
    const point = { x: 13, y: 6 };
    const withOrigin = snapDrawingPoint({ point, gridSize: 10, gridOrigin: { x: 2, y: 2 } });
    expect(withOrigin).toEqual({ point: { x: 12, y: 2 }, kind: 'grid', targetIndex: null });
    const badOrigin = snapDrawingPoint({ point, gridSize: 10, gridOrigin: { x: Number.NaN, y: 0 } });
    expect(badOrigin).toEqual({ point: { x: 10, y: 10 }, kind: 'grid', targetIndex: null });
    const invalidSize = snapDrawingPoint({ point: { x: 13, y: 6 }, gridSize: 0 });
    expect(invalidSize).toEqual({ point: { x: 13, y: 6 }, kind: 'free', targetIndex: null });
    expect(invalidSize.point).not.toBe(point);
    expect(snapDrawingPoint({ point: { x: 13, y: 6 }, gridSize: Number.NaN })).toEqual({
      point: { x: 13, y: 6 },
      kind: 'free',
      targetIndex: null,
    });
    expect(snapDrawingPoint({ point: { x: 13, y: 6 }, gridSize: -10 })).toEqual({
      point: { x: 13, y: 6 },
      kind: 'free',
      targetIndex: null,
    });
    expect(snapDrawingPoint({ point: { x: 13, y: 6 }, gridSize: Infinity })).toEqual({
      point: { x: 13, y: 6 },
      kind: 'free',
      targetIndex: null,
    });
    expect(point).toEqual({ x: 13, y: 6 });
    expect(badOrigin.point).not.toBe(point);

    const targetPoint = { x: 50, y: 50 };
    const snapped = snapDrawingPoint({ point: { x: 50, y: 50 }, targets: [targetPoint], tolerance: 1 });
    expect(snapped.point).not.toBe(targetPoint);
    expect(targetPoint).toEqual({ x: 50, y: 50 });

    const boundary = snapDrawingPoint({
      point: { x: 5, y: 0 },
      targets: [{ x: 0, y: 0 }],
      tolerance: 5,
      gridSize: 10,
    });
    expect(boundary).toEqual({ point: { x: 0, y: 0 }, kind: 'point', targetIndex: 0 });
    const justOutside = snapDrawingPoint({
      point: { x: 5.001, y: 0 },
      targets: [{ x: 0, y: 0 }],
      tolerance: 5,
      gridSize: 10,
    });
    expect(justOutside.kind).toBe('grid');
    expect(justOutside.point).toEqual({ x: 10, y: 0 });
  });
});

describe('composition: invalidación de caché', () => {
  test('invalida la entrada de objeto cuando cambia el cuerpo y reutiliza la anterior al restaurarlo', () => {
    const note = makeNote({ body: 'Extra final caché A' });
    const original = composeNote(note);
    expect(original.displayTitle).toBe('Extra final caché A');

    note.body = 'Extra final caché B';
    const changed = composeNote(note);
    expect(changed).not.toBe(original);
    expect(changed.displayTitle).toBe('Extra final caché B');

    note.body = 'Extra final caché A';
    const restored = composeNote(note);
    expect(restored).toBe(original);
    expect(restored.displayTitle).toBe('Extra final caché A');
  });

  test('invalida al cambiar hasSketch, sketchAttachmentId y attachmentCount', () => {
    const sketchFlag = makeNote({ body: '', attachmentCount: 1, hasSketch: false, sketchAttachmentId: null });
    const beforeFlag = composeNote(sketchFlag);
    expect(beforeFlag.displayTitle).toBe('Archivo adjunto');
    sketchFlag.hasSketch = true;
    const afterFlag = composeNote(sketchFlag);
    expect(afterFlag).not.toBe(beforeFlag);
    expect(afterFlag.displayTitle).toBe('Boceto');

    const sketchId = makeNote({
      body: 'Nota final con boceto extra',
      attachmentCount: 1,
      hasSketch: false,
      sketchAttachmentId: null,
    });
    const beforeSketch = composeNote(sketchId);
    expect(beforeSketch.kind).toBe('prose');
    expect(beforeSketch.metaText).toBe('1 adjunto');
    sketchId.sketchAttachmentId = 'sk-final-1';
    const afterSketch = composeNote(sketchId);
    expect(afterSketch).not.toBe(beforeSketch);
    expect(afterSketch.kind).toBe('media');
    expect(afterSketch.metaText).toBe('');

    const count = makeNote({ body: 'Etiqueta final extra', attachmentCount: 0 });
    const beforeCount = composeNote(count);
    expect(beforeCount.kind).toBe('fragment');
    count.attachmentCount = 1;
    const afterCount = composeNote(count);
    expect(afterCount).not.toBe(beforeCount);
    expect(afterCount.kind).toBe('prose');
    expect(afterCount.metaText).toBe('1 adjunto');

    const count2 = makeNote({ body: 'Con adjuntos finales extra', attachmentCount: 1 });
    const beforeCount2 = composeNote(count2);
    expect(beforeCount2.metaText).toBe('1 adjunto');
    count2.attachmentCount = 2;
    const afterCount2 = composeNote(count2);
    expect(afterCount2).not.toBe(beforeCount2);
    expect(afterCount2.metaText).toBe('2 adjuntos');
  });

  test('cambiar solo la URI de imagen o el id de boceto comparte la composición por contenido', () => {
    const image = makeNote({
      body: 'Imagen extra final',
      attachmentCount: 1,
      imageUri: 'file:///a.png',
    });
    const media = composeNote(image);
    expect(media.kind).toBe('media');
    expect(media.metaText).toBe('');
    image.imageUri = 'file:///b.png';
    expect(composeNote(image)).toBe(media);
    image.imageUri = null;
    const withoutImage = composeNote(image);
    expect(withoutImage).not.toBe(media);
    expect(withoutImage.kind).toBe('prose');
    expect(withoutImage.metaText).toBe('1 adjunto');

    const sketch = makeNote({
      body: 'Boceto extra final',
      attachmentCount: 1,
      hasSketch: true,
      sketchAttachmentId: 'sk-a',
    });
    const firstSketch = composeNote(sketch);
    expect(firstSketch.kind).toBe('media');
    sketch.sketchAttachmentId = 'sk-b';
    expect(composeNote(sketch)).toBe(firstSketch);
    sketch.sketchAttachmentId = null;
    const noSketchId = composeNote(sketch);
    expect(noSketchId).not.toBe(firstSketch);
    expect(noSketchId.kind).toBe('prose');
    expect(noSketchId.metaText).toBe('Boceto');
  });

  test('respeta el límite de 4096 caracteres en la clave por contenido', () => {
    const prefix = 'k'.repeat(4096);
    const atLimit = composeNote(makeNote({ body: prefix }));
    expect(composeNote(makeNote({ body: prefix }))).toBe(atLimit);

    const overLimit = composeNote(makeNote({ body: prefix + 'x' }));
    expect(overLimit).not.toBe(atLimit);
    const overLimitAgain = composeNote(makeNote({ body: prefix + 'x' }));
    expect(overLimitAgain).not.toBe(overLimit);
    expect(overLimitAgain.displayTitle).toBe(overLimit.displayTitle);

    const differentAtLimit = composeNote(makeNote({ body: 'k'.repeat(4095) + 'm' }));
    expect(differentAtLimit).not.toBe(atLimit);
  });
});

describe('composition: caché de texto enriquecido', () => {
  test('cada cuerpo distinto produce una entrada distinta y reutiliza su referencia', () => {
    const a = canvasText('cuerpo-canvas-alfa', 'heading');
    const b = canvasText('cuerpo-canvas-beta', 'heading');
    expect(a).not.toBe(b);
    expect(a.title).toEqual([{ text: 'cuerpo-canvas-alfa' }]);
    expect(b.title).toEqual([{ text: 'cuerpo-canvas-beta' }]);
    expect(canvasText('cuerpo-canvas-alfa', 'heading')).toBe(a);
  });

  test('separa por cuerpo, refresca la recencia y desaloja la entrada menos usada', () => {
    const first = canvasText('final-lru-canvas-0', 'fragment');
    const second = canvasText('final-lru-canvas-1', 'fragment');
    for (let i = 2; i < 1000; i += 1) canvasText(`final-lru-canvas-${i}`, 'fragment');

    // La caché admite 1000 entradas: tocar la primera la vuelve reciente.
    expect(canvasText('final-lru-canvas-0', 'fragment')).toBe(first);
    // La entrada 1000 desaloja a la más antigua, que ahora es la segunda.
    canvasText('final-lru-canvas-1000', 'fragment');
    expect(canvasText('final-lru-canvas-0', 'fragment')).toBe(first);
    const rebuilt = canvasText('final-lru-canvas-1', 'fragment');
    expect(rebuilt).not.toBe(second);
    expect(rebuilt).toEqual(second);
  });
});
