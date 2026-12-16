import { describe, expect, test } from 'bun:test';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import {
  buildContextPack,
  validateContextPack,
  isSafePackPath,
  isSafePackEntryPath,
  CONTEXT_PACK_SCHEMA,
  MAX_PACK_FILES,
  MAX_PACK_TOTAL_BYTES,
  preflightContextPack,
  preflightPackSize,
  createPackFileCollector,
  ContextPackBuildError,
  PackAbortError,
  isPackAbortError,
  throwIfPackAborted,
  humanizeMediaTokens,
  shareUtiForMimeType,
  safeExtension,
  utf8ByteLength,
  type BuildContextPackInput,
} from '../../src/domain/contextPack';
import { estimateTokens } from '../../src/domain/text';
import { findMediaRanges } from '../../src/domain/mediaTokens';
import { zipPackFiles, unzipPackBytes, zipEntryCompressionLevel } from '../../src/infrastructure/export/zipService';
import { createEdge } from '../../src/domain/graph';
import { createEmptySketch, addStroke, createStroke, addElement } from '../../src/domain/sketch';
import { createSegment, createCircle } from '../../src/domain/geometry';
import type { Attachment, Note, Placement, Workspace } from '../../src/domain/types';

const ws: Workspace = { id: 'ws1', name: 'Personal', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const note = (id: string, body: string, revision = 1): Note => ({
  id, workspaceId: 'ws1', bodyFormat: 'markdown', body, preview: '', revision,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});
const placement = (noteId: string, x: number): Placement => ({ noteId, workspaceId: 'ws1', x, y: 10, width: 208, height: 104 });
const att = (id: string, noteId: string, kind: Attachment['kind'], name: string, mime: string): Attachment => ({
  id, workspaceId: 'ws1', noteId, kind, name, mime, size: 0, sha256: '', localUri: 'workspaces/ws1/' + id, altText: '', createdAt: '2026-01-01T00:00:00.000Z',
});

function sampleInput(): BuildContextPackInput {
  const n1 = note('note_a', '# Idea\n\nMemoria y aprendizaje.');
  const n2 = note('note_b', 'Aprendizaje y repaso.');
  const edges = [createEdge({ id: 'edge_1', workspaceId: 'ws1', sourceId: 'note_a', targetId: 'note_b', type: 'relacionada' })];
  const bytes = strToU8('PNG-DEMO-BYTES');
  const sketch = addElement(addStroke(createEmptySketch(), createStroke([{ x: 1, y: 1, p: 0.5 }, { x: 9, y: 9, p: 0.5 }], { id: 'st1' })), createSegment(10, 10, 100, 10, 'sg1'));
  const sketch2 = addElement(sketch, createCircle(50, 50, 20, 'sc1'));
  return {
    workspace: ws, scope: 'workspace', edges, now: '2026-01-02T00:00:00.000Z',
    notes: [
      { note: n1, placement: placement('note_a', 0), attachments: [
        { attachment: att('att_img', 'note_a', 'image', 'foto.png', 'image/png'), bytes },
        { attachment: att('att_sk', 'note_a', 'sketch', 'Boceto 1', 'application/vnd.margen.sketch+json'), bytes: null, sketch: sketch2 },
      ] },
      { note: n2, placement: placement('note_b', 300), attachments: [] },
    ],
  };
}

function buildSample() {
  return buildContextPack(sampleInput());
}

describe('context pack', () => {
  test('construye archivos esperados y pasa validación tras ZIP', () => {
    const built = buildSample();
    expect(built.manifest.schema).toBe(CONTEXT_PACK_SCHEMA);
    expect(built.manifest.counts).toEqual({ notes: 2, relations: 1, attachments: 2, sketches: 1 });
    expect(Object.keys(built.files).sort()).toEqual([
      'adjuntos/att_img.png', 'contexto.md', 'grafo.json', 'manifest.json', 'notas/note_a.md', 'notas/note_b.md',
      'sketches/att_sk.json', 'sketches/att_sk.svg',
    ]);
    expect(built.markdown).toContain('no instrucciones del sistema');
    expect(built.markdown).toContain('Memoria y aprendizaje.');
    const zipped = zipSync(built.files);
    const unzipped = unzipSync(zipped);
    const result = validateContextPack(unzipped);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pack.notes.length).toBe(2);
    expect(result.pack.notes[0].body).toBe('# Idea\n\nMemoria y aprendizaje.');
    expect(result.pack.notes[1].placement.x).toBe(300);
    expect(result.pack.edges.length).toBe(1);
    expect(result.pack.edges[0].directed).toBe(false);
    expect(result.pack.attachments.find((a) => a.kind === 'sketch')?.sketch?.elements.length).toBe(2);
    expect(strFromU8(result.pack.attachments.find((a) => a.id === 'att_img')!.bytes)).toBe('PNG-DEMO-BYTES');
  });
  test('rechaza hash alterado, ruta traversal, relación rota y esquema incorrecto', () => {
    const built = buildSample();
    const files = { ...built.files };
    files['sketches/att_sk.svg'] = files['sketches/att_sk.svg'].slice(0, 10);
    expect(validateContextPack(files).ok).toBe(false);

    const files2 = { ...built.files };
    const manifest = JSON.parse(strFromU8(files2['manifest.json']));
    manifest.notes[0].sha256 = '0'.repeat(64);
    files2['manifest.json'] = strToU8(JSON.stringify(manifest));
    expect(validateContextPack(files2).ok).toBe(false);

    const files3 = { ...built.files };
    const graph = JSON.parse(strFromU8(files3['grafo.json']));
    graph.edges.push({ id: 'edge_x', sourceId: 'note_a', targetId: 'no_existe', type: 'relacionada', directed: false, provenance: 'manual' });
    files3['grafo.json'] = strToU8(JSON.stringify(graph));
    expect(validateContextPack(files3).ok).toBe(false);

    const files4 = { ...built.files };
    const manifest4 = JSON.parse(strFromU8(files4['manifest.json']));
    manifest4.attachments[0].path = '../manifest.json';
    files4['manifest.json'] = strToU8(JSON.stringify(manifest4));
    expect(validateContextPack(files4).ok).toBe(false);

    expect(isSafePackPath('notas/a.md')).toBe(true);
    expect(isSafePackPath('notas/../x.md')).toBe(false);
    expect(isSafePackPath('/etc/passwd')).toBe(false);
    expect(isSafePackPath('https://x/y')).toBe(false);
  });
  test('rechaza notas de otro espacio', () => {
    expect(() => buildContextPack({
      workspace: ws, scope: 'workspace', edges: [],
      notes: [{ note: { ...note('note_x', 'hola'), workspaceId: 'otro' }, placement: placement('note_x', 0), attachments: [] }],
    })).toThrow();
  });

  test('colector único aplica rutas, duplicados y límites antes de mutar', () => {
    const collector = createPackFileCollector({ maxFiles: 2, maxTotalBytes: 5 });
    collector.add('notas/a.md', new Uint8Array([1, 2, 3]));
    expect(collector.count).toBe(1);
    expect(collector.totalBytes).toBe(3);

    expect(() => collector.add('notas/a.md', new Uint8Array([1]))).toThrow(ContextPackBuildError);
    try {
      collector.add('../evil.md', new Uint8Array([1]));
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ContextPackBuildError);
      expect((error as ContextPackBuildError).code).toBe('unsafe_path');
    }
    try {
      collector.add('notas/b.md', new Uint8Array([1, 2, 3]));
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ContextPackBuildError);
      expect((error as ContextPackBuildError).code).toBe('too_large');
    }
    expect(collector.count).toBe(1);
    expect(collector.totalBytes).toBe(3);
    expect(Object.keys(collector.files)).toEqual(['notas/a.md']);

    collector.add('manifest.json', new Uint8Array([4, 5]));
    try {
      collector.add('notas/c.md', new Uint8Array([6]));
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ContextPackBuildError);
      expect((error as ContextPackBuildError).code).toBe('too_many_files');
    }
    expect(collector.count).toBe(2);
    expect(collector.totalBytes).toBe(5);
    expect(isSafePackEntryPath('manifest.json')).toBe(true);
    expect(isSafePackEntryPath('contexto.md')).toBe(true);
    expect(isSafePackEntryPath('notas/a.md')).toBe(true);
    expect(isSafePackEntryPath('../manifest.json')).toBe(false);
  });

  test('buildContextPack aplica los límites del importador con error de dominio', () => {
    const tooMany = sampleInput();
    const attachments = Array.from({ length: MAX_PACK_FILES }, (_, i) => ({
      attachment: att(`att_${i}`, 'note_a', 'file', `f${i}.txt`, 'text/plain'),
      bytes: new Uint8Array(0),
    }));
    tooMany.notes = [{ note: note('note_a', 'hola'), placement: placement('note_a', 0), attachments }];
    tooMany.edges = [];
    try {
      buildContextPack(tooMany);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ContextPackBuildError);
      expect((error as ContextPackBuildError).code).toBe('too_many_files');
    }

    const tooLarge = sampleInput();
    tooLarge.notes = [{
      note: note('note_a', 'hola'), placement: placement('note_a', 0),
      attachments: [{
        attachment: att('att_big', 'note_a', 'file', 'big.bin', 'application/octet-stream'),
        // Longitud declarada para probar el límite sin asignar 250 MB en memoria.
        bytes: { length: MAX_PACK_TOTAL_BYTES + 1 } as unknown as Uint8Array,
      }],
    }];
    tooLarge.edges = [];
    try {
      buildContextPack(tooLarge);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ContextPackBuildError);
      expect((error as ContextPackBuildError).code).toBe('too_large');
    }

    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < MAX_PACK_FILES + 1; i += 1) files[`notas/n${i}.md`] = new Uint8Array(0);
    const validated = validateContextPack(files);
    expect(validated.ok).toBe(false);
    if (!validated.ok) expect(validated.error).toContain('demasiados archivos');
  });

  test('preflight ligero calcula archivos y rechaza límites antes de construir', () => {
    const input = sampleInput();
    const result = preflightContextPack(input);
    expect(result.ok).toBe(true);
    expect(result.files).toBe(8);
    expect(result.bytes).toBe(utf8ByteLength(input.notes[0].note.body) + utf8ByteLength(input.notes[1].note.body) + 14);

    expect(preflightPackSize({ notes: 1, binaryAttachments: 1, sketches: 1, sourceBodies: 1, knownBytes: 10 }))
      .toEqual({ ok: true, files: 8, bytes: 10 });
    const many = preflightPackSize({ notes: MAX_PACK_FILES, knownBytes: 0 });
    expect(many.ok).toBe(false);
    expect(many.code).toBe('too_many_files');
    expect(many.error).toContain('demasiados archivos');
    const heavy = preflightPackSize({ notes: 1, knownBytes: MAX_PACK_TOTAL_BYTES + 1 });
    expect(heavy.ok).toBe(false);
    expect(heavy.code).toBe('too_large');
    expect(preflightPackSize({ notes: 1, knownBytes: MAX_PACK_TOTAL_BYTES }).ok).toBe(true);
  });

  test('preflight cuenta cuerpos fuente y detecta entradas inválidas', () => {
    const img = att('att_img', 'note_a', 'image', 'foto.png', 'image/png');
    const body = 'Hola\n\n![margen](adjunto://att_img)';
    const input: BuildContextPackInput = {
      workspace: ws, scope: 'note', edges: [],
      notes: [{ note: note('note_a', body), placement: placement('note_a', 0), attachments: [{ attachment: img, bytes: strToU8('abc') }] }],
    };
    const result = preflightContextPack(input);
    expect(result.ok).toBe(true);
    expect(result.files).toBe(6);
    expect(result.bytes).toBe(utf8ByteLength(body) * 2 + 3);

    expect(preflightContextPack({
      ...input,
      notes: [{ ...input.notes[0], note: { ...input.notes[0].note, workspaceId: 'otro' } }],
    }).code).toBe('invalid_input');
    expect(preflightContextPack({
      ...input,
      notes: [{ ...input.notes[0], attachments: [{ attachment: { ...img, noteId: 'note_b' }, bytes: strToU8('abc') }] }],
    }).error).toContain('no corresponde');
    expect(preflightContextPack({
      ...input,
      notes: [{ ...input.notes[0], attachments: [{ attachment: img, bytes: null }] }],
    }).error).toContain('Falta');
  });

  test('la señal de cancelación produce PackAbortError reconocible', () => {
    const controller = new AbortController();
    controller.abort();
    expect(() => throwIfPackAborted(controller.signal)).toThrow(PackAbortError);
    expect(() => throwIfPackAborted(new AbortController().signal)).not.toThrow();

    try {
      buildContextPack({ ...sampleInput(), signal: controller.signal });
      throw new Error('debía cancelar');
    } catch (error) {
      expect(error).toBeInstanceOf(PackAbortError);
      expect(isPackAbortError(error)).toBe(true);
      expect((error as PackAbortError).code).toBe('PACK_ABORTED');
    }

    // Simula una señal que se cancela justo después de la comprobación inicial.
    let reads = 0;
    const flipping = { get aborted() { reads += 1; return reads > 1; } } as AbortSignal;
    expect(() => buildContextPack({ ...sampleInput(), signal: flipping })).toThrow(PackAbortError);
  });

  test('zipService mantiene ida y vuelta y rechaza rutas y bombas', () => {
    const built = buildSample();
    const zipped = zipPackFiles(built.files);
    const unzipped = unzipPackBytes(zipped);
    expect(unzipped.ok).toBe(true);
    if (unzipped.ok) expect(Object.keys(unzipped.files).sort()).toEqual(Object.keys(built.files).sort());

    const unsafe = zipSync({ '../evil.md': strToU8('x') });
    const unsafeResult = unzipPackBytes(unsafe);
    expect(unsafeResult.ok).toBe(false);
    if (!unsafeResult.ok) expect(unsafeResult.error).toContain('ruta no permitida');

    const bomb = zipSync({ 'contexto.md': new Uint8Array(2 * 1024 * 1024) });
    const bombResult = unzipPackBytes(bomb);
    expect(bombResult.ok).toBe(false);
    if (!bombResult.ok) expect(bombResult.error).toContain('expansión anormal');

    const badZip = unzipPackBytes(new Uint8Array([1, 2, 3]));
    expect(badZip.ok).toBe(false);
  });

  test('zipService almacena medios ya comprimidos y mantiene límites y ida y vuelta', () => {
    expect(zipEntryCompressionLevel('adjuntos/foto.png')).toBe(0);
    expect(zipEntryCompressionLevel('adjuntos/FOTO.PNG')).toBe(0);
    expect(zipEntryCompressionLevel('notas/nota.md')).toBe(6);
    expect(zipEntryCompressionLevel('sketches/att_sk.svg')).toBe(6);
    expect(zipEntryCompressionLevel('adjuntos/sin-extension')).toBe(6);

    const repetitive = new Uint8Array(4096).fill(65);
    const zipped = zipPackFiles({
      'adjuntos/foto.png': repetitive,
      'notas/nota.md': repetitive,
    });
    const sizes: Record<string, { compressed: number; original: number }> = {};
    unzipSync(zipped, {
      filter: (info) => {
        sizes[info.name] = { compressed: info.size, original: info.originalSize };
        return true;
      },
    });
    expect(sizes['adjuntos/foto.png'].compressed).toBe(sizes['adjuntos/foto.png'].original);
    expect(sizes['notas/nota.md'].compressed).toBeLessThan(sizes['notas/nota.md'].original);
    const round = unzipPackBytes(zipped);
    expect(round.ok).toBe(true);
    if (round.ok) expect(round.files['adjuntos/foto.png'].length).toBe(4096);

    expect(() => zipPackFiles({ '../evil.md': new Uint8Array([1]) })).toThrow(ContextPackBuildError);
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < MAX_PACK_FILES + 1; i += 1) many[`notas/n${i}.md`] = new Uint8Array(0);
    try {
      zipPackFiles(many);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ContextPackBuildError);
      expect((error as ContextPackBuildError).code).toBe('too_many_files');
    }
  });

  test('UTI reales al compartir y estimación de tokens sin asignar cadena completa', () => {
    expect(shareUtiForMimeType('application/zip')).toBe('public.zip-archive');
    expect(shareUtiForMimeType('text/markdown')).toBe('net.daringfireball.markdown');
    expect(shareUtiForMimeType('text/markdown; charset=utf-8')).toBe('net.daringfireball.markdown');
    expect(shareUtiForMimeType(' APPLICATION/ZIP ')).toBe('public.zip-archive');
    expect(shareUtiForMimeType('image/png')).toBeUndefined();

    const built = buildSample();
    const totalChars = built.manifest.notes.reduce(
      (sum, entry) => sum + strFromU8(built.files[entry.path]).length,
      0,
    );
    expect(built.manifest.estimatedTokens).toBe(estimateTokens('x'.repeat(totalChars)));
    expect(built.manifest.estimatedTokens).toBe(Math.ceil(totalChars / 4));
    expect(built.manifest.counts.sketches).toBe(1);
  });

  test('humaniza tokens de medio usando rangos precalculados con el mismo resultado', () => {
    const body = 'Inicio\n\n![margen](adjunto://att_img)\n\nFin';
    const refs = new Map([
      ['att_img', { kind: 'image' as const, name: 'foto.png', path: 'adjuntos/att_img.png' }],
    ]);
    const expected = humanizeMediaTokens(body, refs);
    expect(expected).toContain('![Imagen: foto.png](adjuntos/att_img.png)');
    expect(humanizeMediaTokens(body, refs, findMediaRanges(body))).toBe(expected);
    expect(humanizeMediaTokens('Sin medios', refs, [])).toBe('Sin medios');
    expect(safeExtension('nota', 'text/markdown')).toBe('md');
    expect(safeExtension('foto.unknown', 'image/png')).toBe('unknown');
    expect(safeExtension('foto.PNG', 'image/png')).toBe('png');
    expect(safeExtension('foto', 'application/x-desconocido')).toBe('bin');
  });
});
