import { describe, expect, test } from 'bun:test';
import {
  boundRouteList,
  buildCanvasRoutes,
  detailLevel,
  groupConnections,
  groupNotes,
  hitCanvasRoutes,
  indexNotes,
  nearestEdge,
  queryNotes,
  RouteCache,
  routeCacheKey,
  selectRoutes,
  TOTAL_ROUTE_BUDGET,
  visibleWorld,
} from '../../src/features/canvas/spatial';
import { edgeLabelPoint, rectForNote, routeEdge } from '../../src/features/canvas/layout';
import type { Edge, NoteWithPlacement } from '../../src/domain/types';

function note(id: string, x: number, y: number): NoteWithPlacement {
  return { id, workspaceId: 'w', bodyFormat: 'markdown', body: id, preview: '', revision: 1,
    createdAt: '', updatedAt: '', attachmentCount: 0,
    placement: { noteId: id, workspaceId: 'w', x, y, width: 208, height: 104 } };
}

describe('spatial canvas', () => {
  test('index handles negative coordinates, crossing cell boundaries and deduplication', () => {
    const notes = [note('a', -50, -50), note('b', 500, 500), note('c', 9000, 9000)];
    const index = indexNotes(notes);
    expect(queryNotes(index, { x: -100, y: -100, w: 900, h: 900 }).map(n => n.id).sort()).toEqual(['a','b']);
    expect(queryNotes(index, { x: 510, y: 510, w: 200, h: 200 }).map(n => n.id)).toEqual(['b']);
    expect(queryNotes(index, { x: -500, y: -500, w: 20, h: 20 })).toEqual([]);
  });
  test('viewport inverts camera and applies screen-space overscan', () => {
    expect(visibleWorld({ x: 100, y: 50, z: 2 }, 400, 800, 0)).toEqual({ x: -50, y: -25, w: 200, h: 400 });
  });
  test('overview does not change positions or lose counts', () => {
    const notes = [note('a', 0, 0), note('b', 100, 100), note('c', -900, -900)];
    const before = JSON.stringify(notes);
    const groups = groupNotes(notes);
    expect(groups.reduce((sum,g) => sum + g.count,0)).toBe(3);
    expect(groups.length).toBe(2);
    expect(JSON.stringify(notes)).toBe(before);
    expect([detailLevel(0.15),detailLevel(0.5),detailLevel(1)]).toEqual(['overview','compact','detail']);
  });
  test('hit testing selects an actual curve, not unrelated blank paper', () => {
    const a = note('a',0,0), b = note('b',400,200);
    const edge: Edge = { id: 'e', workspaceId:'w', sourceId:'a', targetId:'b', type:'relacionada', directed:false, provenance:'manual', createdAt:'' };
    const byId = new Map([[a.id,a],[b.id,b]]);
    const mid = edgeLabelPoint(rectForNote(a),rectForNote(b));
    expect(nearestEdge([edge],byId,mid.x,mid.y,10)?.id).toBe('e');
    expect(nearestEdge([edge],byId,-500,-500,10)).toBeNull();
  });
  test('canvas connector hit target is forgiving without selecting distant blank space', () => {
    const a = note('a', 0, 0), b = note('b', 500, 0);
    const sourceRect = rectForNote(a), targetRect = rectForNote(b);
    const edge: Edge = { id: 'edge', workspaceId: 'w', sourceId: 'a', targetId: 'b',
      type: 'relacionada', directed: false, provenance: 'manual', createdAt: '' };
    const route = routeEdge(sourceRect, targetRect);
    const point = route.labelPoint;
    const routes = [{ edge, route, sourceRect, targetRect }];
    expect(hitCanvasRoutes(routes, point.x, point.y + 15, 20)?.id).toBe('edge');
    expect(hitCanvasRoutes(routes, point.x, point.y + 35, 20)).toBeNull();
  });
  test('aggregates only confirmed links between distinct regions', () => {
    const notes = [note('a',0,0),note('b',200,100),note('c',1800,200)];
    const edge = (id: string, sourceId: string, targetId: string): Edge => ({
      id, workspaceId:'w', sourceId, targetId, type:'relacionada', directed:false, provenance:'manual', createdAt:'',
    });
    expect(groupConnections(notes,[edge('1','a','c'),edge('2','b','c'),edge('3','a','b')])).toEqual([{source:'0:0',target:'2:0',count:2}]);
  });
});

describe('presupuestos y caché de rutas', () => {
  test('boundRouteList limita el total conservando ids prioritarios', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: 'e' + i }));
    const capped = boundRouteList(items, (item) => item.id, { limit: 4, priorityIds: ['e7', 'e2'] });
    expect(capped.map((item) => item.id)).toEqual(['e0', 'e1', 'e2', 'e7']);
    expect(boundRouteList(items, (item) => item.id, { limit: 0, priorityIds: ['e1'] })).toEqual([]);
    expect(boundRouteList(items.slice(0, 2), (item) => item.id, { limit: 5 })).toEqual(items.slice(0, 2));
  });

  test('selectRoutes acota también las conexiones internas y respeta prioridades', () => {
    const internal = Array.from({ length: 8 }, (_, i) => ({ edgeId: 'in' + i, internal: true }));
    const external = Array.from({ length: 6 }, (_, i) => ({ edgeId: 'ex' + i, internal: false, distanceSq: i }));
    const selected = selectRoutes([...internal, ...external], { denseEdgeBudget: 5, totalRouteBudget: 5, priorityEdgeIds: ['ex4'] }).selected;
    expect(selected.size).toBe(5);
    expect(selected.has('ex4')).toBe(true);
    expect([...selected].filter((id) => id.startsWith('in')).length).toBe(4);
    const normal = selectRoutes([...internal.slice(0, 2), ...external], { denseEdgeBudget: 5 }).selected;
    expect(normal.size).toBe(5);
    expect(normal.has('in0') && normal.has('in1')).toBe(true);
    expect(normal.has('ex0') && normal.has('ex1') && normal.has('ex2')).toBe(true);
    expect(TOTAL_ROUTE_BUDGET).toBeGreaterThanOrEqual(300);
  });

  test('buildCanvasRoutes integra presupuesto total, prioridad y caché estable', () => {
    const a = note('a', 0, 0), b = note('b', 400, 0);
    const edges = Array.from({ length: 12 }, (_, i) => ({
      id: 'edge' + i, workspaceId: 'w', sourceId: 'a', targetId: 'b',
      type: 'relacionada' as const, directed: false, provenance: 'manual' as const, createdAt: '',
    }));
    const limited = buildCanvasRoutes([a, b], edges, 'detail', undefined, undefined, { totalRouteBudget: 5, priorityEdgeIds: ['edge9'] });
    expect(limited.length).toBe(5);
    expect(limited.some((item) => item.edge.id === 'edge9')).toBe(true);

    const cache = new RouteCache(4);
    const first = buildCanvasRoutes([a, b], edges.slice(0, 2), 'detail', undefined, undefined, { cache, revision: 'r1' });
    const second = buildCanvasRoutes([a, b], edges.slice(0, 2), 'detail', undefined, undefined, { cache, revision: 'r1' });
    expect(second[0].route).toBe(first[0].route);
    const revised = buildCanvasRoutes([a, b], edges.slice(0, 2), 'detail', undefined, undefined, { cache, revision: 'r2' });
    expect(revised[0].route).not.toBe(first[0].route);
    expect(cache.size).toBeLessThanOrEqual(4);
  });

  test('routeCacheKey cambia con revisión y obstáculos, no con el mismo layout', () => {
    const a = rectForNote(note('a', 0, 0)), b = rectForNote(note('b', 400, 0));
    const base = routeCacheKey('e', a, b, { revision: 1 });
    expect(routeCacheKey('e', a, b, { revision: 1 })).toBe(base);
    expect(routeCacheKey('e', a, b, { revision: 2 })).not.toBe(base);
    expect(routeCacheKey('e', a, b, { revision: 1, obstacles: [{ x: 200, y: 0, w: 100, h: 80 }] })).not.toBe(base);
    const cache = new RouteCache(2);
    const route = routeEdge(a, b, []);
    cache.set('one', route);
    cache.set('two', route);
    expect(cache.get('one')).toBe(route);
    cache.set('three', route);
    expect(cache.size).toBe(2);
    expect(cache.get('two')).toBeUndefined();
  });
});
