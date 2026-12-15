import { describe, expect, test } from 'bun:test';
import {
  cameraCenteredOnNote,
  computeFitCamera,
  edgeArrowPoints,
  edgeLabelPoint,
  edgePathD,
  estimateNodeHeight,
  findFreeSpot,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  rectForNote,
} from '../../src/features/canvas/layout';
import type { NoteWithPlacement } from '../../src/domain/types';

function makeNote(id: string, x: number, y: number, body: string, extra: Partial<NoteWithPlacement> = {}): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    placement: { noteId: id, workspaceId: 'w', x, y, width: 208, height: 104 },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
    ...extra,
  };
}

describe('layout del lienzo', () => {
  test('altura estimada crece con contenido y respeta el mínimo', () => {
    const short = makeNote('a', 0, 0, 'Hola');
    const long = makeNote('b', 0, 0, 'Título largo '.repeat(6) + '\n' + 'Contenido adicional '.repeat(12));
    expect(estimateNodeHeight(short)).toBeGreaterThanOrEqual(76);
    expect(estimateNodeHeight(long)).toBeGreaterThan(estimateNodeHeight(short));
    const withImage = makeNote('c', 0, 0, 'Hola', { imageUri: 'file:///x.png' });
    expect(estimateNodeHeight(withImage)).toBeGreaterThan(estimateNodeHeight(short));
  });

  test('curva de conexión y flecha', () => {
    const a = rectForNote(makeNote('a', 0, 0, 'A'));
    const b = rectForNote(makeNote('b', 300, 40, 'B'));
    const d = edgePathD(a, b);
    expect(d.startsWith('M208 ')).toBe(true);
    expect(d).toContain('C');
    expect(edgePathD(b, a)).toContain('M300 ');
    const arrow = edgeArrowPoints(a, b).split(' ');
    expect(arrow.length).toBe(3);
    for (const pair of arrow) {
      const [x, y] = pair.split(',').map(Number);
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
    }
    const mid = edgeLabelPoint(a, b);
    expect(mid.x).toBeGreaterThan(208);
    expect(mid.x).toBeLessThan(300);
    // Conexión vertical usa anclajes superior/inferior
    const below = rectForNote(makeNote('c', 10, 400, 'C'));
    expect(edgePathD(a, below).startsWith('M104 104')).toBe(true);
  });

  test('findFreeSpot evita solapamientos', () => {
    const existing = [makeNote('a', 0, 0, 'A')];
    const spot = findFreeSpot(existing, 10, 10, 208, 104);
    expect(spot.y).toBeGreaterThanOrEqual(104 + 36);
    const freeSpot = findFreeSpot(existing, 600, 10, 208, 104);
    expect(freeSpot).toEqual({ x: 600, y: 10 });
  });

  test('encuadre y centrado de cámara', () => {
    const notes = [makeNote('a', 0, 0, 'A'), makeNote('b', 500, 300, 'B')];
    const vp = { width: 400, height: 800, top: 80, bottom: 120, side: 24 };
    const cam = computeFitCamera(notes, vp);
    expect(cam.z).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(cam.z).toBeLessThanOrEqual(1.15);
    for (const n of notes) {
      const screenX = n.placement.x * cam.z + cam.x;
      const screenY = n.placement.y * cam.z + cam.y;
      expect(screenX).toBeGreaterThanOrEqual(vp.side - 1);
      expect(screenX + n.placement.width * cam.z).toBeLessThanOrEqual(vp.width - vp.side + 1);
      expect(screenY).toBeGreaterThanOrEqual(vp.top - 1);
      expect(screenY + n.placement.height * cam.z).toBeLessThanOrEqual(vp.height - vp.bottom + 1);
    }
    expect(computeFitCamera([], vp)).toEqual({ x: 0, y: 0, z: 1 });
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(0.001)).toBe(MIN_ZOOM);
    const centered = cameraCenteredOnNote(notes[1], { width: 400, height: 800, top: 80, bottom: 120 }, 1);
    const cx = (500 + 104) * centered.z + centered.x;
    const cy = (300 + 52) * centered.z + centered.y;
    expect(cx).toBeCloseTo(200);
    expect(cy).toBeCloseTo(80 + 600 / 2);
  });
});
