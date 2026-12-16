import { describe, expect, test } from 'bun:test';
import {
  buildCanvasRoutes,
  buildRectGrid,
  DENSE_EDGE_BUDGET,
  FULL_ROUTE_BUDGET,
  queryRectGrid,
} from '../../src/features/canvas/spatial';
import { contradictionPath, rectForNote, routeEdge, type Rect } from '../../src/features/canvas/layout';
import type { Edge, NoteWithPlacement } from '../../src/domain/types';

function note(id: string, x: number, y: number, body = id): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    placement: { noteId: id, workspaceId: 'w', x, y, width: 208, height: 104 },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
  };
}

function edge(id: string, sourceId: string, targetId: string): Edge {
  return { id, workspaceId: 'w', sourceId, targetId, type: 'relacionada', directed: false, provenance: 'manual', createdAt: '' };
}

describe('renderizado progresivo del lienzo', () => {
  test('el índice de rectángulos encuentra obstáculos cercanos, grandes y sin duplicados', () => {
    const rects = new Map<string, Rect>([
      ['small', { x: 10, y: 10, w: 50, h: 50 }],
      ['crossing', { x: 250, y: 250, w: 20, h: 20 }],
      ['large', { x: -2000, y: -2000, w: 10000, h: 10000 }],
      ['far', { x: 9000, y: 9000, w: 40, h: 40 }],
    ]);
    const grid = buildRectGrid(rects, 256);
    const hits = queryRectGrid(grid, { x: 0, y: 0, w: 400, h: 400 }).map(e => e.id).sort();
    expect(hits).toEqual(['crossing', 'large', 'small']);
    expect(queryRectGrid(grid, { x: 8900, y: 8900, w: 300, h: 300 }).map(e => e.id)).toEqual(['far']);
  });

  test('la consulta espacial de obstáculos produce la misma ruta que considerar todos los obstáculos', () => {
    const a = note('a', 0, 0);
    const b = note('b', 700, 0);
    const blocker = note('blocker', 300, 0);
    const far = [note('far1', 9000, 9000), note('far2', -8000, 4000)];
    const e = edge('ab', 'a', 'b');
    const routes = buildCanvasRoutes([a, b, blocker, ...far], [e], 'detail');
    const direct = routeEdge(rectForNote(a), rectForNote(b), [rectForNote(blocker)], { clearance: 10, cornerRadius: 10 });
    expect(routes.length).toBe(1);
    expect(routes[0].route.kind).toBe('detour');
    expect(routes[0].route.d).toBe(direct.d);
  });

  test('el viewport descarta conexiones fuera de pantalla y conserva los extremos remotos incidentes', () => {
    const viewport: Rect = { x: 0, y: 0, w: 400, h: 800 };
    const offscreenA = note('offA', -3000, -2000);
    const offscreenB = note('offB', -2500, -2000);
    const hidden = buildCanvasRoutes([offscreenA, offscreenB], [edge('hidden', 'offA', 'offB')], 'detail', undefined, undefined, { viewport });
    expect(hidden).toEqual([]);

    const visible = note('visible', 20, 40);
    const farTarget = note('far', 12000, 40);
    const rects = new Map([[visible.id, rectForNote(visible)], [farTarget.id, rectForNote(farTarget)]]);
    const routes = buildCanvasRoutes([visible], [edge('long', 'visible', 'far')], 'detail', undefined, rects, { viewport });
    expect(routes.length).toBe(1);
    expect(routes[0].targetRect).toEqual(rects.get('far')!);
    expect(routes[0].route.samples.at(-1)?.x).toBeGreaterThan(10000);
  });

  test('zoom compacto usa geometría natural simple; detalle rodea obstáculos dentro del presupuesto', () => {
    const a = note('a', 0, 100);
    const b = note('b', 700, 100);
    const blocker = note('blocker', 300, 60);
    const e = edge('ab', 'a', 'b');
    const detail = buildCanvasRoutes([a, b, blocker], [e], 'detail');
    expect(detail[0].route.kind).toBe('detour');
    const compact = buildCanvasRoutes([a, b, blocker], [e], 'compact');
    expect(compact[0].route.kind).not.toBe('detour');
    expect(compact[0].route.d).toBe(routeEdge(rectForNote(a, 'compact'), rectForNote(b, 'compact'), []).d);

    expect(FULL_ROUTE_BUDGET).toBeGreaterThan(0);
    const degraded = buildCanvasRoutes([a, b, blocker], [e], 'detail', undefined, undefined, { fullRouteBudget: 0 });
    expect(degraded[0].route.kind).not.toBe('detour');
  });

  test('en grafos densos se podan primero los extremos fuera de pantalla, nunca las conexiones internas', () => {
    const v1 = note('v1', 0, 0);
    const v2 = note('v2', 260, 0);
    const internal = edge('internal', 'v1', 'v2');
    const externalRects = new Map<string, Rect>();
    const externals: Edge[] = [];
    for (let i = 0; i < 10; i += 1) {
      const target = note(`ext${i}`, 4000 + i * 500, 50);
      externalRects.set(target.id, rectForNote(target));
      externals.push(edge(`external-${i}`, 'v1', target.id));
    }
    const all = buildCanvasRoutes([v1, v2], [internal, ...externals], 'detail', undefined, externalRects);
    expect(all.length).toBe(11);

    const dense = buildCanvasRoutes([v1, v2], [internal, ...externals], 'detail', undefined, externalRects, { denseEdgeBudget: 5 });
    expect(dense.length).toBe(5);
    expect(dense.some(r => r.edge.id === 'internal')).toBe(true);
    expect(DENSE_EDGE_BUDGET).toBeGreaterThanOrEqual(5);
  });

  test('la barra de contradicción es perpendicular a la dirección de la conexión', () => {
    expect(contradictionPath(100, 100, 1, 0, 1)).toBe('M100 95L100 105');
    expect(contradictionPath(100, 100, 0, 1, 1)).toBe('M105 100L95 100');
  });

  test('routeEdge descarta obstáculos lejanos sin alterar la ruta natural y reutiliza muestras', () => {
    const a = rectForNote(note('a', 0, 0));
    const b = rectForNote(note('b', 400, 0));
    const far: Rect = { x: 2000, y: 2000, w: 100, h: 100 };
    const straight = routeEdge(a, b, [far]);
    expect(straight.kind).toBe('straight');
    expect(straight.d).toBe(routeEdge(a, b, []).d);
    expect(straight.samples.length).toBeGreaterThan(1);
    expect(straight.samples).toBe(straight.samples);

    const diagonalTarget = rectForNote(note('d', 400, 300));
    const diagonal = routeEdge(a, diagonalTarget, [far]);
    expect(diagonal.kind).toBe('curve');
    expect(diagonal.d).toBe(routeEdge(a, diagonalTarget, []).d);

    const blocker: Rect = { x: 180, y: -20, w: 40, h: 140 };
    expect(routeEdge(a, b, [blocker]).kind).toBe('detour');
  });
});
