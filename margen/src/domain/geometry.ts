import type { ArcElement, CircleElement, GeometryElement, SegmentElement } from './types';
import { newId } from './ids';

/** Ángulos en radianes internamente. Eje +x hacia la derecha, +y hacia abajo (pantalla). */
export const TAU = Math.PI * 2;
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
export const MIN_RADIUS = 0.01;
export const MAX_RADIUS = 1_000_000;
export const MAX_COORD = 1_000_000;
export const DEFAULT_GRID_SIZE = 50;
export const DEFAULT_ANGLE_SNAP_DEG = 15;
export const DEFAULT_ANGLE_SNAP_TOLERANCE_DEG = 4;
export const DEFAULT_DUPLICATE_OFFSET = 16;
const EPS = 1e-9;

export interface Point {
  x: number;
  y: number;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function assertFiniteNumber(value: unknown, name = 'Valor'): asserts value is number {
  if (!isFiniteNumber(value)) throw new Error(`${name} debe ser un número finito.`);
}

export function isFinitePoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const pt = value as Record<string, unknown>;
  return isFiniteNumber(pt.x) && isFiniteNumber(pt.y);
}

export function assertFinitePoint(point: unknown, name = 'Punto'): asserts point is Point {
  if (!isFinitePoint(point)) throw new Error(`${name} necesita coordenadas finitas.`);
}

function assertFinite(name: string, value: number): void {
  assertFiniteNumber(value, name);
}

function assertCoord(name: string, value: number): void {
  assertFinite(name, value);
  if (Math.abs(value) > MAX_COORD) throw new Error(`${name} está fuera del rango permitido.`);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Normaliza radianes a [0, 2π). */
export function normalizeRad(rad: number): number {
  if (!isFiniteNumber(rad)) return 0;
  const r = rad % TAU;
  return r < 0 ? r + TAU : Object.is(r, -0) ? 0 : r;
}

/** Normaliza grados a [0, 360). */
export function normalizeDeg(deg: number): number {
  if (!isFiniteNumber(deg)) return 0;
  const d = deg % 360;
  return d < 0 ? d + 360 : Object.is(d, -0) ? 0 : d;
}

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function arcPoint(cx: number, cy: number, r: number, angleRad: number): Point {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
}

// ---------------------------------------------------------------------------
// Creación y validación de entidades geométricas
// ---------------------------------------------------------------------------

export function createSegment(x1: number, y1: number, x2: number, y2: number, id?: string): SegmentElement {
  assertCoord('x1', x1);
  assertCoord('y1', y1);
  assertCoord('x2', x2);
  assertCoord('y2', y2);
  if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) throw new Error('El segmento necesita una longitud mayor que cero.');
  return { id: id ?? newId('geo'), type: 'segment', x1, y1, x2, y2 };
}

export function createCircle(cx: number, cy: number, r: number, id?: string): CircleElement {
  assertCoord('cx', cx);
  assertCoord('cy', cy);
  assertFinite('r', r);
  if (r < MIN_RADIUS) throw new Error('El radio debe ser mayor que cero.');
  if (r > MAX_RADIUS) throw new Error('El radio es demasiado grande.');
  return { id: id ?? newId('geo'), type: 'circle', cx, cy, r };
}

export function createArc(cx: number, cy: number, r: number, startRad: number, sweepRad: number, id?: string): ArcElement {
  assertCoord('cx', cx);
  assertCoord('cy', cy);
  assertFinite('r', r);
  assertFinite('startRad', startRad);
  assertFinite('sweepRad', sweepRad);
  if (r < MIN_RADIUS) throw new Error('El radio debe ser mayor que cero.');
  if (r > MAX_RADIUS) throw new Error('El radio es demasiado grande.');
  if (Math.abs(sweepRad) < 1e-9) throw new Error('El arco necesita una apertura distinta de cero.');
  if (Math.abs(sweepRad) > TAU + 1e-6) throw new Error('La apertura de un arco no puede superar 360°.');
  const sweep = clamp(sweepRad, -TAU, TAU);
  return { id: id ?? newId('geo'), type: 'arc', cx, cy, r, startRad: normalizeRad(startRad), sweepRad: sweep };
}

export function validateElement(element: GeometryElement): string | null {
  try {
    if (element.type === 'segment') createSegment(element.x1, element.y1, element.x2, element.y2, element.id);
    else if (element.type === 'circle') createCircle(element.cx, element.cy, element.r, element.id);
    else if (element.type === 'arc') createArc(element.cx, element.cy, element.r, element.startRad, element.sweepRad, element.id);
    else return 'Tipo de elemento desconocido.';
    if (typeof element.id !== 'string' || !element.id) return 'El elemento necesita un identificador.';
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Elemento geométrico inválido.';
  }
}

/** Convierte datos no confiables (importación) en una entidad válida o null. */
export function sanitizeElement(raw: unknown): GeometryElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.length > 0 && obj.id.length <= 128 ? obj.id : undefined;
  try {
    if (obj.type === 'segment') {
      return createSegment(obj.x1 as number, obj.y1 as number, obj.x2 as number, obj.y2 as number, id);
    }
    if (obj.type === 'circle') {
      return createCircle(obj.cx as number, obj.cy as number, obj.r as number, id);
    }
    if (obj.type === 'arc') {
      return createArc(obj.cx as number, obj.cy as number, obj.r as number, obj.startRad as number, obj.sweepRad as number, id);
    }
  } catch {
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Medidas y geometría de segmentos
// ---------------------------------------------------------------------------

export function segmentLength(el: SegmentElement): number {
  return Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
}

export function segmentAngleRad(el: SegmentElement): number {
  return Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
}

export function segmentAngleDeg(el: SegmentElement): number {
  return normalizeDeg(radToDeg(segmentAngleRad(el)));
}

export function segmentMidpoint(el: SegmentElement): Point {
  return { x: (el.x1 + el.x2) / 2, y: (el.y1 + el.y2) / 2 };
}

/** Punto sobre el segmento con parámetro t en [0, 1]. */
export function segmentPointAt(el: SegmentElement, t: number): Point {
  const f = isFiniteNumber(t) ? clamp(t, 0, 1) : 0;
  return { x: el.x1 + (el.x2 - el.x1) * f, y: el.y1 + (el.y2 - el.y1) * f };
}

/** Proyección ortogonal de un punto sobre la recta infinita que pasa por a y b. */
export function projectPointOnLine(p: Point, a: Point, b: Point): { point: Point; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return { point: { x: a.x, y: a.y }, t: 0 };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  return { point: { x: a.x + dx * t, y: a.y + dy * t }, t };
}

export function distancePointToSegment(p: Point, a: Point, b: Point): number {
  return distance(p, clampProjection(p, a, b));
}

/** Alias corto de distancePointToSegment. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  return distancePointToSegment(p, a, b);
}

function clampProjection(p: Point, a: Point, b: Point): Point {
  // projectPointOnLine espera una recta; para el segmento acotamos t manualmente.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return a;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  return { x: a.x + dx * t, y: a.y + dy * t };
}

// ---------------------------------------------------------------------------
// Arcos
// ---------------------------------------------------------------------------

/** Indica si un ángulo pertenece al arco (barrido firmado, con manejo de cruce por 0°). */
export function angleOnArc(angleRad: number, startRad: number, sweepRad: number, eps = 1e-7): boolean {
  if (Math.abs(sweepRad) >= TAU - eps) return true;
  const delta = normalizeRad(angleRad - startRad);
  if (sweepRad > 0) return delta <= sweepRad + eps;
  return delta >= TAU + sweepRad - eps || delta <= eps;
}

export function arcStartPoint(el: Pick<ArcElement, 'cx' | 'cy' | 'r' | 'startRad'>): Point {
  return arcPoint(el.cx, el.cy, el.r, el.startRad);
}

export function arcEndPoint(el: Pick<ArcElement, 'cx' | 'cy' | 'r' | 'startRad' | 'sweepRad'>): Point {
  return arcPoint(el.cx, el.cy, el.r, el.startRad + el.sweepRad);
}

/** Punto sobre el arco con parámetro t en [0, 1] a lo largo del barrido firmado. */
export function arcPointAt(
  el: Pick<ArcElement, 'cx' | 'cy' | 'r' | 'startRad' | 'sweepRad'>,
  t: number,
): Point {
  const f = isFiniteNumber(t) ? clamp(t, 0, 1) : 0;
  return arcPoint(el.cx, el.cy, el.r, el.startRad + el.sweepRad * f);
}

export function arcMidpoint(el: Pick<ArcElement, 'cx' | 'cy' | 'r' | 'startRad' | 'sweepRad'>): Point {
  return arcPointAt(el, 0.5);
}

// ---------------------------------------------------------------------------
// Representación SVG y hit testing
// ---------------------------------------------------------------------------

export function formatNumber(value: number): string {
  if (!isFiniteNumber(value)) return '0';
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function segmentPath(el: SegmentElement): string {
  return `M${formatNumber(el.x1)} ${formatNumber(el.y1)}L${formatNumber(el.x2)} ${formatNumber(el.y2)}`;
}

export function circlePath(el: CircleElement): string {
  const { cx, cy, r } = el;
  const left = formatNumber(cx - r);
  const right = formatNumber(cx + r);
  const y = formatNumber(cy);
  const rr = formatNumber(r);
  return `M${left} ${y}A${rr} ${rr} 0 1 0 ${right} ${y}A${rr} ${rr} 0 1 0 ${left} ${y}Z`;
}

export function arcPath(el: ArcElement): string {
  if (Math.abs(el.sweepRad) >= TAU - 1e-9) {
    return circlePath({ id: el.id, type: 'circle', cx: el.cx, cy: el.cy, r: el.r });
  }
  const start = arcStartPoint(el);
  const end = arcEndPoint(el);
  const largeArc = Math.abs(el.sweepRad) > Math.PI ? 1 : 0;
  const sweepFlag = el.sweepRad > 0 ? 1 : 0;
  const r = formatNumber(el.r);
  return `M${formatNumber(start.x)} ${formatNumber(start.y)}A${r} ${r} 0 ${largeArc} ${sweepFlag} ${formatNumber(end.x)} ${formatNumber(end.y)}`;
}

export function elementPath(el: GeometryElement): string {
  switch (el.type) {
    case 'segment':
      return segmentPath(el);
    case 'circle':
      return circlePath(el);
    case 'arc':
      return arcPath(el);
  }
}

/** Distancia mínima de un punto a la geometría del elemento. */
export function distancePointToElement(p: Point, el: GeometryElement): number {
  if (el.type === 'segment') {
    return distancePointToSegment(p, { x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 });
  }
  const d = Math.hypot(p.x - el.cx, p.y - el.cy);
  if (el.type === 'circle') return Math.abs(d - el.r);
  const angle = Math.atan2(p.y - el.cy, p.x - el.cx);
  if (angleOnArc(angle, el.startRad, el.sweepRad)) return Math.abs(d - el.r);
  const start = arcStartPoint(el);
  const end = arcEndPoint(el);
  return Math.min(distance(p, start), distance(p, end));
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Bounds finitos con ancho y alto positivos. */
export function isFiniteBounds(value: unknown): value is Bounds {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  return (
    isFiniteNumber(b.minX) && isFiniteNumber(b.minY) &&
    isFiniteNumber(b.maxX) && isFiniteNumber(b.maxY) &&
    b.maxX > b.minX && b.maxY > b.minY
  );
}

export function clampToBounds(p: Point, bounds: Bounds): Point {
  return { x: clamp(p.x, bounds.minX, bounds.maxX), y: clamp(p.y, bounds.minY, bounds.maxY) };
}

export function elementBounds(el: GeometryElement): Bounds {
  if (el.type === 'segment') {
    return {
      minX: Math.min(el.x1, el.x2),
      minY: Math.min(el.y1, el.y2),
      maxX: Math.max(el.x1, el.x2),
      maxY: Math.max(el.y1, el.y2),
    };
  }
  if (el.type === 'circle') {
    return { minX: el.cx - el.r, minY: el.cy - el.r, maxX: el.cx + el.r, maxY: el.cy + el.r };
  }
  const points: Point[] = [arcStartPoint(el), arcEndPoint(el)];
  for (const cardinal of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    if (angleOnArc(cardinal, el.startRad, el.sweepRad)) {
      points.push(arcPoint(el.cx, el.cy, el.r, cardinal));
    }
  }
  const xs = points.map((pt) => pt.x);
  const ys = points.map((pt) => pt.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

export function moveElement(el: GeometryElement, dx: number, dy: number): GeometryElement {
  assertFinite('dx', dx);
  assertFinite('dy', dy);
  if (el.type === 'segment') return { ...el, x1: el.x1 + dx, y1: el.y1 + dy, x2: el.x2 + dx, y2: el.y2 + dy };
  return { ...el, cx: el.cx + dx, cy: el.cy + dy };
}

/**
 * Copia un elemento con un identificador nuevo y lo desplaza.
 * Un número desplaza ambos ejes; por defecto 16 unidades.
 */
export function duplicateElement(
  el: GeometryElement,
  offset: number | Point = DEFAULT_DUPLICATE_OFFSET,
  id?: string,
): GeometryElement {
  const dx = typeof offset === 'number' ? offset : offset?.x;
  const dy = typeof offset === 'number' ? offset : offset?.y;
  assertFinite('dx', dx);
  assertFinite('dy', dy);
  const copy: GeometryElement = { ...el, id: id ?? newId('geo') };
  return moveElement(copy, dx, dy);
}

/** Distancia mínima a la geometría del elemento dentro de la tolerancia. */
export function hitTestElement(el: GeometryElement, point: Point, tolerance = 0): boolean {
  if (!isFinitePoint(point) || !isFiniteNumber(tolerance) || tolerance < 0) return false;
  return distancePointToElement(point, el) <= tolerance + EPS;
}

/** Elemento más reciente (último dibujado) que toca el punto, o null. */
export function elementAtPoint(
  elements: readonly GeometryElement[],
  point: Point,
  tolerance = 0,
): GeometryElement | null {
  if (!isFinitePoint(point) || !isFiniteNumber(tolerance) || tolerance < 0) return null;
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    if (hitTestElement(elements[i], point, tolerance)) return elements[i];
  }
  return null;
}

export function elementCenter(el: GeometryElement): Point {
  return el.type === 'segment' ? segmentMidpoint(el) : { x: el.cx, y: el.cy };
}

/** Puntos útiles para snapping: extremos, centros y cardinales del elemento. */
export function elementSnapPoints(el: GeometryElement): Point[] {
  if (el.type === 'segment') {
    return [{ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 }];
  }
  if (el.type === 'circle') {
    return [
      { x: el.cx, y: el.cy },
      { x: el.cx + el.r, y: el.cy },
      { x: el.cx - el.r, y: el.cy },
      { x: el.cx, y: el.cy + el.r },
      { x: el.cx, y: el.cy - el.r },
    ];
  }
  const points: Point[] = [{ x: el.cx, y: el.cy }, arcStartPoint(el), arcEndPoint(el)];
  for (const cardinal of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    if (angleOnArc(cardinal, el.startRad, el.sweepRad)) {
      points.push(arcPoint(el.cx, el.cy, el.r, cardinal));
    }
  }
  return points;
}

export function collectSnapTargets(elements: readonly GeometryElement[]): Point[] {
  const targets: Point[] = [];
  for (const el of elements) targets.push(...elementSnapPoints(el));
  return targets;
}

export function elementLabel(el: GeometryElement): string {
  if (el.type === 'segment') return `Segmento de ${formatNumber(segmentLength(el))} u · ${formatNumber(segmentAngleDeg(el))}°`;
  if (el.type === 'circle') return `Círculo de radio ${formatNumber(el.r)} u`;
  return `Arco de radio ${formatNumber(el.r)} u · ${formatNumber(Math.abs(radToDeg(el.sweepRad)))}°`;
}

// ---------------------------------------------------------------------------
// Ajuste (snapping): puntos, cuadrícula y ángulos
// ---------------------------------------------------------------------------

export interface SnapTargetHit {
  point: Point;
  index: number;
  distance: number;
}

/** Objetivo más cercano dentro de la tolerancia, o null. Los empates conservan el primero. */
export function findSnapTarget(
  point: Point,
  targets: readonly Point[],
  tolerance: number,
): SnapTargetHit | null {
  if (!isFinitePoint(point) || !isFiniteNumber(tolerance) || tolerance < 0 || !Array.isArray(targets)) return null;
  let best: SnapTargetHit | null = null;
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i];
    if (!isFinitePoint(target)) continue;
    const d = distance(point, target);
    if (d <= tolerance + EPS && (best === null || d < best.distance)) {
      best = { point: { x: target.x, y: target.y }, index: i, distance: d };
    }
  }
  return best;
}

/** Devuelve el objetivo más cercano dentro de la tolerancia o una copia del punto original. */
export function snapPoint(point: Point, targets: readonly Point[], tolerance: number): Point {
  const hit = findSnapTarget(point, targets, tolerance);
  return hit ? hit.point : { x: point.x, y: point.y };
}

export function snapPointToGrid(point: Point, gridSize: number, origin: Point = { x: 0, y: 0 }): Point {
  assertFinitePoint(point, 'Punto');
  assertFinitePoint(origin, 'Origen');
  assertFiniteNumber(gridSize, 'gridSize');
  if (gridSize <= 0) throw new Error('La cuadrícula debe tener un tamaño mayor que cero.');
  const snap = (value: number, base: number) => base + Math.round((value - base) / gridSize) * gridSize;
  return { x: snap(point.x, origin.x), y: snap(point.y, origin.y) };
}

export interface AngleSnap {
  angleRad: number;
  angleDeg: number;
  snapped: boolean;
}

/** Cuantiza siempre al múltiplo más cercano de stepDeg, normalizado a [0, 2π). */
export function quantizeAngleRad(rad: number, stepDeg: number = DEFAULT_ANGLE_SNAP_DEG): number {
  assertFiniteNumber(rad, 'rad');
  assertFiniteNumber(stepDeg, 'stepDeg');
  if (stepDeg <= 0) return normalizeRad(rad);
  return normalizeRad(degToRad(Math.round(radToDeg(rad) / stepDeg) * stepDeg));
}

/** Ajusta el ángulo al múltiplo más cercano solo si está dentro de toleranceDeg. */
export function snapAngleRad(
  rad: number,
  stepDeg: number = DEFAULT_ANGLE_SNAP_DEG,
  toleranceDeg: number = DEFAULT_ANGLE_SNAP_TOLERANCE_DEG,
): AngleSnap {
  assertFiniteNumber(rad, 'rad');
  assertFiniteNumber(stepDeg, 'stepDeg');
  assertFiniteNumber(toleranceDeg, 'toleranceDeg');
  const normalized = normalizeRad(rad);
  if (stepDeg <= 0 || toleranceDeg < 0) {
    return { angleRad: normalized, angleDeg: radToDeg(normalized), snapped: false };
  }
  const deg = radToDeg(normalized);
  const nearest = Math.round(deg / stepDeg) * stepDeg;
  let delta = deg - nearest;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  if (Math.abs(delta) > toleranceDeg + EPS) {
    return { angleRad: normalized, angleDeg: deg, snapped: false };
  }
  return {
    angleRad: normalizeRad(degToRad(nearest)),
    angleDeg: normalizeDeg(nearest),
    snapped: true,
  };
}

export function snapAngleDeg(
  deg: number,
  stepDeg: number = DEFAULT_ANGLE_SNAP_DEG,
  toleranceDeg: number = DEFAULT_ANGLE_SNAP_TOLERANCE_DEG,
): AngleSnap {
  assertFiniteNumber(deg, 'deg');
  return snapAngleRad(degToRad(deg), stepDeg, toleranceDeg);
}

export interface PointAngleSnap extends AngleSnap {
  point: Point;
}

/** Ajusta la dirección desde origin manteniendo la distancia radial. */
export function snapPointToAngle(
  origin: Point,
  point: Point,
  stepDeg: number = DEFAULT_ANGLE_SNAP_DEG,
  toleranceDeg: number = DEFAULT_ANGLE_SNAP_TOLERANCE_DEG,
): PointAngleSnap {
  assertFinitePoint(origin, 'Origen');
  assertFinitePoint(point, 'Punto');
  const angleRad = normalizeRad(Math.atan2(point.y - origin.y, point.x - origin.x));
  const radius = distance(origin, point);
  if (radius < EPS) {
    return {
      point: { x: origin.x, y: origin.y },
      angleRad,
      angleDeg: radToDeg(angleRad),
      snapped: false,
    };
  }
  const snapped = snapAngleRad(angleRad, stepDeg, toleranceDeg);
  if (!snapped.snapped) return { ...snapped, point: { x: point.x, y: point.y } };
  return {
    ...snapped,
    point: {
      x: origin.x + Math.cos(snapped.angleRad) * radius,
      y: origin.y + Math.sin(snapped.angleRad) * radius,
    },
  };
}

/** Proyección ortogonal sobre la recta que pasa por origin con dirección angleRad. */
export function projectPointAtAngle(origin: Point, point: Point, angleRad: number): Point {
  assertFinitePoint(origin, 'Origen');
  assertFinitePoint(point, 'Punto');
  assertFiniteNumber(angleRad, 'angleRad');
  const ux = Math.cos(angleRad);
  const uy = Math.sin(angleRad);
  const t = (point.x - origin.x) * ux + (point.y - origin.y) * uy;
  return { x: origin.x + ux * t, y: origin.y + uy * t };
}

// ---------------------------------------------------------------------------
// Guías efímeras: regla y compás (nunca se persisten como contenido)
// ---------------------------------------------------------------------------

export interface RulerGuide {
  p1: Point;
  p2: Point;
}

export function rulerFromParams(x: number, y: number, length: number, angleDeg: number): RulerGuide {
  assertCoord('x', x);
  assertCoord('y', y);
  assertFinite('length', length);
  assertFinite('angleDeg', angleDeg);
  if (length < MIN_RADIUS) throw new Error('La longitud debe ser mayor que cero.');
  const rad = degToRad(angleDeg);
  return {
    p1: { x, y },
    p2: { x: x + Math.cos(rad) * length, y: y + Math.sin(rad) * length },
  };
}

export function rulerParams(guide: RulerGuide): { x: number; y: number; length: number; angleDeg: number } {
  const length = distance(guide.p1, guide.p2);
  const angleDeg = normalizeDeg(radToDeg(Math.atan2(guide.p2.y - guide.p1.y, guide.p2.x - guide.p1.x)));
  return { x: guide.p1.x, y: guide.p1.y, length, angleDeg };
}

/** Proyecta un punto sobre la recta infinita de la regla (para trazar un segmento restringido). */
export function projectOnRuler(p: Point, guide: RulerGuide): Point {
  return projectPointOnLine(p, guide.p1, guide.p2).point;
}

export function rulerHandleAt(p: Point, guide: RulerGuide, tolerance: number): 'p1' | 'p2' | null {
  if (distance(p, guide.p1) <= tolerance) return 'p1';
  if (distance(p, guide.p2) <= tolerance) return 'p2';
  return null;
}

export function defaultRulerGuide(width: number, height: number): RulerGuide {
  const cx = width / 2;
  const cy = height / 2;
  return { p1: { x: cx - 200, y: cy }, p2: { x: cx + 200, y: cy } };
}

export interface CompassGuide {
  cx: number;
  cy: number;
  r: number;
  arc: boolean;
  startDeg: number;
  sweepDeg: number;
}

export function defaultCompassGuide(width: number, height: number): CompassGuide {
  return { cx: width / 2, cy: height / 2, r: Math.min(width, height) * 0.18, arc: false, startDeg: -90, sweepDeg: 180 };
}

export function compassGuideToElement(guide: CompassGuide, id?: string): GeometryElement {
  if (guide.arc) {
    return createArc(guide.cx, guide.cy, guide.r, degToRad(guide.startDeg), degToRad(guide.sweepDeg), id);
  }
  return createCircle(guide.cx, guide.cy, guide.r, id);
}

export function compassFromDrag(center: Point, edge: Point, base?: CompassGuide): CompassGuide {
  const fallback = base ?? { cx: center.x, cy: center.y, r: 100, arc: false, startDeg: -90, sweepDeg: 180 };
  return { ...fallback, cx: center.x, cy: center.y, r: Math.max(MIN_RADIUS, distance(center, edge)) };
}

export function defaultCompassArcGuide(cx: number, cy: number, r: number, startDeg: number, sweepDeg: number): CompassGuide {
  return { cx, cy, r, arc: true, startDeg, sweepDeg };
}

/** Puntos de manejadores del compás en coordenadas de documento. */
export function compassHandles(guide: CompassGuide): { center: Point; radius: Point; start: Point; end: Point } {
  const center = { x: guide.cx, y: guide.cy };
  const startRad = degToRad(guide.startDeg);
  const sweepRad = degToRad(guide.sweepDeg);
  return {
    center,
    radius: arcPoint(guide.cx, guide.cy, guide.r, startRad - Math.PI / 2),
    start: arcPoint(guide.cx, guide.cy, guide.r, startRad),
    end: arcPoint(guide.cx, guide.cy, guide.r, startRad + sweepRad),
  };
}

export function compassHandleAt(p: Point, guide: CompassGuide, tolerance: number): 'center' | 'radius' | 'start' | 'end' | null {
  const h = compassHandles(guide);
  if (distance(p, h.center) <= tolerance) return 'center';
  if (distance(p, h.radius) <= tolerance) return 'radius';
  if (guide.arc) {
    if (distance(p, h.start) <= tolerance) return 'start';
    if (distance(p, h.end) <= tolerance) return 'end';
  }
  return null;
}

/** Move both ruler endpoints together: length and angle are invariant. */
export function translateRuler(guide: RulerGuide, dx: number, dy: number): RulerGuide {
  return { p1: { x: guide.p1.x + dx, y: guide.p1.y + dy }, p2: { x: guide.p2.x + dx, y: guide.p2.y + dy } };
}

/** Integrate successive pointer angles without a discontinuity at 0/360°. */
export function advanceCompassSweep(sweep: number, previousAngle: number, nextAngle: number): number {
  const delta = ((nextAngle - previousAngle) % 360 + 540) % 360 - 180;
  const next = clamp(sweep + delta, -360, 360);
  return Math.abs(next) < 1 ? (next < 0 ? -1 : 1) : next;
}
