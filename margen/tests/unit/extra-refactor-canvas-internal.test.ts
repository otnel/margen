import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_NOTE_WIDTH,
  DETAIL_ENTRY_ZOOM,
  DETAIL_MIN_ZOOM,
  LOCATED_HIGHLIGHT_MS,
  MAX_RENDERED_NODES,
  MOVE_STEP,
} from '../../src/features/canvas/screen/constants';
import { MAX_ZOOM, MIN_ZOOM } from '../../src/features/canvas/layout';
import { stableDetailLevel } from '../../src/features/canvas/spatial';
import { composeNote } from '../../src/features/canvas/composition';
import {
  mapAttachment,
  mapEdge,
  mapGraphNote,
  mapNote,
  mapSuggestion,
  mapWorkspace,
  nowIso,
  sketchGeometryParams,
  type AttachmentRow,
  type EdgeRow,
  type GraphNoteRow,
  type NoteRow,
  type SuggestionRow,
  type WorkspaceRow,
} from '../../src/infrastructure/db/repositories/internal';
import type { GeometryElement } from '../../src/domain/types';

const AT = '2024-06-01T12:00:00.000Z';

const noteRow = (): NoteRow => ({
  id: 'n1',
  workspace_id: 'w1',
  body_format: 'markdown',
  body: '# Hola 🌎',
  preview: 'Hola 🌎',
  revision: 3,
  created_at: AT,
  updated_at: '2024-06-02T00:00:00.000Z',
  deleted_at: null,
});

describe('canvas/screen/constants', () => {
  test('mantiene los valores base de movimiento, ancho, detalle y presupuesto', () => {
    expect(MOVE_STEP).toBe(24);
    // Design Excellence: ancho de prosa editorial (272 u).
    expect(DEFAULT_NOTE_WIDTH).toBe(272);
    expect(DETAIL_MIN_ZOOM).toBe(0.68);
    expect(DETAIL_ENTRY_ZOOM).toBe(0.72);
    expect(MAX_RENDERED_NODES).toBe(140);
    expect(LOCATED_HIGHLIGHT_MS).toBe(1800);
  });

  test('las constantes de detalle son coherentes con los umbrales de zoom del lienzo', () => {
    expect(DETAIL_MIN_ZOOM).toBeGreaterThan(MIN_ZOOM);
    expect(DETAIL_ENTRY_ZOOM).toBeLessThan(MAX_ZOOM);
    expect(DETAIL_ENTRY_ZOOM).toBeGreaterThan(DETAIL_MIN_ZOOM);
    // Entrar a 0.72 garantiza nivel detalle desde resumen o compacto.
    expect(stableDetailLevel(DETAIL_ENTRY_ZOOM, 'overview')).toBe('detail');
    expect(stableDetailLevel(DETAIL_ENTRY_ZOOM, 'compact')).toBe('detail');
    // En 0.68 la histéresis conserva detalle si ya se estaba en detalle.
    expect(stableDetailLevel(DETAIL_MIN_ZOOM, 'detail')).toBe('detail');
  });

  test('los valores numéricos son positivos y el paso respeta la retícula base de 4', () => {
    expect(Number.isInteger(MAX_RENDERED_NODES)).toBe(true);
    expect(MAX_RENDERED_NODES).toBeGreaterThan(0);
    expect(Number.isInteger(MOVE_STEP)).toBe(true);
    expect(MOVE_STEP % 4).toBe(0);
    expect(DEFAULT_NOTE_WIDTH).toBeGreaterThan(0);
    expect(LOCATED_HIGHLIGHT_MS).toBeGreaterThan(0);
  });

  test('el ancho de nota nueva coincide con la composición de prosa', () => {
    const comp = composeNote({
      body: 'Una idea con extracto\n\nOtra línea que forma parte del resumen de la nota y añade contexto suficiente para la vista.',
      attachmentCount: 0,
      imageUri: null,
      hasSketch: false,
      sketchAttachmentId: null,
    });
    expect(comp.kind).toBe('prose');
    expect(comp.width).toBe(DEFAULT_NOTE_WIDTH);
  });
});

describe('repositories/internal nowIso y mappers', () => {
  test('nowIso devuelve una marca ISO-8601 UTC válida y actual', () => {
    const before = Date.now();
    const iso = nowIso();
    const after = Date.now();
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const time = Date.parse(iso);
    expect(Number.isNaN(time)).toBe(false);
    expect(time).toBeGreaterThanOrEqual(before);
    expect(time).toBeLessThanOrEqual(after);
  });

  test('mapWorkspace ignora las columnas de cámara y no muta la fila', () => {
    const row: WorkspaceRow = {
      id: 'w1',
      name: 'Espacio 🌎',
      created_at: AT,
      updated_at: '2024-06-03T00:00:00.000Z',
      camera_x: 12.5,
      camera_y: -4,
      camera_z: 0.75,
    };
    const snapshot = JSON.stringify(row);
    const mapped = mapWorkspace(row);
    expect(mapped).toEqual({
      id: 'w1',
      name: 'Espacio 🌎',
      createdAt: AT,
      updatedAt: '2024-06-03T00:00:00.000Z',
    });
    expect(Object.keys(mapped).sort()).toEqual(['createdAt', 'id', 'name', 'updatedAt']);
    expect(JSON.stringify(row)).toBe(snapshot);
    expect(mapWorkspace({ ...row, name: '' }).name).toBe('');
  });

  test('mapNote normaliza bodyFormat, ignora deleted_at y conserva revisión 0', () => {
    const row: NoteRow = {
      ...noteRow(),
      body_format: 'html-legado',
      body: '',
      preview: '',
      revision: 0,
      deleted_at: AT,
    };
    expect(mapNote(row)).toEqual({
      id: 'n1',
      workspaceId: 'w1',
      bodyFormat: 'markdown',
      body: '',
      preview: '',
      revision: 0,
      createdAt: AT,
      updatedAt: '2024-06-02T00:00:00.000Z',
    });
    expect(mapNote(row)).not.toHaveProperty('deletedAt');
    expect(mapNote(noteRow()).body).toBe('# Hola 🌎');
  });

  test('mapGraphNote deriva placement y hasSketch desde sketch_count', () => {
    const row: GraphNoteRow = {
      ...noteRow(),
      x: -12.5,
      y: 40.25,
      width: 208.75,
      height: 104.5,
      attachment_count: 2,
      image_uri: '',
      sketch_count: 2,
      sketch_attachment_id: 'sk1',
      sketch_updated_at: AT,
    };
    const snapshot = JSON.stringify(row);
    const mapped = mapGraphNote(row);
    expect(mapped).toMatchObject({
      id: 'n1',
      workspaceId: 'w1',
      bodyFormat: 'markdown',
      attachmentCount: 2,
      imageUri: '',
      hasSketch: true,
      sketchAttachmentId: 'sk1',
      sketchUpdatedAt: AT,
      placement: { noteId: 'n1', workspaceId: 'w1', x: -12.5, y: 40.25, width: 208.75, height: 104.5 },
    });
    expect(JSON.stringify(row)).toBe(snapshot);
    expect(mapGraphNote({ ...row, sketch_count: 0, sketch_attachment_id: null, sketch_updated_at: null })).toMatchObject({
      hasSketch: false,
      sketchAttachmentId: null,
      sketchUpdatedAt: null,
    });
    expect(mapGraphNote({ ...row, sketch_count: -1 }).hasSketch).toBe(false);
    expect(mapGraphNote({ ...row, sketch_count: 1 }).hasSketch).toBe(true);
  });

  test('mapEdge convierte directed solo con 1 y normaliza provenance de forma estricta', () => {
    const row: EdgeRow = {
      id: 'e1',
      workspace_id: 'w1',
      source_id: 'n1',
      target_id: 'n2',
      type: 'continuacion',
      directed: 1,
      provenance: 'sugerencia',
      dedup_key: 'd:n1:n2',
      created_at: AT,
    };
    const mapped = mapEdge(row);
    expect(mapped).toEqual({
      id: 'e1',
      workspaceId: 'w1',
      sourceId: 'n1',
      targetId: 'n2',
      type: 'continuacion',
      directed: true,
      provenance: 'sugerencia',
      createdAt: AT,
    });
    expect(Object.keys(mapped).sort()).toEqual([
      'createdAt', 'directed', 'id', 'provenance', 'sourceId', 'targetId', 'type', 'workspaceId',
    ]);
    for (const directed of [0, -1, 2]) {
      expect(mapEdge({ ...row, directed }).directed).toBe(false);
    }
    for (const provenance of ['manual', 'SUGERENCIA', 'desconocido', '']) {
      expect(mapEdge({ ...row, provenance }).provenance).toBe('manual');
    }
    expect(mapEdge({ ...row, type: 'manual-futuro' }).type as string).toBe('manual-futuro');
    expect(row.directed).toBe(1);
  });

  test('mapSuggestion conserva estado, revisiones, texto vacío y dirección', () => {
    const base: SuggestionRow = {
      id: 'sg1',
      workspace_id: 'w1',
      source_id: 'n1',
      target_id: 'n2',
      type: 'relacionada',
      directed: 0,
      reason: '',
      engine: '',
      source_revision: 0,
      target_revision: 12,
      status: 'pending',
      created_at: AT,
      updated_at: '2024-06-04T00:00:00.000Z',
    };
    expect(mapSuggestion(base)).toEqual({
      id: 'sg1',
      workspaceId: 'w1',
      sourceId: 'n1',
      targetId: 'n2',
      type: 'relacionada',
      directed: false,
      reason: '',
      engine: '',
      sourceRevision: 0,
      targetRevision: 12,
      status: 'pending',
      createdAt: AT,
      updatedAt: '2024-06-04T00:00:00.000Z',
    });
    for (const status of ['pending', 'accepted', 'rejected'] as const) {
      expect(mapSuggestion({ ...base, status }).status).toBe(status);
    }
    for (const directed of [0, -1, 2]) {
      expect(mapSuggestion({ ...base, directed }).directed).toBe(false);
    }
    expect(mapSuggestion({ ...base, directed: 1 }).directed).toBe(true);
  });

  test('mapAttachment conserva kind y documentState válidos sin mutar la fila', () => {
    const base: AttachmentRow = {
      id: 'a1',
      workspace_id: 'w1',
      note_id: 'n1',
      kind: 'file',
      name: 'nota.txt',
      mime: 'text/plain',
      size: 0,
      sha256: '',
      local_uri: 'attachments/nota.txt',
      document_state: 'active',
      alt_text: '',
      created_at: AT,
    };
    const snapshot = JSON.stringify(base);
    expect(mapAttachment(base)).toEqual({
      id: 'a1',
      workspaceId: 'w1',
      noteId: 'n1',
      kind: 'file',
      name: 'nota.txt',
      mime: 'text/plain',
      size: 0,
      sha256: '',
      localUri: 'attachments/nota.txt',
      documentState: 'active',
      altText: '',
      createdAt: AT,
    });
    expect(JSON.stringify(base)).toBe(snapshot);
    for (const kind of ['image', 'file', 'sketch'] as const) {
      expect(mapAttachment({ ...base, kind }).kind).toBe(kind);
    }
    for (const documentState of ['pending', 'active', 'detached'] as const) {
      expect(mapAttachment({ ...base, document_state: documentState }).documentState).toBe(documentState);
    }
  });

  test('sketchGeometryParams devuelve un objeto nuevo con las claves exactas de cada tipo', () => {
    const segment: GeometryElement = { id: 'g1', type: 'segment', x1: -1.5, y1: 0, x2: 2.25, y2: 3.5 };
    const segmentParams = sketchGeometryParams(segment);
    expect(segmentParams).toEqual({ x1: -1.5, y1: 0, x2: 2.25, y2: 3.5 });
    expect(Object.keys(segmentParams)).toEqual(['x1', 'y1', 'x2', 'y2']);
    expect(segmentParams).not.toBe(segment);
    segmentParams.x1 = 99;
    expect(sketchGeometryParams(segment).x1).toBe(-1.5);

    const circle: GeometryElement = { id: 'g2', type: 'circle', cx: 5.5, cy: -6.25, r: 7 };
    const circleParams = sketchGeometryParams(circle);
    expect(circleParams).toEqual({ cx: 5.5, cy: -6.25, r: 7 });
    expect(Object.keys(circleParams)).toEqual(['cx', 'cy', 'r']);

    const arc: GeometryElement = { id: 'g3', type: 'arc', cx: 8, cy: 9, r: 10, startRad: 0.5, sweepRad: -1.25 };
    const arcParams = sketchGeometryParams(arc);
    expect(arcParams).toEqual({ cx: 8, cy: 9, r: 10, startRad: 0.5, sweepRad: -1.25 });
    expect(Object.keys(arcParams)).toEqual(['cx', 'cy', 'r', 'startRad', 'sweepRad']);
  });
});
