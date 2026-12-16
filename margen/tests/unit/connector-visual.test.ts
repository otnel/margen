import { describe, expect, test } from 'bun:test';
import {
  arrowPathFromBase,
  CONNECTOR_ARROW_HALF_WIDTH,
  CONNECTOR_ARROW_LENGTH,
  CONNECTOR_ARROW_PULL,
  CONNECTOR_DOT_RADIUS,
  connectorDotEndpoints,
  connectorEndpoints,
  connectorMarkerStrokeWidth,
  controlDistance,
  DEFAULT_ROUTE_CLEARANCE,
  DEFAULT_ROUTE_CORNER_RADIUS,
  dotPathD,
  edgeArrowD,
  routeEdge,
  sourceArrowBase,
  type Rect,
} from '../../src/features/canvas/layout';

function parseArrow(d: string): [[number, number], [number, number], [number, number]] {
  const parts = d.slice(1).split('L');
  expect(parts).toHaveLength(3);
  const points = parts.map((pair) => {
    const [x, y] = pair.trim().split(' ').map(Number);
    return [x, y] as [number, number];
  });
  return [points[0], points[1], points[2]];
}

function parseCurve(d: string) {
  const match = /^M([-\d.]+) ([-\d.]+)C([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)$/.exec(d);
  if (!match) throw new Error(`expected a cubic path, got ${d}`);
  const [p1x, p1y, c1x, c1y, c2x, c2y, p2x, p2y] = match.slice(1).map(Number);
  return { p1x, p1y, c1x, c1y, c2x, c2y, p2x, p2y };
}

function insideRect(p: { x: number; y: number }, r: Rect, inset = 0.75): boolean {
  return p.x > r.x + inset && p.x < r.x + r.w - inset && p.y > r.y + inset && p.y < r.y + r.h - inset;
}

function insideInflated(p: { x: number; y: number }, r: Rect, inflate: number): boolean {
  return p.x > r.x - inflate && p.x < r.x + r.w + inflate && p.y > r.y - inflate && p.y < r.y + r.h + inflate;
}

const horizontalA: Rect = { x: 0, y: 0, w: 236, h: 104 };
const horizontalB: Rect = { x: 600, y: 220, w: 236, h: 104 };

describe('puntas de flecha y trazos de marcador', () => {
  test('chevron abierto, simétrico respecto del eje y de tamaño constante en pantalla', () => {
    const ux = 0.6, uy = 0.8; // dirección normalizada (3-4-5)
    const d1 = arrowPathFromBase(200, 120, ux, uy, 1);
    const [left1, tip1, right1] = parseArrow(d1);
    expect(d1).not.toContain('Z');
    expect(d1).toMatch(/^M[^A-Z]+L[^A-Z]+L/);

    // La punta visible retrocede 0.8 px desde el ancla real.
    expect(Math.hypot(tip1[0] - 200, tip1[1] - 120)).toBeCloseTo(CONNECTOR_ARROW_PULL, 4);
    expect(tip1[0]).toBeCloseTo(200 - ux * CONNECTOR_ARROW_PULL, 4);
    expect(tip1[1]).toBeCloseTo(120 - uy * CONNECTOR_ARROW_PULL, 4);

    // Ambas alas equidistan de la punta y quedan simétricas respecto del eje.
    const leftDist = Math.hypot(left1[0] - 200, left1[1] - 120);
    const rightDist = Math.hypot(right1[0] - 200, right1[1] - 120);
    expect(leftDist).toBeCloseTo(rightDist, 4);
    expect(leftDist).toBeCloseTo(Math.hypot(CONNECTOR_ARROW_LENGTH, CONNECTOR_ARROW_HALF_WIDTH), 4);
    const midX = (left1[0] + right1[0]) / 2;
    const midY = (left1[1] + right1[1]) / 2;
    expect(midX).toBeCloseTo(200 - ux * CONNECTOR_ARROW_LENGTH, 4);
    expect(midY).toBeCloseTo(120 - uy * CONNECTOR_ARROW_LENGTH, 4);
    // El producto cruzado de (ala izquierda - centro) con la dirección es el semiancho.
    const wingX = left1[0] - midX;
    const wingY = left1[1] - midY;
    expect(Math.abs(wingX * uy - wingY * ux)).toBeCloseTo(CONNECTOR_ARROW_HALF_WIDTH, 4);
    expect(wingX * ux + wingY * uy).toBeCloseTo(0, 4);

    // Las medidas en mundo se dividen por el zoom (constantes en pantalla).
    const [, , right2] = parseArrow(arrowPathFromBase(200, 120, ux, uy, 2));
    const [, , right4] = parseArrow(arrowPathFromBase(200, 120, ux, uy, 4));
    expect(Math.hypot(right2[0] - 200, right2[1] - 120)).toBeCloseTo(rightDist / 2, 2);
    expect(Math.hypot(right4[0] - 200, right4[1] - 120)).toBeCloseTo(rightDist / 4, 2);
    // El zoom se acota al mínimo para no explotar la punta.
    const [, , clamped] = parseArrow(arrowPathFromBase(200, 120, ux, uy, 0.05));
    expect(Math.hypot(clamped[0] - 200, clamped[1] - 120)).toBeCloseTo(
      Math.hypot(CONNECTOR_ARROW_LENGTH, CONNECTOR_ARROW_HALF_WIDTH) / 0.15,
      2,
    );
  });

  test('el marcador es ligeramente más grueso que la línea', () => {
    expect(connectorMarkerStrokeWidth(1.25)).toBeCloseTo(1.6, 6);
    expect(connectorMarkerStrokeWidth(2)).toBeCloseTo(2.35, 6);
    expect(connectorMarkerStrokeWidth(1.5)).toBeCloseTo(1.85, 6);
    expect(connectorMarkerStrokeWidth(1.25) - 1.25).toBeCloseTo(0.35, 6);
  });

  test('la punta natural usa la tangente de la curva en t=1 y la inversa apunta al origen', () => {
    const curved = routeEdge(horizontalA, horizontalB);
    expect(curved.kind).toBe('curve');
    // Cara derecha de A hacia cara izquierda de B: tangente horizontal entrante.
    expect(curved.arrowBase.ux).toBeCloseTo(1, 6);
    expect(curved.arrowBase.uy).toBeCloseTo(0, 6);
    expect(curved.arrowBase.x).toBeCloseTo(horizontalB.x, 6);
    expect(curved.arrowBase.y).toBeCloseTo(horizontalB.y + horizontalB.h / 2, 6);
    expect(edgeArrowD(horizontalA, horizontalB, 1)).toBe(arrowPathFromBase(curved.arrowBase.x, curved.arrowBase.y, 1, 0, 1));

    const reverse = sourceArrowBase(curved);
    expect(reverse.x).toBeCloseTo(horizontalA.x + horizontalA.w, 6);
    expect(reverse.ux).toBeCloseTo(-1, 6);
    expect(reverse.uy).toBeCloseTo(0, 6);

    // En un desvío, la flecha del destino sigue el último segmento y la inversa el primero.
    const blocker: Rect = { x: 330, y: 20, w: 90, h: 140 };
    const detour = routeEdge(horizontalA, horizontalB, [blocker], {
      clearance: DEFAULT_ROUTE_CLEARANCE,
      cornerRadius: DEFAULT_ROUTE_CORNER_RADIUS,
    });
    expect(detour.kind).toBe('detour');
    expect(detour.arrowBase.x).toBeCloseTo(horizontalB.x, 6);
    expect(Math.abs(detour.arrowBase.ux)).toBeCloseTo(1, 6);
    const start = detour.start ?? detour.samples[0];
    const next = detour.samples[1];
    const len = Math.hypot(start.x - next.x, start.y - next.y) || 1;
    const sr = sourceArrowBase(detour);
    expect(sr.x).toBeCloseTo(start.x, 6);
    expect(sr.y).toBeCloseTo(start.y, 6);
    expect(sr.ux).toBeCloseTo((start.x - next.x) / len, 6);
    expect(sr.uy).toBeCloseTo((start.y - next.y) / len, 6);
    expect(sr.ux * (start.x - next.x) + sr.uy * (start.y - next.y)).toBeGreaterThan(0);
  });
});

describe('curvas con puertos desplazados', () => {
  test('salen y entran perpendiculares a las caras y no atraviesan las notas', () => {
    const route = routeEdge(horizontalA, horizontalB, [], { sourceOffset: 30, targetOffset: -30 });
    expect(route.kind).toBe('curve');
    const g = parseCurve(route.d);
    expect(g.p1x).toBeCloseTo(horizontalA.x + horizontalA.w, 2);
    expect(g.p2x).toBeCloseTo(horizontalB.x, 2);
    expect(g.p1y).toBeCloseTo(horizontalA.y + horizontalA.h / 2 + 30, 2);
    expect(g.p2y).toBeCloseTo(horizontalB.y + horizontalB.h / 2 - 30, 2);
    // Tangente saliente/entrante horizontal => perpendicular a las caras verticales.
    expect(g.c1y).toBeCloseTo(g.p1y, 2);
    expect(g.c2y).toBeCloseTo(g.p2y, 2);
    const expected = controlDistance(
      horizontalB.x - (horizontalA.x + horizontalA.w),
      g.p2y - g.p1y,
    );
    expect(Math.abs(g.c1x - g.p1x)).toBeCloseTo(expected, 2);
    expect(Math.abs(g.c2x - g.p2x)).toBeCloseTo(expected, 2);
    expect(g.c1x).toBeGreaterThan(g.p1x);
    expect(g.c2x).toBeLessThan(g.p2x);
    for (const p of route.samples) {
      expect(insideRect(p, horizontalA)).toBe(false);
      expect(insideRect(p, horizontalB)).toBe(false);
    }

    // Notas más próximas con puertos en extremos opuestos: la curva no corta las tarjetas.
    const closeA: Rect = { x: 0, y: 0, w: 236, h: 104 };
    const closeB: Rect = { x: 300, y: 200, w: 236, h: 104 };
    const close = routeEdge(closeA, closeB, [], { sourceOffset: 28, targetOffset: -28 });
    expect(close.kind).toBe('curve');
    const cg = parseCurve(close.d);
    // La geometría natural es vertical: tangentes verticales en ambas caras.
    expect(cg.c1x).toBeCloseTo(cg.p1x, 2);
    expect(cg.c2x).toBeCloseTo(cg.p2x, 2);
    for (const p of close.samples) {
      expect(insideRect(p, closeA)).toBe(false);
      expect(insideRect(p, closeB)).toBe(false);
    }
  });

  test('en caras horizontales la tangente es vertical y respeta el mismo crecimiento', () => {
    const bottom: Rect = { x: 120, y: 500, w: 236, h: 104 };
    const route = routeEdge(horizontalA, bottom, [], { sourceOffset: 24, targetOffset: -24 });
    expect(route.kind).toBe('curve');
    const g = parseCurve(route.d);
    expect(g.p1y).toBeCloseTo(horizontalA.y + horizontalA.h, 2);
    expect(g.p2y).toBeCloseTo(bottom.y, 2);
    // La banda compartida en x (120..236) centra la recta en 178; los puertos se desplazan 24.
    expect(g.p1x).toBeCloseTo(202, 2);
    expect(g.p2x).toBeCloseTo(154, 2);
    expect(g.c1x).toBeCloseTo(g.p1x, 2);
    expect(g.c2x).toBeCloseTo(g.p2x, 2);
    expect(g.c1y).toBeGreaterThan(g.p1y);
    expect(g.c2y).toBeLessThan(g.p2y);
    const expected = controlDistance(bottom.y - (horizontalA.y + horizontalA.h), g.p2x - g.p1x);
    expect(Math.abs(g.c1y - g.p1y)).toBeCloseTo(expected, 2);
    expect(Math.abs(g.c2y - g.p2y)).toBeCloseTo(expected, 2);
    expect(route.arrowBase.ux).toBeCloseTo(0, 6);
    expect(route.arrowBase.uy).toBeCloseTo(1, 6);
    for (const p of route.samples) {
      expect(insideRect(p, horizontalA)).toBe(false);
      expect(insideRect(p, bottom)).toBe(false);
    }
  });

  test('los manejadores crecen con el desplazamiento lateral a igualdad de hueco', () => {
    const centeredA: Rect = { x: 0, y: 0, w: 236, h: 104 };
    const nearB: Rect = { x: 300, y: 120, w: 236, h: 104 };
    const farB: Rect = { x: 300, y: 160, w: 236, h: 104 };
    const small = routeEdge(centeredA, nearB, [], { sourceOffset: 10, targetOffset: -10 });
    const large = routeEdge(centeredA, farB, [], { sourceOffset: 10, targetOffset: -10 });
    expect(small.kind).toBe('curve');
    expect(large.kind).toBe('curve');
    const sg = parseCurve(small.d);
    const lg = parseCurve(large.d);
    // Mismo hueco horizontal (300 - 236 = 64), mayor desfase vertical.
    expect(lg.p1x).toBeCloseTo(sg.p1x, 6);
    expect(lg.p2x).toBeCloseTo(sg.p2x, 6);
    expect(Math.abs(lg.p2y - lg.p1y)).toBeGreaterThan(Math.abs(sg.p2y - sg.p1y));
    expect(Math.abs(lg.c1x - lg.p1x)).toBeGreaterThan(Math.abs(sg.c1x - sg.p1x));
  });
});

describe('puntos de puerto sólidos', () => {
  test('radio 2.75 en mundo y trazo cerrado sin contorno', () => {
    expect(CONNECTOR_DOT_RADIUS).toBe(2.75);
    const d = dotPathD(40, 60);
    expect(d.startsWith('M37.25 60')).toBe(true);
    expect(d).toContain('a2.75 2.75');
    expect(d.endsWith('Z')).toBe(true);
  });

  test('la selección de puntos depende del tipo de conexión', () => {
    const route = routeEdge(horizontalA, horizontalB);
    const [start, end] = connectorEndpoints(route);
    // Simétrica: punto en ambos extremos.
    expect(connectorDotEndpoints({ directed: false }, route)).toEqual([start, end]);
    // Referencia simple o manual dirigida: solo origen; el destino lleva punta.
    expect(connectorDotEndpoints({ directed: true }, route)).toEqual([start]);
    expect(connectorDotEndpoints({ directed: true, reference: 'single' }, route)).toEqual([start]);
    // Referencia mutua: puntas en ambos extremos, sin puntos.
    expect(connectorDotEndpoints({ directed: true, reference: 'mutual' }, route)).toEqual([]);
    // Contradicción dirigida: sigue la regla dirigida (el marcador queda en la etiqueta).
    expect(connectorDotEndpoints({ directed: true }, route)).toHaveLength(1);
    expect(connectorDotEndpoints({ directed: false }, route)).toHaveLength(2);
    // Un puerto desplazado conserva exactamente el anclaje real de la ruta.
    const offsetRoute = routeEdge(horizontalA, horizontalB, [], { sourceOffset: 18, targetOffset: -12 });
    const [offsetStart, offsetEnd] = connectorEndpoints(offsetRoute);
    expect(connectorDotEndpoints({ directed: true }, offsetRoute)).toEqual([offsetStart]);
    expect(connectorDotEndpoints({ directed: false }, offsetRoute)).toEqual([offsetStart, offsetEnd]);
  });
});

describe('ruta de sugerencia', () => {
  test('rodea obstáculos con la holgura por defecto y llega a la cara destino', () => {
    const source: Rect = { x: 0, y: 0, w: 236, h: 104 };
    const target: Rect = { x: 700, y: 0, w: 236, h: 104 };
    const blocker: Rect = { x: 320, y: 20, w: 160, h: 140 };
    const route = routeEdge(source, target, [blocker], {
      clearance: DEFAULT_ROUTE_CLEARANCE,
      cornerRadius: DEFAULT_ROUTE_CORNER_RADIUS,
    });
    expect(route.kind).toBe('detour');
    expect(route.d).toContain('Q');
    for (const p of route.samples) {
      expect(insideInflated(p, blocker, DEFAULT_ROUTE_CLEARANCE - 0.01)).toBe(false);
    }
    expect(route.arrowBase.x).toBeCloseTo(target.x, 6);
    expect(route.arrowBase.ux).toBeCloseTo(1, 6);
    expect(route.arrowBase.uy).toBeCloseTo(0, 6);
    // La punta de la sugerencia usa el mismo chevron abierto y escala en pantalla.
    const arrow = arrowPathFromBase(route.arrowBase.x, route.arrowBase.y, route.arrowBase.ux, route.arrowBase.uy, 1.5);
    expect(arrow).toMatch(/^M[^A-Z]+L[^A-Z]+L/);
    expect(arrow).not.toContain('Z');
  });
});
