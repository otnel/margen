import { describe, expect, test } from 'bun:test';
import {
  allocateConnectorPorts,
  buildCanvasRoutes,
  EDGE_HIT_TOLERANCE_SCREEN,
  nearestEdge,
  PORT_CORNER_MARGIN,
  PORT_FULL_SPAN_THRESHOLD,
  screenToleranceToWorld,
} from '../../src/features/canvas/spatial';
import {
  CONNECTOR_DOT_RADIUS,
  CONNECTOR_DOT_STROKE_WIDTH,
  CONNECTOR_HIGHLIGHT_STROKE_WIDTH,
  CONNECTOR_STROKE_WIDTH,
  connectorEndpoints,
  connectorVisual,
  controlDistance,
  DEFAULT_ROUTE_CLEARANCE,
  DEFAULT_ROUTE_CORNER_RADIUS,
  dotPathD,
  naturalGeometry,
  rectForNote,
  routeEdge,
  type Rect,
  type RoutedConnector,
} from '../../src/features/canvas/layout';
import type { Edge, NoteWithPlacement } from '../../src/domain/types';

function note(id: string, x: number, y: number, height = 104): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body: id,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    placement: { noteId: id, workspaceId: 'w', x, y, width: 208, height },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
  };
}

function edge(id: string, sourceId: string, targetId: string): Edge {
  return { id, workspaceId: 'w', sourceId, targetId, type: 'relacionada', directed: false, provenance: 'manual', createdAt: '' };
}

function sideRoutes(count: number, height = 104) {
  const source = note('source', 0, 0, height);
  const targets = Array.from({ length: count }, (_, i) => note('t' + i, 520, 40 + i * 70));
  // Edge ids are scrambled relative to target position so ordering must come
  // from preferred target position, with edgeId only as a tiebreak.
  const order = Array.from({ length: count }, (_, i) => (i * 3 + 1) % count);
  const edges = order.map((targetIndex, i) => edge('e' + i, source.id, targets[targetIndex].id));
  const routes = buildCanvasRoutes([source, ...targets], edges, 'detail');
  return { source, targets, edges, routes };
}

function anchorByEdgeId(routes: ReturnType<typeof buildCanvasRoutes>): Map<string, { start: number; end: number }> {
  return new Map(routes.map((item) => [
    item.edge.id,
    { start: item.route.samples[0].y, end: item.route.samples[item.route.samples.length - 1].y },
  ]));
}

describe('asignación de puertos por cara', () => {
  test('5 conexiones en una cara producen 5 anclajes distintos, separados y dentro de la cara', () => {
    const { routes, edges, source, targets } = sideRoutes(5);
    const a = rectForNote(source);
    const anchors = anchorByEdgeId(routes);
    expect(anchors.size).toBe(5);
    const sorted = [...anchors.values()].sort((x, y) => x.start - y.start);
    expect(new Set(sorted.map((a) => a.start)).size).toBe(5);
    for (let i = 1; i < sorted.length; i += 1) {
      expect(sorted[i].start - sorted[i - 1].start).toBeGreaterThanOrEqual(12);
    }
    for (const { start } of sorted) {
      expect(start).toBeGreaterThanOrEqual(a.y + PORT_CORNER_MARGIN - 0.01);
      expect(start).toBeLessThanOrEqual(a.y + a.h - PORT_CORNER_MARGIN + 0.01);
    }
    // Orden natural: los destinos más arriba reciben los puertos más arriba.
    const targetY = new Map(targets.map((t) => [t.id, t.placement.y]));
    const byPreferred = [...edges]
      .sort((x, y) => targetY.get(x.targetId)! - targetY.get(y.targetId)!)
      .map((e) => anchors.get(e.id)!.start);
    for (let i = 1; i < byPreferred.length; i += 1) expect(byPreferred[i]).toBeGreaterThan(byPreferred[i - 1]);

    // Determinista al invertir el orden de entrada de las aristas.
    const reversed = buildCanvasRoutes([source, ...targets], [...edges].reverse(), 'detail');
    const reversedAnchors = anchorByEdgeId(reversed);
    for (const e of edges) {
      expect(reversedAnchors.get(e.id)).toEqual(anchors.get(e.id));
    }
  });

  test('el reparto es determinista en la asignación de offsets', () => {
    const rects = new Map<string, Rect>([
      ['source', { x: 0, y: 0, w: 176, h: 104 }],
      ...Array.from({ length: 5 }, (_, i) => ['t' + i, { x: 520, y: 40 + i * 70, w: 176, h: 104 }] as [string, Rect]),
    ]);
    const edges = Array.from({ length: 5 }, (_, i) => edge('e' + i, 'source', 't' + i));
    const first = allocateConnectorPorts(rects, edges);
    const second = allocateConnectorPorts(rects, [...edges].reverse());
    expect(first.size).toBe(5);
    expect([...second.entries()].sort()).toEqual([...first.entries()].sort());
  });

  test('con más de 6 conexiones en una cara se usa todo el ancho útil', () => {
    expect(PORT_FULL_SPAN_THRESHOLD).toBe(6);
    const height = 400;
    const { routes, source } = sideRoutes(8, height);
    const a = rectForNote(source);
    const anchors = routes.map((r) => r.route.samples[0].y).sort((x, y) => x - y);
    expect(new Set(anchors).size).toBe(8);
    expect(anchors[0]).toBeCloseTo(a.y + PORT_CORNER_MARGIN, 1);
    expect(anchors[anchors.length - 1]).toBeCloseTo(a.y + a.h - PORT_CORNER_MARGIN, 1);
    // El margen de 18 en cada esquina deja un ancho útil de 364.
    expect(anchors[anchors.length - 1] - anchors[0]).toBeCloseTo(height - PORT_CORNER_MARGIN * 2, 1);
  });

  test('las caras verticales también reparten los puertos y nearestEdge usa los mismos anclajes', () => {
    const source = note('source', 0, 0);
    const targets = Array.from({ length: 5 }, (_, i) => note('v' + i, 20 + i * 200, 1600));
    const edges = targets.map((t, i) => edge('v' + i, source.id, t.id));
    const routes = buildCanvasRoutes([source, ...targets], edges, 'detail');
    const a = rectForNote(source);
    const anchors = routes.map((r) => r.route.samples[0]).sort((p, q) => p.x - q.x);
    expect(new Set(anchors.map((p) => p.x)).size).toBe(5);
    for (let i = 1; i < anchors.length; i += 1) {
      expect(anchors[i].x - anchors[i - 1].x).toBeGreaterThanOrEqual(12);
    }
    for (const p of anchors) {
      expect(p.x).toBeGreaterThanOrEqual(a.x + PORT_CORNER_MARGIN - 0.01);
      expect(p.x).toBeLessThanOrEqual(a.x + a.w - PORT_CORNER_MARGIN + 0.01);
      expect(p.y).toBeCloseTo(a.y + a.h, 1);
    }
    // El orden sigue la posición x del destino, no el orden de entrada.
    const byTarget = new Map(targets.map((t) => [t.id, t.placement.x]));
    const preferred = [...edges]
      .sort((x, y) => byTarget.get(x.targetId)! - byTarget.get(y.targetId)!)
      .map((e) => routes.find((r) => r.edge.id === e.id)!.route.samples[0].x);
    for (let i = 1; i < preferred.length; i += 1) expect(preferred[i]).toBeGreaterThan(preferred[i - 1]);

    const byId = new Map([source, ...targets].map((n) => [n.id, n]));
    for (const item of routes) {
      const start = item.route.samples[0];
      expect(nearestEdge(edges, byId, start.x, start.y, 2)?.id).toBe(item.edge.id);
    }
  });

  test('una sola conexión no recibe offset y conserva la geometría natural', () => {
    const a = note('a', 0, 0);
    const b = note('b', 520, 40);
    const e = edge('only', 'a', 'b');
    const rects = new Map([[a.id, rectForNote(a)], [b.id, rectForNote(b)]]);
    expect(allocateConnectorPorts(rects, [e]).size).toBe(0);
    const natural = routeEdge(rects.get('a')!, rects.get('b')!);
    const routes = buildCanvasRoutes([a, b], [e], 'detail');
    expect(routes[0].route.d).toBe(natural.d);
  });

  test('buildCanvasRoutes y routeEdge aplican los offsets en los anclajes de inicio y fin', () => {
    const a = note('a', 0, 0);
    const b = note('b', 600, 0);
    const e = edge('ab', 'a', 'b');
    const explicit = buildCanvasRoutes([a, b], [e], 'detail', new Map([['ab:source', 10], ['ab:target', -10]]));
    expect(explicit[0].route.kind).toBe('curve');
    const start = explicit[0].route.start!;
    const end = explicit[0].route.arrowBase;
    expect(start.y).toBeCloseTo(52 + 10);
    expect(end.y).toBeCloseTo(52 - 10);

    const aRect = rectForNote(a), bRect = rectForNote(b);
    const routed = routeEdge(aRect, bRect, [], { sourceOffset: 20, targetOffset: -10 });
    expect(routed.samples[0].y).toBeCloseTo(52 + 20);
    expect(routed.samples[routed.samples.length - 1].y).toBeCloseTo(52 - 10);
    expect(routed.start).toEqual(routed.samples[0]);

    // Varias aristas entre el mismo par reciben puertos distintos en ambos extremos.
    const trio = [edge('1', 'a', 'b'), edge('2', 'a', 'b'), edge('3', 'a', 'b')];
    const routes = buildCanvasRoutes([a, b], trio, 'detail');
    expect(new Set(routes.map((r) => r.route.samples[0].y)).size).toBe(3);
    expect(new Set(routes.map((r) => r.route.arrowBase.y)).size).toBe(3);
  });
});

describe('geometría de conectores y puntos de puerto', () => {
  test('los controles de las curvas permanecen acotados entre 24 y 110 u y crecen con el desplazamiento lateral', () => {
    const a = { x: 0, y: 0, w: 236, h: 104 };
    const far = naturalGeometry(a, { x: 800, y: 400, w: 236, h: 104 });
    expect(far.kind).toBe('curve');
    // hueco 564, lateral 400 -> 564*0.45 + 400*0.22 + 10 = 351.8, acotado a 110.
    expect(Math.abs(far.c1x - far.p1x)).toBeCloseTo(110);
    expect(Math.abs(far.c1x - far.p1x)).toBeLessThanOrEqual(110 + 0.001);

    const near = naturalGeometry(a, { x: -230, y: 110, w: 236, h: 104 });
    expect(near.kind).toBe('curve');
    // vertical: hueco 6, lateral 230 -> 2.7 + 50.6 + 10 = 63.3; no se quiebra.
    expect(Math.abs(near.c1y - near.p1y)).toBeCloseTo(63.3);
    expect(Math.abs(near.c1y - near.p1y)).toBeGreaterThan(24);

    expect(controlDistance(0, 0)).toBe(24);
    expect(controlDistance(16, 0)).toBeCloseTo(24);
    expect(controlDistance(100, 0)).toBeCloseTo(55);
    expect(controlDistance(1000, 0)).toBe(110);
    expect(controlDistance(100, 100)).toBeGreaterThan(controlDistance(100, 0));
  });

  test('los puntos de puerto usan los extremos reales de la ruta sin materializar muestras', () => {
    const a = { x: 0, y: 0, w: 236, h: 104 };
    const b = { x: 600, y: 0, w: 236, h: 104 };
    const route = routeEdge(a, b, [], { sourceOffset: 12, targetOffset: -8 });
    const [start, end] = connectorEndpoints(route);
    expect(start).toEqual({ x: route.samples[0].x, y: route.samples[0].y });
    expect(end).toEqual({ x: route.arrowBase.x, y: route.arrowBase.y });

    const lazy = {
      kind: 'straight',
      d: 'M0 0L10 0',
      arrowBase: { x: 10, y: 0, ux: 1, uy: 0 },
      labelPoint: { x: 5, y: 0 },
      start: { x: 0, y: 0 },
      get samples(): never {
        throw new Error('samples should not be materialized for endpoint dots');
      },
    } as unknown as RoutedConnector;
    expect(connectorEndpoints(lazy)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
  });

  test('el trazado de puntos de puerto dibuja círculos sólidos del radio esperado', () => {
    expect(CONNECTOR_DOT_RADIUS).toBe(2.75);
    const d = dotPathD(10, 20);
    expect(d.startsWith('M7.25 20')).toBe(true);
    expect(d).toContain('a2.75 2.75');
    expect(d.endsWith('Z')).toBe(true);
    expect(dotPathD(10, 20, 2)).toContain('a2 2');
  });
});

describe('estilo y área táctil de conectores', () => {
  test('grosor 1.25 normal, 2 resaltado y opacidad suave en compacto/denso', () => {
    expect(CONNECTOR_STROKE_WIDTH).toBe(1.25);
    expect(CONNECTOR_HIGHLIGHT_STROKE_WIDTH).toBe(2);
    // Los puntos son sólidos: sin contorno.
    expect(CONNECTOR_DOT_STROKE_WIDTH).toBe(0);
    expect(connectorVisual({})).toEqual({ width: 1.25, opacity: 0.9 });
    expect(connectorVisual({ highlighted: true })).toEqual({ width: 2, opacity: 1 });
    expect(connectorVisual({ highlighted: true, level: 'compact', dense: true })).toEqual({ width: 2, opacity: 1 });
    const compact = connectorVisual({ level: 'compact' });
    expect(compact.width).toBe(1.25);
    expect(compact.opacity).toBeLessThan(0.9);
    expect(compact.opacity).toBeGreaterThan(0.7);
    const dense = connectorVisual({ dense: true });
    expect(dense.width).toBe(1.25);
    expect(dense.opacity).toBeLessThan(0.9);
    expect(dense.opacity).toBeGreaterThan(0.7);
    expect(connectorVisual({ level: 'compact', dense: true }).opacity).toBeLessThanOrEqual(compact.opacity);
  });

  test('la tolerancia táctil se convierte de pantalla a mundo para dar 24-32 dp de ancho', () => {
    expect(EDGE_HIT_TOLERANCE_SCREEN).toBe(16);
    expect(EDGE_HIT_TOLERANCE_SCREEN * 2).toBeGreaterThanOrEqual(24);
    expect(EDGE_HIT_TOLERANCE_SCREEN * 2).toBeLessThanOrEqual(32);
    expect(screenToleranceToWorld(16, 2)).toBe(8);
    expect(screenToleranceToWorld(16, 0.5)).toBe(32);
    // Nunca divide por un zoom degenerado.
    expect(screenToleranceToWorld(16, 0.05)).toBeCloseTo(16 / 0.15);
  });

  test('la holgura y el radio de esquina por defecto son 14 y 12', () => {
    expect(DEFAULT_ROUTE_CLEARANCE).toBe(14);
    expect(DEFAULT_ROUTE_CORNER_RADIUS).toBe(12);
    const a = { x: 0, y: 0, w: 236, h: 104 };
    const b = { x: 600, y: 0, w: 236, h: 104 };
    // Obstáculo a 12 u de la recta central (y=52): la holgura 14 obliga a rodearlo.
    const obstacle = { x: 350, y: 64, w: 60, h: 60 };
    const routed = routeEdge(a, b, [obstacle]);
    expect(routed.kind).toBe('detour');
    expect(routed.d).toContain('Q');
    // Con holgura 10 la misma recta no toca el obstáculo inflado y sigue recta.
    expect(routeEdge(a, b, [obstacle], { clearance: 10 }).kind).toBe('straight');
  });
});
