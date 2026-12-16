import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildFlow } from '../../src/features/editor/editorFlow';
import {
  anchorsForRange,
  blockRangeAt,
  editableTextRanges,
  resolveAnchorBlock,
} from '../../src/features/editor/anchorRecovery';
import {
  MARKDOWN_PARSE_CACHE_LIMIT,
  clearMarkdownCache,
  markdownCacheSize,
  parseMarkdownCached,
} from '../../src/features/editor/markdownCache';
import { monoFontFamily } from '../../src/features/editor/documentPresentation';

const media = (id: string, width?: number) =>
  width === undefined ? `![margen](adjunto://${id})` : `![margen](adjunto://${id}?w=${width})`;

describe('editorFlow.buildFlow', () => {
  test('documento vacío o solo espacios no produce bloques', () => {
    expect(buildFlow('')).toEqual([]);
    expect(buildFlow('   \n\t\r\n  ')).toEqual([]);
  });

  test('párrafos en orden con ordinal estable y contenido exacto', () => {
    const source = 'Uno\n\ndos\n\nTres';
    const flow = buildFlow(source);
    expect(flow.map(block => block.key)).toEqual(['t:0', 't:1', 't:2']);
    expect(flow.map(block => block.kind)).toEqual(['text', 'text', 'text']);
    expect(flow.map(block => block.markdown)).toEqual(['Uno', 'dos', 'Tres']);
    for (const block of flow) {
      expect(block.start).toBeGreaterThanOrEqual(0);
      expect(block.end).toBeGreaterThan(block.start);
      expect(block.markdown).toBe(source.slice(block.start, block.end));
    }
    expect(flow[0].start).toBe(0);
    expect(flow[2].end).toBe(source.length);
  });

  test('crecer un párrafo anterior no cambia claves ni texto posterior', () => {
    const before = buildFlow('Uno\n\nDos');
    const after = buildFlow('Uno con mucho más texto agregado\n\nDos');
    expect(before.map(block => block.key)).toEqual(['t:0', 't:1']);
    expect(after.map(block => block.key)).toEqual(['t:0', 't:1']);
    expect(after[1].markdown).toBe('Dos');
    expect(after[1].start).toBeGreaterThan(before[1].start);
    expect(after[1].end - after[1].start).toBe(before[1].end - before[1].start);
  });

  test('conserva offsets UTF-16 con emojis y saltos CRLF', () => {
    const source = '😀 primera\r\n\r\n🌎 segunda';
    const flow = buildFlow(source);
    expect(flow.map(block => block.markdown)).toEqual(['😀 primera', '🌎 segunda']);
    expect(flow[0]).toMatchObject({ start: 0, end: 10 });
    expect(flow[1].start).toBe(source.indexOf('🌎'));
    expect(flow[1].end).toBe(source.length);
    expect(source.slice(flow[1].start, flow[1].end)).toBe('🌎 segunda');
    // El emoji inicial ocupa dos unidades UTF-16 y el hueco con CRLF conserva sus 4 code units.
    expect(flow[0].end - flow[0].start).toBe('😀 primera'.length);
    expect(flow[1].start - flow[0].end).toBe(4);
  });

  test('bloques de texto multilínea sin línea en blanco permanecen juntos', () => {
    const flow = buildFlow('A\nB\n\nC');
    expect(flow.map(block => block.key)).toEqual(['t:0', 't:1']);
    expect(flow[0].markdown).toBe('A\nB');
    expect(flow[1].markdown).toBe('C');
  });

  test('medios usan identidad con ocurrencia y conservan widthScale', () => {
    const source = `${media('img', 0.75)}\n\n${media('img')}\n\n${media('otra', 1)}`;
    const flow = buildFlow(source);
    expect(flow.map(block => block.key)).toEqual(['m:img:0', 'm:img:1', 'm:otra:0']);
    expect(flow.map(block => block.kind)).toEqual(['media', 'media', 'media']);
    expect(flow.map(block => block.attachmentId)).toEqual(['img', 'img', 'otra']);
    expect(flow.map(block => block.widthScale)).toEqual([0.75, 1, 1]);
    expect(flow.every(block => block.markdown === undefined)).toBe(true);
    for (const block of flow) {
      expect(source.slice(block.start, block.end).trimEnd()).toContain(`adjunto://${block.attachmentId}`);
    }
  });

  test('claves de medio sobreviven al desplazamiento del contenido previo', () => {
    const source = `A\n\n${media('img')}\n\nB\n\n${media('img')}`;
    const grown = `A mucho más largo\n\n${media('img')}\n\nB\n\n${media('img')}`;
    expect(buildFlow(source).map(block => block.key)).toEqual(['t:0', 'm:img:0', 't:1', 'm:img:1']);
    expect(buildFlow(grown).map(block => block.key)).toEqual(['t:0', 'm:img:0', 't:1', 'm:img:1']);
  });

  test('texto alrededor de medios conserva offsets y espacios de separación se omiten', () => {
    const token = media('a');
    const source = `Antes\n\n${token}\n\n   \n\nDespués`;
    const flow = buildFlow(source);
    expect(flow.map(block => block.kind)).toEqual(['text', 'media', 'text']);
    expect(flow.map(block => block.key)).toEqual(['t:0', 'm:a:0', 't:1']);
    expect(flow[0].markdown).toBe('Antes');
    expect(flow[2].markdown).toBe('Después');
    expect(source.slice(flow[2].start, flow[2].end)).toBe('Después');
    expect(source.slice(flow[1].start, flow[1].end).trimEnd()).toBe(token);
  });

  test('medios adyacentes sin líneas en blanco no generan bloques de texto vacíos', () => {
    const token = media('a');
    const source = `${token}\n${token}`;
    const flow = buildFlow(source);
    expect(flow.map(block => block.kind)).toEqual(['media', 'media']);
    expect(flow.map(block => block.key)).toEqual(['m:a:0', 'm:a:1']);
    expect(flow[0].end).toBe(flow[1].start);
  });

  test('un token de medio dentro de un bloque de código es texto literal', () => {
    const source = '```\n![margen](adjunto://a)\n\ncode\n```';
    const flow = buildFlow(source);
    expect(flow).toHaveLength(1);
    expect(flow[0]).toMatchObject({ key: 't:0', kind: 'text', start: 0, end: source.length });
    expect(flow[0].markdown).toBe(source);
  });

  test('las claves de todo el flujo son únicas y los bloques no se solapan', () => {
    const source = `Uno\n\n${media('x')}\n\nDos\n\nTres\n\n${media('x')}\n\nCuatro`;
    const flow = buildFlow(source);
    expect(new Set(flow.map(block => block.key)).size).toBe(flow.length);
    for (let i = 1; i < flow.length; i += 1) {
      expect(flow[i].start).toBeGreaterThanOrEqual(flow[i - 1].end);
    }
  });
});

describe('anchorRecovery.anchorsForRange', () => {
  test('recorta rangos negativos, fuera de rango o invertidos', () => {
    const source = 'Hola';
    expect(anchorsForRange(source, { start: -5, end: 2 })).toEqual({ prefix: '', suffix: 'la' });
    expect(anchorsForRange(source, { start: 2, end: -5 })).toEqual({ prefix: '', suffix: 'la' });
    expect(anchorsForRange(source, { start: 3, end: 99 })).toEqual({ prefix: 'Hol', suffix: '' });
    expect(anchorsForRange(source, { start: 10, end: 20 })).toEqual({ prefix: 'Hola', suffix: '' });
    expect(anchorsForRange(source, { start: 1, end: 3 })).toEqual({ prefix: 'H', suffix: 'a' });
  });

  test('los anclajes usan índices UTF-16 y conservan emojis completos', () => {
    const source = '😀abc🌎';
    const anchors = anchorsForRange(source, { start: 2, end: 5 });
    expect(anchors).toEqual({ prefix: '😀', suffix: '🌎' });
    expect(anchors.prefix.length).toBe(2);
    expect(anchors.suffix.length).toBe(2);
  });

  test('rango vacío en medio del documento genera prefijo y sufijo contiguos', () => {
    const source = 'abc';
    expect(anchorsForRange(source, { start: 1, end: 1 })).toEqual({ prefix: 'a', suffix: 'bc' });
    expect(anchorsForRange('', { start: 0, end: 0 })).toEqual({ prefix: '', suffix: '' });
  });
});

describe('anchorRecovery.editableTextRanges', () => {
  test('separa párrafos por líneas en blanco con LF y CRLF', () => {
    expect(editableTextRanges('Uno\n\nDos\n\nTres')).toEqual([
      { start: 0, end: 3 },
      { start: 5, end: 8 },
      { start: 10, end: 14 },
    ]);
    expect(editableTextRanges('Uno\r\n\r\nDos')).toEqual([
      { start: 0, end: 3 },
      { start: 7, end: 10 },
    ]);
  });

  test('documento vacío y documento solo con espacios mantienen un bloque de respaldo', () => {
    expect(editableTextRanges('')).toEqual([{ start: 0, end: 0 }]);
    expect(editableTextRanges('   ')).toEqual([{ start: 0, end: 3 }]);
  });

  test('excluye tokens de medio aislados y conserva los párrafos vecinos', () => {
    const token = media('a');
    expect(editableTextRanges(token)).toEqual([]);
    const source = `Uno\n\n${token}\n\nDos`;
    expect(editableTextRanges(source)).toEqual([
      { start: 0, end: 3 },
      { start: source.indexOf('Dos'), end: source.length },
    ]);
  });

  test('múltiples medios seguidos no producen rangos de texto', () => {
    const source = `${media('a')}\n\n${media('b')}`;
    expect(editableTextRanges(source)).toEqual([]);
  });

  test('excluye medios adyacentes a texto sin línea en blanco', () => {
    const token = media('a');
    const interleaved = `Antes\n${token}\nDespués`;
    expect(editableTextRanges(interleaved)).toEqual([
      { start: 0, end: 5 },
      { start: interleaved.indexOf('Después'), end: interleaved.length },
    ]);
    expect(editableTextRanges(`Uno\n${token}`)).toEqual([{ start: 0, end: 3 }]);
    const after = `${token}\nDos`;
    expect(editableTextRanges(after)).toEqual([
      { start: after.indexOf('Dos'), end: after.length },
    ]);
    expect(editableTextRanges(`Antes\n${token}\n`)).toEqual([{ start: 0, end: 5 }]);
    expect(editableTextRanges(`   \n${token}\n   `)).toEqual([]);
    const block = blockRangeAt(interleaved, { start: 2, end: 2 });
    expect(block).toEqual({ start: 0, end: 5 });
    expect(interleaved.slice(block!.start, block!.end)).toBe('Antes');
  });

  test('un bloque de código con líneas en blanco sigue siendo editable y literal', () => {
    const fenced = '```\n![margen](adjunto://a)\n\ncode\n```';
    expect(editableTextRanges(fenced)).toEqual([{ start: 0, end: fenced.length }]);
  });
});

describe('anchorRecovery.blockRangeAt', () => {
  const source = 'A\n\nB\n\nC';

  test('selección dentro de cada bloque devuelve ese bloque', () => {
    expect(blockRangeAt(source, { start: 0, end: 0 })).toEqual({ start: 0, end: 1 });
    expect(blockRangeAt(source, { start: 1, end: 1 })).toEqual({ start: 0, end: 1 });
    expect(blockRangeAt(source, { start: 3, end: 3 })).toEqual({ start: 3, end: 4 });
    expect(blockRangeAt(source, { start: 6, end: 6 })).toEqual({ start: 6, end: 7 });
  });

  test('selección en huecos elige el bloque más cercano y los empates conservan el primero', () => {
    expect(blockRangeAt(source, { start: 2, end: 2 })).toEqual({ start: 0, end: 1 });
    expect(blockRangeAt(source, { start: 5, end: 5 })).toEqual({ start: 3, end: 4 });
  });

  test('selección fuera de rango o invertida se recorta', () => {
    expect(blockRangeAt(source, { start: 99, end: 99 })).toEqual({ start: 6, end: 7 });
    expect(blockRangeAt(source, { start: -10, end: -10 })).toEqual({ start: 0, end: 1 });
    expect(blockRangeAt(source, { start: 4, end: 0 })).toEqual({ start: 0, end: 1 });
  });

  test('documento vacío devuelve bloque vacío; solo medios devuelve null', () => {
    expect(blockRangeAt('', { start: 0, end: 0 })).toEqual({ start: 0, end: 0 });
    expect(blockRangeAt(media('a'), { start: 0, end: 0 })).toBeNull();
  });

  test('selección dentro de un bloque de código devuelve el bloque completo', () => {
    const fenced = '```\nuno\n\ndos\n```';
    const caret = fenced.indexOf('dos');
    expect(blockRangeAt(fenced, { start: caret, end: caret })).toEqual({ start: 0, end: fenced.length });
  });
});

describe('anchorRecovery.resolveAnchorBlock', () => {
  test('anclajes nulos no resuelven nada aunque haya selección', () => {
    expect(resolveAnchorBlock('Hola', null, { start: 0, end: 4 })).toBeNull();
    expect(resolveAnchorBlock('Hola', null)).toBeNull();
  });

  test('anclajes válidos resuelven directo sin recuperación y conservan identidad', () => {
    const anchors = { prefix: 'Hola ', suffix: '' };
    const result = resolveAnchorBlock('Hola mundo', anchors, { start: 0, end: 0 });
    expect(result).toEqual({ range: { start: 5, end: 10 }, anchors, recovered: false });
    expect(result?.anchors).toBe(anchors);
  });

  test('anclajes contiguos pueden describir un bloque vacío', () => {
    const anchors = { prefix: 'A', suffix: 'B' };
    expect(resolveAnchorBlock('AB', anchors)).toEqual({ range: { start: 1, end: 1 }, anchors, recovered: false });
  });

  test('texto repetido: los anclajes válidos apuntan al bloque correcto', () => {
    const source = 'Mismo\n\nMismo';
    const anchors = anchorsForRange(source, { start: 7, end: 12 });
    expect(anchors).toEqual({ prefix: 'Mismo\n\n', suffix: '' });
    const result = resolveAnchorBlock(source, anchors, { start: 0, end: 0 });
    expect(result).toEqual({ range: { start: 7, end: 12 }, anchors, recovered: false });
    expect(source.slice(result!.range.start, result!.range.end)).toBe('Mismo');
  });

  test('texto repetido: al editar un bloque previo se recupera el bloque de la selección', () => {
    const before = 'Mismo\n\nMismo';
    const anchors = anchorsForRange(before, { start: 7, end: 12 });
    const after = 'Otro\n\nMismo\n\nMismo';
    const lastStart = after.lastIndexOf('Mismo');
    const caret = lastStart + 2;
    const result = resolveAnchorBlock(after, anchors, { start: caret, end: caret });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start: lastStart, end: lastStart + 5 });
    expect(after.slice(result!.range.start, result!.range.end)).toBe('Mismo');
    expect(result?.anchors).toEqual(anchorsForRange(after, result!.range));
  });

  test('texto repetido con párrafos idénticos en el medio recupera solo el bloque activo', () => {
    const before = 'Repite\n\nRepite\n\nFin';
    const secondStart = before.indexOf('Repite', 1);
    const anchors = anchorsForRange(before, { start: secondStart, end: secondStart + 6 });
    const after = 'Repite más\n\nRepite\n\nFin';
    const newSecond = after.indexOf('Repite', 1);
    const caret = newSecond + 3;
    const result = resolveAnchorBlock(after, anchors, { start: caret, end: caret });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start: newSecond, end: newSecond + 6 });
    expect(after.slice(result!.range.start, result!.range.end)).toBe('Repite');
  });

  test('cambio en el sufijo invalida el anclaje y recupera desde la selección', () => {
    const before = 'Uno\n\nDos';
    const anchors = anchorsForRange(before, { start: 0, end: 3 });
    expect(anchors).toEqual({ prefix: '', suffix: '\n\nDos' });
    const after = 'Uno\n\nDos más';
    const result = resolveAnchorBlock(after, anchors, { start: 1, end: 1 });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start: 0, end: 3 });
    expect(result?.anchors).toEqual({ prefix: '', suffix: '\n\nDos más' });
  });

  test('emojis y offsets UTF-16 se preservan al recuperar', () => {
    const before = '😀 uno\n\n🌎 dos';
    const targetStart = before.indexOf('🌎');
    expect(targetStart).toBe(8);
    const anchors = anchorsForRange(before, { start: targetStart, end: before.length });
    const after = '😀😀 uno\n\n🌎 dos';
    const start = after.indexOf('🌎');
    const caret = start + 3;
    const result = resolveAnchorBlock(after, anchors, { start: caret, end: caret });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start, end: after.length });
    expect(after.slice(result!.range.start, result!.range.end)).toBe('🌎 dos');
    expect(result!.range.start - targetStart).toBe(2);
    // Un cursor UTF-16 que cae entre los dos code units del emoji no parte el bloque.
    const mid = resolveAnchorBlock(after, anchors, { start: start + 1, end: start + 1 });
    expect(mid?.range).toEqual({ start, end: after.length });
  });

  test('bloque con emoji recuperado desde selección en el hueco y dentro del párrafo', () => {
    const source = '🌎 línea\n\nfin 🌎';
    const anchors = { prefix: 'inexistente', suffix: '' };
    // En el hueco ambos bloques están a distancia 1: el empate conserva el primero.
    const gapCaret = source.indexOf('\n\n') + 1;
    const fromGap = resolveAnchorBlock(source, anchors, { start: gapCaret, end: gapCaret });
    expect(fromGap?.recovered).toBe(true);
    expect(fromGap?.range).toEqual({ start: 0, end: source.indexOf('\n\n') });
    expect(source.slice(fromGap!.range.start, fromGap!.range.end)).toBe('🌎 línea');
    // Dentro del segundo párrafo recupera el bloque que incluye el emoji final.
    const inside = source.indexOf('fin') + 1;
    const fromSecond = resolveAnchorBlock(source, anchors, { start: inside, end: inside });
    expect(fromSecond?.recovered).toBe(true);
    expect(fromSecond?.range).toEqual({ start: source.indexOf('fin'), end: source.length });
    expect(source.slice(fromSecond!.range.start, fromSecond!.range.end)).toBe('fin 🌎');
  });

  test('insertar texto en un borde del bloque anclado marca recuperación y no lo traga', () => {
    const before = 'Uno\n\nDos';
    const anchors = anchorsForRange(before, { start: 5, end: 8 });
    const after = 'Uno\n\nNuevo\n\nDos';
    const start = after.indexOf('Dos');
    const result = resolveAnchorBlock(after, anchors, { start: start + 1, end: start + 1 });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start, end: after.length });
    expect(after.slice(result!.range.start, result!.range.end)).toBe('Dos');
    expect(result?.anchors).toEqual(anchorsForRange(after, result!.range));
  });

  test('insertar un medio en un borde del bloque anclado no deja el medio dentro del rango editable', () => {
    const before = 'Uno\n\nDos';
    const anchors = anchorsForRange(before, { start: 5, end: 8 });
    const token = media('a');
    const after = `Uno\n\n${token}\n\nDos`;
    const start = after.indexOf('Dos');
    const result = resolveAnchorBlock(after, anchors, { start: start + 1, end: start + 1 });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start, end: after.length });
    expect(after.slice(result!.range.start, result!.range.end)).toBe('Dos');

    // Insertar al final del bloque tampoco captura el medio nuevo.
    const atEnd = `Uno\n\nDos\n\n${token}`;
    const endResult = resolveAnchorBlock(atEnd, anchors, { start: 6, end: 6 });
    expect(endResult?.recovered).toBe(true);
    expect(endResult?.range).toEqual({ start: 5, end: 8 });
    expect(atEnd.slice(endResult!.range.start, endResult!.range.end)).toBe('Dos');
  });

  test('insertar contenido al inicio del primer bloque no lo fusiona con el bloque siguiente', () => {
    const before = 'Primero\n\nSegundo';
    const anchors = anchorsForRange(before, { start: 0, end: 7 });
    const after = 'Nuevo\n\nPrimero\n\nSegundo';
    const start = after.indexOf('Primero');
    const result = resolveAnchorBlock(after, anchors, { start: start + 2, end: start + 2 });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start, end: start + 7 });
    expect(after.slice(result!.range.start, result!.range.end)).toBe('Primero');
  });

  test('un cambio dentro del bloque anclado sigue resolviendo directo', () => {
    const before = 'Uno\n\nDos';
    const anchors = anchorsForRange(before, { start: 5, end: 8 });
    const after = 'Uno\n\nD';
    const result = resolveAnchorBlock(after, anchors, { start: 6, end: 6 });
    expect(result?.recovered).toBe(false);
    expect(result?.range).toEqual({ start: 5, end: 6 });
  });

  test('sin selección los anclajes inválidos devuelven null', () => {
    expect(resolveAnchorBlock('Otro', { prefix: 'Uno', suffix: '' }, null)).toBeNull();
    expect(resolveAnchorBlock('Otro', { prefix: 'Uno', suffix: '' }, undefined)).toBeNull();
  });

  test('si el documento es más corto que los anclajes recupera el único bloque', () => {
    const result = resolveAnchorBlock('AB', { prefix: 'ABC', suffix: 'D' }, { start: 0, end: 2 });
    expect(result).toEqual({
      range: { start: 0, end: 2 },
      anchors: { prefix: '', suffix: '' },
      recovered: true,
    });
  });

  test('documento vacío: anclajes vacíos resuelven directo y anclajes ajenos recuperan bloque vacío', () => {
    const emptyAnchors = { prefix: '', suffix: '' };
    expect(resolveAnchorBlock('', emptyAnchors, { start: 0, end: 0 })).toEqual({
      range: { start: 0, end: 0 },
      anchors: emptyAnchors,
      recovered: false,
    });
    expect(resolveAnchorBlock('', { prefix: 'antes', suffix: 'después' }, { start: 0, end: 0 })).toEqual({
      range: { start: 0, end: 0 },
      anchors: { prefix: '', suffix: '' },
      recovered: true,
    });
    // Selección fuera de rango en documento vacío se recorta a 0.
    expect(resolveAnchorBlock('', { prefix: 'x', suffix: 'y' }, { start: 99, end: -5 })).toEqual({
      range: { start: 0, end: 0 },
      anchors: { prefix: '', suffix: '' },
      recovered: true,
    });
  });

  test('documento sin bloques de texto editables no recupera nada', () => {
    expect(resolveAnchorBlock(media('a'), { prefix: 'x', suffix: 'y' }, { start: 3, end: 3 })).toBeNull();
  });
});

describe('tipografía monoespaciada compartida', () => {
  test('usa Menlo en iOS y monospace en Android y el resto', () => {
    expect(monoFontFamily('ios')).toBe('Menlo');
    expect(monoFontFamily('android')).toBe('monospace');
    expect(monoFontFamily('web')).toBe('monospace');
    expect(monoFontFamily('windows')).toBe('monospace');
  });
});

describe('markdownCache LRU acotada', () => {
  beforeEach(() => clearMarkdownCache());
  afterEach(() => clearMarkdownCache());

  test('el límite documentado es 200 y limpiar reinicia el tamaño', () => {
    expect(MARKDOWN_PARSE_CACHE_LIMIT).toBe(200);
    expect(markdownCacheSize()).toBe(0);
    parseMarkdownCached('# Uno');
    expect(markdownCacheSize()).toBe(1);
    clearMarkdownCache();
    expect(markdownCacheSize()).toBe(0);
  });

  test('reutiliza la misma referencia para el mismo Markdown y separa claves distintas', () => {
    const first = parseMarkdownCached('# Uno');
    const other = parseMarkdownCached('# Dos');
    expect(parseMarkdownCached('# Uno')).toBe(first);
    expect(parseMarkdownCached('# Dos')).toBe(other);
    expect(markdownCacheSize()).toBe(2);
    expect(Array.isArray(first)).toBe(true);
    expect(first.length).toBeGreaterThan(0);
  });

  test('un acierto refresca la recencia y evita desalojar la entrada tocada', () => {
    const a = parseMarkdownCached('# a');
    const b = parseMarkdownCached('# b');
    expect(parseMarkdownCached('# a')).toBe(a);
    for (let i = 0; i < MARKDOWN_PARSE_CACHE_LIMIT - 2; i += 1) parseMarkdownCached(`relleno ${i}`);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
    // a fue tocado; al insertar una entrada nueva debe desalojarse b (el más antiguo).
    parseMarkdownCached('nuevo');
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
    expect(parseMarkdownCached('# a')).toBe(a);
    expect(parseMarkdownCached('# b')).not.toBe(b);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
  });

  test('con la caché llena el siguiente insert evicta exactamente al más antiguo', () => {
    const first = parseMarkdownCached('primero');
    const second = parseMarkdownCached('nota 1');
    for (let i = 2; i < MARKDOWN_PARSE_CACHE_LIMIT; i += 1) parseMarkdownCached(`nota ${i}`);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
    // Tocar primero lo vuelve el más reciente; el segundo queda como más antiguo.
    expect(parseMarkdownCached('primero')).toBe(first);
    parseMarkdownCached('extra');
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
    expect(parseMarkdownCached('primero')).toBe(first);
    expect(parseMarkdownCached('nota 1')).not.toBe(second);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
  });

  test('el tamaño nunca supera el límite tras muchas inserciones', () => {
    for (let i = 0; i < MARKDOWN_PARSE_CACHE_LIMIT * 2 + 25; i += 1) parseMarkdownCached(`v ${i}`);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
    const latest = parseMarkdownCached('último');
    expect(parseMarkdownCached('último')).toBe(latest);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
  });

  test('clear invalida las referencias previas y vuelve a parsear contenido idéntico', () => {
    const source = '```js\nconst x = 1;\n```\n\n**hola**';
    const parsed = parseMarkdownCached(source);
    expect(markdownCacheSize()).toBe(1);
    clearMarkdownCache();
    expect(markdownCacheSize()).toBe(0);
    const fresh = parseMarkdownCached(source);
    expect(fresh).not.toBe(parsed);
    expect(fresh).toEqual(parsed);
    expect(markdownCacheSize()).toBe(1);
  });

  test('el Markdown vacío se cachea como una entrada válida', () => {
    const empty = parseMarkdownCached('');
    expect(parseMarkdownCached('')).toBe(empty);
    expect(markdownCacheSize()).toBe(1);
    expect(Array.isArray(empty)).toBe(true);
  });
});
