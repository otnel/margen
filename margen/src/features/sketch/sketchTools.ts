import {
  DEG_TO_RAD,
  RAD_TO_DEG,
  clamp,
  formatNumber,
  isFiniteBounds,
  isFiniteNumber,
  isFinitePoint,
  findSnapTarget,
  normalizeDeg,
  normalizeRad,
  snapPointToGrid,
  type Bounds,
  type Point,
} from '../../domain/geometry';
import type { SegmentElement } from '../../domain/types';

function assertPoint(point: Point, name: string): void {
  if (!isFinitePoint(point)) throw new Error(`${name} necesita coordenadas finitas.`);
}

export function formatMeasurement(value: number, unit = 'u'): string {
  return isFiniteNumber(value) ? `${formatNumber(value)} ${unit}`.trim() : `0 ${unit}`.trim();
}

export function formatAngle(deg: number): string {
  return `${formatNumber(isFiniteNumber(deg) ? deg : 0)}°`;
}

export interface Measurement {
  start: Point;
  end: Point;
  dx: number;
  dy: number;
  distance: number;
  angleRad: number;
  angleDeg: number;
  label: string;
  angleLabel: string;
}

/** Medición entre dos puntos en unidades del documento (sin escala física). */
export function measureBetween(start: Point, end: Point, unitLabel = 'u'): Measurement {
  assertPoint(start, 'Inicio');
  assertPoint(end, 'Fin');
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  const angleRad = normalizeRad(Math.atan2(dy, dx));
  const angleDeg = normalizeDeg(angleRad * RAD_TO_DEG);
  return {
    start: { x: start.x, y: start.y },
    end: { x: end.x, y: end.y },
    dx,
    dy,
    distance,
    angleRad,
    angleDeg,
    label: formatMeasurement(distance, unitLabel),
    angleLabel: formatAngle(angleDeg),
  };
}

export function measureSegment(el: SegmentElement, unitLabel = 'u'): Measurement {
  return measureBetween({ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 }, unitLabel);
}

export interface ProtractorMeasurement {
  vertex: Point;
  from: Point;
  to: Point;
  angleRad: number;
  angleDeg: number;
  label: string;
}

/** Ángulo interior no orientado (0–180°) entre dos rayos con vértice común. */
export function measureAngle(vertex: Point, from: Point, to: Point): ProtractorMeasurement {
  assertPoint(vertex, 'Vértice');
  assertPoint(from, 'Origen del ángulo');
  assertPoint(to, 'Destino del ángulo');
  const ax = from.x - vertex.x;
  const ay = from.y - vertex.y;
  const bx = to.x - vertex.x;
  const by = to.y - vertex.y;
  const al = Math.hypot(ax, ay);
  const bl = Math.hypot(bx, by);
  let angleRad = 0;
  if (al > 1e-9 && bl > 1e-9) {
    const cos = clamp((ax * bx + ay * by) / (al * bl), -1, 1);
    angleRad = Math.acos(cos);
  }
  const angleDeg = angleRad * RAD_TO_DEG;
  return {
    vertex: { x: vertex.x, y: vertex.y },
    from: { x: from.x, y: from.y },
    to: { x: to.x, y: to.y },
    angleRad,
    angleDeg,
    label: formatAngle(angleDeg),
  };
}

/** Punto a `length` unidades del origen en la dirección `angleDeg` (grados, y hacia abajo). */
export function pointAtAngle(origin: Point, angleDeg: number, length: number): Point {
  assertPoint(origin, 'Origen');
  if (!isFiniteNumber(angleDeg)) throw new Error('angleDeg debe ser un número finito.');
  if (!isFiniteNumber(length) || length < 0) throw new Error('La longitud debe ser un número finito no negativo.');
  const rad = normalizeRad(angleDeg * DEG_TO_RAD);
  return { x: origin.x + Math.cos(rad) * length, y: origin.y + Math.sin(rad) * length };
}

export interface GridLines {
  vertical: number[];
  horizontal: number[];
}

/**
 * Posiciones de líneas de cuadrícula dentro de [min, max] en múltiplos de `step`.
 * Devuelve [] si el paso es inválido o si se supera `maxLines` (evita superficies sin límite).
 */
export function gridLinePositions(min: number, max: number, step: number, maxLines = 400): number[] {
  if (!isFiniteNumber(min) || !isFiniteNumber(max) || !isFiniteNumber(step) || !isFiniteNumber(maxLines)) return [];
  if (step <= 0 || max <= min || maxLines < 1) return [];
  const first = Math.ceil(min / step) * step;
  if (first > max + 1e-9) return [];
  const count = Math.floor((max - first) / step + 1e-9) + 1;
  if (count < 1 || count > maxLines) return [];
  const positions: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const value = Math.round((first + i * step) * 1e9) / 1e9;
    positions.push(Object.is(value, -0) ? 0 : value);
  }
  return positions;
}

export function gridLines(bounds: Bounds, step: number, maxLines = 400): GridLines {
  if (!isFiniteBounds(bounds)) return { vertical: [], horizontal: [] };
  return {
    vertical: gridLinePositions(bounds.minX, bounds.maxX, step, maxLines),
    horizontal: gridLinePositions(bounds.minY, bounds.maxY, step, maxLines),
  };
}

export interface SnapRequest {
  point: Point;
  /** Objetivos de ajuste (extremos, centros, intersecciones). */
  targets?: readonly Point[];
  /** Tolerancia en unidades del documento para ajuste a puntos. */
  tolerance?: number;
  /** Cuadrícula opcional; null/undefined/invalida la desactiva. */
  gridSize?: number | null;
  gridOrigin?: Point;
}

export interface SnapOutcome {
  point: Point;
  kind: 'point' | 'grid' | 'free';
  targetIndex: number | null;
}

/** Ajusta un punto: primero a objetivos cercanos y luego a la cuadrícula opcional. */
export function snapDrawingPoint(request: SnapRequest): SnapOutcome {
  assertPoint(request.point, 'Punto');
  const tolerance = isFiniteNumber(request.tolerance) && request.tolerance >= 0 ? request.tolerance : 0;
  const hit = findSnapTarget(request.point, request.targets ?? [], tolerance);
  if (hit) return { point: hit.point, kind: 'point', targetIndex: hit.index };
  if (isFiniteNumber(request.gridSize) && request.gridSize > 0) {
    const origin = isFinitePoint(request.gridOrigin) ? request.gridOrigin : { x: 0, y: 0 };
    return {
      point: snapPointToGrid(request.point, request.gridSize, origin),
      kind: 'grid',
      targetIndex: null,
    };
  }
  return { point: { x: request.point.x, y: request.point.y }, kind: 'free', targetIndex: null };
}
