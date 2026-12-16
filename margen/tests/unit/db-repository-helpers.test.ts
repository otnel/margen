import { describe, expect, test } from 'bun:test';
import {
  mapAttachment,
  mapEdge,
  mapGraphNote,
  mapNote,
  mapSuggestion,
  mapWorkspace,
  sketchGeometryParams,
  type AttachmentRow,
  type EdgeRow,
  type GraphNoteRow,
  type NoteRow,
  type SuggestionRow,
  type WorkspaceRow,
} from '../../src/infrastructure/db/repositories/internal';
import type { GeometryElement } from '../../src/domain/types';

const AT = '2024-01-01T00:00:00.000Z';

const workspaceRow: WorkspaceRow = {
  id: 'w1',
  name: 'Espacio',
  created_at: AT,
  updated_at: '2024-01-02T00:00:00.000Z',
  camera_x: 12.5,
  camera_y: -4,
  camera_z: 0.75,
};

const noteRow: NoteRow = {
  id: 'n1',
  workspace_id: 'w1',
  body_format: 'markdown',
  body: '# Hola',
  preview: 'Hola',
  revision: 7,
  created_at: AT,
  updated_at: '2024-01-03T00:00:00.000Z',
  deleted_at: null,
};

describe('mappers de repositories/internal', () => {
  test('mapWorkspace y mapNote convierten snake_case y fechas', () => {
    expect(mapWorkspace(workspaceRow)).toEqual({
      id: 'w1',
      name: 'Espacio',
      createdAt: AT,
      updatedAt: '2024-01-02T00:00:00.000Z',
    });
    expect(mapNote(noteRow)).toEqual({
      id: 'n1',
      workspaceId: 'w1',
      bodyFormat: 'markdown',
      body: '# Hola',
      preview: 'Hola',
      revision: 7,
      createdAt: AT,
      updatedAt: '2024-01-03T00:00:00.000Z',
    });
    // bodyFormat se normaliza a markdown aunque la fila traiga otro valor legado.
    expect(mapNote({ ...noteRow, body_format: 'legacy' }).bodyFormat).toBe('markdown');
    expect(mapNote({ ...noteRow, deleted_at: AT })).not.toHaveProperty('deletedAt');
  });

  test('mapGraphNote expone colocación, adjuntos y boceto', () => {
    const row: GraphNoteRow = {
      ...noteRow,
      x: 10,
      y: 20,
      width: 208,
      height: 104,
      attachment_count: 3,
      image_uri: 'imagen.png',
      sketch_count: 1,
      sketch_attachment_id: 'sk1',
      sketch_updated_at: '2024-01-04T00:00:00.000Z',
    };
    expect(mapGraphNote(row)).toEqual({
      id: 'n1',
      workspaceId: 'w1',
      bodyFormat: 'markdown',
      body: '# Hola',
      preview: 'Hola',
      revision: 7,
      createdAt: AT,
      updatedAt: '2024-01-03T00:00:00.000Z',
      placement: { noteId: 'n1', workspaceId: 'w1', x: 10, y: 20, width: 208, height: 104 },
      attachmentCount: 3,
      imageUri: 'imagen.png',
      hasSketch: true,
      sketchAttachmentId: 'sk1',
      sketchUpdatedAt: '2024-01-04T00:00:00.000Z',
    });

    const empty = mapGraphNote({
      ...row,
      attachment_count: 0,
      image_uri: null,
      sketch_count: 0,
      sketch_attachment_id: null,
      sketch_updated_at: null,
    });
    expect(empty.attachmentCount).toBe(0);
    expect(empty.imageUri).toBeNull();
    expect(empty.hasSketch).toBe(false);
    expect(empty.sketchAttachmentId).toBeNull();
    expect(empty.sketchUpdatedAt).toBeNull();
  });

  test('mapEdge convierte directed y normaliza provenance', () => {
    const base: EdgeRow = {
      id: 'e1',
      workspace_id: 'w1',
      source_id: 'n1',
      target_id: 'n2',
      type: 'dependencia',
      directed: 1,
      provenance: 'sugerencia',
      dedup_key: 'd:n1:n2',
      created_at: AT,
    };
    expect(mapEdge(base)).toEqual({
      id: 'e1',
      workspaceId: 'w1',
      sourceId: 'n1',
      targetId: 'n2',
      type: 'dependencia',
      directed: true,
      provenance: 'sugerencia',
      createdAt: AT,
    });
    expect(mapEdge({ ...base, directed: 0, provenance: 'manual' })).toMatchObject({
      directed: false,
      provenance: 'manual',
    });
    expect(mapEdge({ ...base, provenance: 'desconocido' }).provenance).toBe('manual');
  });

  test('mapSuggestion conserva estado, revisiones y dirección', () => {
    const row: SuggestionRow = {
      id: 'sg1',
      workspace_id: 'w1',
      source_id: 'n1',
      target_id: 'n2',
      type: 'pregunta',
      directed: 0,
      reason: 'Comparten términos',
      engine: 'local',
      source_revision: 3,
      target_revision: 5,
      status: 'accepted',
      created_at: AT,
      updated_at: '2024-01-05T00:00:00.000Z',
    };
    expect(mapSuggestion(row)).toEqual({
      id: 'sg1',
      workspaceId: 'w1',
      sourceId: 'n1',
      targetId: 'n2',
      type: 'pregunta',
      directed: false,
      reason: 'Comparten términos',
      engine: 'local',
      sourceRevision: 3,
      targetRevision: 5,
      status: 'accepted',
      createdAt: AT,
      updatedAt: '2024-01-05T00:00:00.000Z',
    });
  });

  test('mapAttachment incluye document_state y metadatos', () => {
    const row: AttachmentRow = {
      id: 'a1',
      workspace_id: 'w1',
      note_id: 'n1',
      kind: 'file',
      name: 'informe.pdf',
      mime: 'application/pdf',
      size: 2048,
      sha256: 'abc123',
      local_uri: 'files/informe.pdf',
      document_state: 'active',
      alt_text: 'Informe anual',
      created_at: AT,
    };
    expect(mapAttachment(row)).toEqual({
      id: 'a1',
      workspaceId: 'w1',
      noteId: 'n1',
      kind: 'file',
      name: 'informe.pdf',
      mime: 'application/pdf',
      size: 2048,
      sha256: 'abc123',
      localUri: 'files/informe.pdf',
      documentState: 'active',
      altText: 'Informe anual',
      createdAt: AT,
    });
    expect(mapAttachment({ ...row, document_state: 'detached' }).documentState).toBe('detached');
  });

  test('sketchGeometryParams serializa cada tipo geométrico', () => {
    const segment: GeometryElement = { id: 'g1', type: 'segment', x1: 0, y1: 1, x2: 2, y2: 3 };
    const circle: GeometryElement = { id: 'g2', type: 'circle', cx: 5, cy: 6, r: 7 };
    const arc: GeometryElement = { id: 'g3', type: 'arc', cx: 8, cy: 9, r: 10, startRad: 0.5, sweepRad: -1.25 };

    expect(sketchGeometryParams(segment)).toEqual({ x1: 0, y1: 1, x2: 2, y2: 3 });
    expect(sketchGeometryParams(circle)).toEqual({ cx: 5, cy: 6, r: 7 });
    expect(sketchGeometryParams(arc)).toEqual({ cx: 8, cy: 9, r: 10, startRad: 0.5, sweepRad: -1.25 });
  });
});
