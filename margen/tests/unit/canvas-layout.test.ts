import { describe, expect, test } from 'bun:test';
import {
  arrowPathFromBase,
  cameraCenteredOnNote,
  clampZoom,
  computeFitCamera,
  CONNECTOR_ARROW_HALF_WIDTH,
  CONNECTOR_ARROW_LENGTH,
  CONNECTOR_ARROW_PULL,
  controlDistance,
  edgeArrowD,
  edgeLabelPoint,
  edgePathD,
  estimateNodeHeight,
  findFreeSpot,
  MAX_ZOOM,
  MIN_ZOOM,
  naturalGeometry,
  rectForNote,
} from '../../src/features/canvas/layout';
import { composeNote } from '../../src/features/canvas/composition';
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
  test('altura estimada crece con el contenido y la composición manda el ancho', () => {
    const short = makeNote('a', 0, 0, 'Hola');
    const long = makeNote('b', 0, 0, 'Título largo '.repeat(6) + '\n' + 'Contenido adicional '.repeat(12));
    const withImage = makeNote('c', 0, 0, 'Hola', { imageUri: 'file:///x.png' });
    expect(estimateNodeHeight(short)).toBeGreaterThanOrEqual(40);
    expect(estimateNodeHeight(long)).toBeGreaterThan(estimateNodeHeight(short));
    expect(estimateNodeHeight(withImage)).toBeGreaterThan(estimateNodeHeight(short));
    expect(rectForNote(short).w).toBe(composeNote(short).width);
    expect(rectForNote(short, 'compact')).toEqual(rectForNote(short, 'detail'));
    expect(rectForNote(long).h).toBe(104);
  });

  test('rectas arquitectónicas cuando hay alineación y curvas cortas en diagonal', () => {
    const a = rectForNote(makeNote('a', 0, 0, 'A'));
    const b = rectForNote(makeNote('b', 300, 40, 'B'));
    const ga = naturalGeometry(a, b);
    expect(ga.kind).toBe('straight');
    expect(ga.p1x).toBe(a.x + a.w);
    expect(ga.p2x).toBe(b.x);
    expect(ga.p1y).toBe(ga.p2y);
    expect(edgePathD(a, b)).not.toContain('C');
    expect(edgePathD(a, b).startsWith(`M${a.x + a.w} `)).toBe(true);

    const below = rectForNote(makeNote('c', 10, 400, 'C'));
    const gv = naturalGeometry(a, below);
    expect(gv.kind).toBe('straight');
    expect(gv.p1x).toBe(gv.p2x);
    expect(gv.p1y).toBe(a.y + a.h);
    expect(gv.p2y).toBe(below.y);

    const diagonal = rectForNote(makeNote('d', 520, 420, 'D'));
    const gd = naturalGeometry(a, diagonal);
    expect(gd.kind).toBe('curve');
    const d = edgePathD(a, diagonal);
    expect(d).toContain('C');
    const mid = edgeLabelPoint(a, diagonal);
    expect(Number.isFinite(mid.x) && Number.isFinite(mid.y)).toBe(true);
    expect(mid.x).toBeGreaterThan(a.x + a.w);
    expect(mid.x).toBeLessThan(diagonal.x);
  });

  test('punta de flecha abierta y escalada en pantalla', () => {
    const a = rectForNote(makeNote('a', 0, 0, 'A'));
    const b = rectForNote(makeNote('b', 300, 40, 'B'));
    const arrow = edgeArrowD(a, b, 1);
    // Chevron abierto: M ... L ... L ..., sin cierre Z ni relleno.
    expect(arrow).toMatch(/^M[^A-Z]+L[^A-Z]+L/);
    expect(arrow).not.toContain('Z');
    expect(arrow).not.toContain('C');
    const zoomed = edgeArrowD(a, b, 2);
    expect(zoomed).not.toBe(arrow);
    for (const pair of arrow.replace('M', '').split(/[L]/).filter(Boolean)) {
      const [x, y] = pair.trim().split(' ').map(Number);
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    }
  });

  test('chevron: 10.5 u de largo, 4.8 de semiancho, 0.8 de retroceso y simetría', () => {
    expect(CONNECTOR_ARROW_LENGTH).toBe(10.5);
    expect(CONNECTOR_ARROW_HALF_WIDTH).toBe(4.8);
    expect(CONNECTOR_ARROW_PULL).toBe(0.8);
    expect(arrowPathFromBase(100, 50, 1, 0, 1)).toBe('M89.5 54.8L99.2 50L89.5 45.2');
    // Con zoom 2 las medidas en mundo se reducen a la mitad.
    expect(arrowPathFromBase(100, 50, 1, 0, 2)).toBe('M94.75 52.4L99.6 50L94.75 47.6');
    // Dirección diagonal: las dos alas equidistan del eje y la punta queda atrás.
    const diag = arrowPathFromBase(100, 50, 0.6, 0.8, 1);
    const pts = diag.slice(1).split('L').map((pair) => pair.trim().split(' ').map(Number) as [number, number]);
    expect(pts).toHaveLength(3);
    const [left, tip, right] = pts;
    const tipDist = Math.hypot(tip[0] - 100, tip[1] - 50);
    expect(tipDist).toBeCloseTo(0.8, 4);
    const leftDist = Math.hypot(left[0] - 100, left[1] - 50);
    const rightDist = Math.hypot(right[0] - 100, right[1] - 50);
    expect(leftDist).toBeCloseTo(rightDist, 4);
    expect(leftDist).toBeCloseTo(Math.hypot(10.5, 4.8), 4);
  });

  test('curva natural: controles simétricos, tangentes perpendiculares y sensibles al desfase lateral', () => {
    const a = { x: 0, y: 0, w: 236, h: 104 };
    const b = { x: 320, y: 120, w: 236, h: 104 };
    const g = naturalGeometry(a, b);
    expect(g.kind).toBe('curve');
    // Sale y entra horizontal: las caras enfrentadas son verticales.
    expect(g.p1x).toBe(a.x + a.w);
    expect(g.p2x).toBe(b.x);
    expect(g.c1y).toBe(g.p1y);
    expect(g.c2y).toBe(g.p2y);
    expect(g.labelX).toBeCloseTo((g.p1x + g.p2x) / 2, 6);
    expect(g.labelY).toBeCloseTo((g.p1y + g.p2y) / 2, 6);
    const handle = Math.abs(g.c1x - g.p1x);
    expect(Math.abs(g.c2x - g.p2x)).toBeCloseTo(handle);
    expect(handle).toBeCloseTo(controlDistance(b.x - (a.x + a.w), (b.y + b.h / 2) - (a.y + a.h / 2)));
    // Un desfase lateral mayor alarga los manejadores (misma separación horizontal).
    const farY = naturalGeometry(a, { x: 320, y: 160, w: 236, h: 104 });
    expect(farY.kind).toBe('curve');
    expect(Math.abs(farY.c1x - farY.p1x)).toBeGreaterThan(handle);

    // Cara horizontal: la tangente es vertical en ambos extremos.
    const below = naturalGeometry(a, { x: 320, y: 400, w: 236, h: 104 });
    expect(below.kind).toBe('curve');
    expect(below.c1x).toBe(below.p1x);
    expect(below.c2x).toBe(below.p2x);
    expect(below.p1y).toBe(a.y + a.h);
    expect(below.p2y).toBe(400);

    // La punta usa la tangente real de la curva en t=1 (p2 - c2).
    const arrow = edgeArrowD(a, b, 1);
    expect(arrow).toBe(arrowPathFromBase(g.p2x, g.p2y, Math.sign(g.p2x - g.c2x), 0, 1));
    // Recta solo cuando las caras se solapan en el eje perpendicular.
    const aligned = naturalGeometry(a, { x: 520, y: 30, w: 236, h: 104 });
    expect(aligned.kind).toBe('straight');
  });

  test('findFreeSpot evita solapamientos con el ancho compuesto', () => {
    const existing = [makeNote('a', 0, 0, 'A')];
    const spot = findFreeSpot(existing, 10, 10, 236, 96);
    expect(spot.y + 96 + 24 <= 0 || spot.y >= 104 + 24).toBe(true);
    const freeSpot = findFreeSpot(existing, 600, 10, 236, 96);
    expect(freeSpot).toEqual({ x: 600, y: 10 });
  });

  test('encuadre y centrado de cámara con composición editorial', () => {
    const notes = [makeNote('a', 0, 0, 'A'), makeNote('b', 500, 300, 'B')];
    const vp = { width: 400, height: 800, top: 80, bottom: 120, side: 24 };
    const cam = computeFitCamera(notes, vp);
    expect(cam.z).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(cam.z).toBeLessThanOrEqual(1.15);
    for (const n of notes) {
      const r = rectForNote(n);
      const screenX = r.x * cam.z + cam.x;
      const screenY = r.y * cam.z + cam.y;
      expect(screenX).toBeGreaterThanOrEqual(vp.side - 1);
      expect(screenX + r.w * cam.z).toBeLessThanOrEqual(vp.width - vp.side + 1);
      expect(screenY).toBeGreaterThanOrEqual(vp.top - 1);
      expect(screenY + r.h * cam.z).toBeLessThanOrEqual(vp.height - vp.bottom + 1);
    }
    expect(computeFitCamera([], vp)).toEqual({ x: 0, y: 0, z: 1 });
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(0.001)).toBe(MIN_ZOOM);
    const target = notes[1];
    const tr = rectForNote(target);
    const centered = cameraCenteredOnNote(target, { width: 400, height: 800, top: 80, bottom: 120 }, 1);
    expect((tr.x + tr.w / 2) * centered.z + centered.x).toBeCloseTo(200);
    expect((tr.y + tr.h / 2) * centered.z + centered.y).toBeCloseTo(80 + 600 / 2);
  });
});

test('free placement honors measured tall notes and dense columns beyond 24 attempts', () => {
  const notes=Array.from({length:80},(_,j)=>makeNote('n'+j,0,j*180,'A',{placement:{noteId:'n'+j,workspaceId:'w',x:0,y:j*180,width:208,height:160}}));
  const spot=findFreeSpot(notes,0,7000,236,96);
  expect(notes.every(n=>spot.y+96+24<=n.placement.y || spot.y>=n.placement.y+160+24)).toBe(true);
  expect(findFreeSpot([], -700, -300)).toEqual({x:-700,y:-300});
});
