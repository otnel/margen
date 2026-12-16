import type { CameraState, NoteWithPlacement } from '@/domain/types';
import { composeNote, type NoteRenderLevel } from './composition';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 2.5;

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

// ---------------------------------------------------------------------------
// Composición de notas y geometría del mundo
// ---------------------------------------------------------------------------

/** Altura estimada por el sistema de composición; onLayout la corrige en detalle. */
export function estimateNodeHeight(note: Pick<NoteWithPlacement, 'body' | 'attachmentCount' | 'imageUri' | 'hasSketch' | 'sketchAttachmentId'>): number {
  return composeNote(note).estimatedHeight;
}

export function noteHeight(note: NoteWithPlacement, _level: NoteRenderLevel = 'detail'): number {
  const comp = composeNote(note);
  return note.placement.height > 20 ? note.placement.height : comp.estimatedHeight;
}

/** Rectángulo visible de una nota: ancho editorial según contenido + alto medido o compacto. */
export function rectForNote(note: NoteWithPlacement, level: NoteRenderLevel = 'detail'): Rect {
  const comp = composeNote(note);
  const h = noteHeight(note, level);
  return { x: note.placement.x, y: note.placement.y, w: comp.width, h };
}

type SpotNote = Pick<NoteWithPlacement, 'placement'> & Partial<Pick<NoteWithPlacement, 'body' | 'attachmentCount' | 'imageUri' | 'hasSketch' | 'sketchAttachmentId'>>;

/** Ancho máximo de una nota compuesta; cota superior segura para descartar por X sin componer. */
export const MAX_NOTE_COMPOSITE_WIDTH = 292;

/** Índice espacial opcional aceptado por `findFreeSpot` (SpatialIndex o solo el mapa de rectángulos). */
export type FreeSpotSpatial =
  | ReadonlyMap<string, Rect>
  | { rects: ReadonlyMap<string, Rect>; all?: readonly (SpotNote & { id: string })[] };

function composeSpotNote(note: SpotNote) {
  return typeof note.body === 'string' ? composeNote({
    body: note.body, attachmentCount: note.attachmentCount ?? 0,
    imageUri: note.imageUri ?? null, hasSketch: note.hasSketch,
    sketchAttachmentId: note.sketchAttachmentId,
  }) : null;
}

/** Busca una posición libre (sin solapar notas) cerca del punto deseado. */
export function findFreeSpot(
  notes: SpotNote[],
  x: number,
  y: number,
  width = 236,
  estimatedHeight = 96,
  spatial?: FreeSpotSpatial,
): { x: number; y: number } {
  const gap = 24;
  // At the requested x, each existing footprint forbids a vertical interval
  // for the new note's top edge. Merge intervals once, then pick the nearest
  // legal position. No arbitrary retry limit, no rearrangement of other notes.
  const forbidden: {start:number; end:number}[] = [];
  const rectMap: ReadonlyMap<string, Rect> | null = spatial
    ? ('rects' in spatial ? spatial.rects : spatial)
    : null;
  if (spatial && rectMap) {
    const all = 'all' in spatial ? spatial.all : undefined;
    if (all) {
      for (const note of all) {
        const r = rectMap.get(note.id);
        const w = r ? r.w : Math.max(note.placement.width, MAX_NOTE_COMPOSITE_WIDTH);
        if (x >= note.placement.x + w + gap || x + width + gap <= note.placement.x) continue;
        const comp = composeSpotNote(note);
        const h = Math.max(note.placement.height, comp?.estimatedHeight ?? 0);
        forbidden.push({ start: note.placement.y - estimatedHeight - gap, end: note.placement.y + h + gap });
      }
    } else {
      const byId = new Map<string, SpotNote & { id?: string }>();
      for (const note of notes as readonly (SpotNote & { id?: string })[]) {
        if (note.id) byId.set(note.id, note);
      }
      for (const [id, r] of rectMap) {
        const note = byId.get(id);
        const w = r.w;
        const nx = note ? note.placement.x : r.x;
        if (x >= nx + w + gap || x + width + gap <= nx) continue;
        if (note) {
          const comp = composeSpotNote(note);
          const h = Math.max(note.placement.height, comp?.estimatedHeight ?? 0);
          forbidden.push({ start: note.placement.y - estimatedHeight - gap, end: note.placement.y + h + gap });
        } else {
          forbidden.push({ start: r.y - estimatedHeight - gap, end: r.y + r.h + gap });
        }
      }
    }
  } else {
    for (const note of notes) {
      // Cheap X rejection before composing: no composition width exceeds the bound.
      const bound = Math.max(note.placement.width, MAX_NOTE_COMPOSITE_WIDTH);
      if (x >= note.placement.x + bound + gap || x + width + gap <= note.placement.x) continue;
      const comp = composeSpotNote(note);
      const w = comp?.width ?? note.placement.width;
      const h = Math.max(note.placement.height, comp?.estimatedHeight ?? 0);
      if (x >= note.placement.x + w + gap || x + width + gap <= note.placement.x) continue;
      forbidden.push({start:note.placement.y-estimatedHeight-gap,end:note.placement.y+h+gap});
    }
  }
  forbidden.sort((a,b)=>a.start-b.start || a.end-b.end);
  const merged: typeof forbidden = [];
  for (const interval of forbidden) {
    const last = merged[merged.length-1];
    if (last && interval.start < last.end) last.end = Math.max(last.end,interval.end);
    else merged.push({...interval});
  }
  const occupied = merged.find(interval=>y>interval.start && y<interval.end);
  if (!occupied) return {x,y};
  // Prefer downward in a tie; otherwise preserve proximity to the touch.
  return {x,y:y-occupied.start < occupied.end-y ? occupied.start : occupied.end};
}

export interface FitViewport {
  width: number;
  height: number;
  top: number;
  bottom: number;
  side: number;
}

/** Calcula la cámara que encuadra todas las notas dentro del área visible. */
export function computeFitCamera(notes: NoteWithPlacement[], viewport: FitViewport, allowZoomIn = true): CameraState {
  if (!notes.length) return { x: 0, y: 0, z: 1 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of notes) {
    const r = rectForNote(n);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  const availW = Math.max(120, viewport.width - viewport.side * 2);
  const availH = Math.max(120, viewport.height - viewport.top - viewport.bottom);
  const contentW = Math.max(1, maxX - minX);
  const contentH = Math.max(1, maxY - minY);
  const fitZ = Math.min(availW / contentW, availH / contentH);
  const z = clampZoom(Math.min(allowZoomIn ? 1.15 : 1, fitZ));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    z,
    x: viewport.width / 2 - cx * z,
    y: viewport.top + availH / 2 - cy * z,
  };
}

/** Cámara que centra una nota en el viewport conservando el zoom actual. */
export function cameraCenteredOnNote(note: NoteWithPlacement, viewport: { width: number; height: number; top: number; bottom: number }, zoom: number): CameraState {
  const z = clampZoom(Math.max(zoom, 0.8));
  const r = rectForNote(note);
  return {
    z,
    x: viewport.width / 2 - (r.x + r.w / 2) * z,
    y: viewport.top + (viewport.height - viewport.top - viewport.bottom) / 2 - (r.y + r.h / 2) * z,
  };
}

export function edgeBounds(notes: NoteWithPlacement[], level: NoteRenderLevel = 'detail'): { x: number; y: number; w: number; h: number } | null {
  if (!notes.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of notes) {
    const r = rectForNote(n, level);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  const pad = 320;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// ---------------------------------------------------------------------------
// Conectores: geometría natural (rectas alineadas / curvas controladas)
// ---------------------------------------------------------------------------

function fmt(n: number): string {
  'worklet';
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

export interface EdgeGeometry {
  kind: 'straight' | 'curve';
  p1x: number; p1y: number;
  c1x: number; c1y: number;
  c2x: number; c2y: number;
  p2x: number; p2y: number;
  labelX: number; labelY: number;
}

function prefersHorizontal(a: Rect, b: Rect): boolean {
  'worklet';
  const dx = (b.x + b.w / 2) - (a.x + a.w / 2);
  const dy = (b.y + b.h / 2) - (a.y + a.h / 2);
  const hGap = Math.abs(dx) - (a.w + b.w) / 2;
  const vGap = Math.abs(dy) - (a.h + b.h) / 2;
  return hGap > vGap || (hGap === vGap && Math.abs(dx) >= Math.abs(dy));
}

/**
 * Longitud de control (24–110 u) para curvas entre hojas. Crece con el hueco
 * entre caras enfrentadas y con el desplazamiento lateral de los puertos, de
 * modo que las conexiones casi verticales/horizontales no se quiebren.
 */
export function controlDistance(gap: number, lateral = 0): number {
  'worklet';
  const g = Math.max(gap, 0);
  const l = Math.abs(lateral);
  return Math.max(24, Math.min(110, g * 0.45 + l * 0.22 + 10));
}

/**
 * Decide puertos y curvatura de una conexión entre dos hojas:
 * - Si las notas se solapan en el eje perpendicular, se traza una línea recta
 *   arquitectónica en el centro de la banda compartida.
 * - Si están en diagonal, una curva corta con tangentes perpendiculares a las caras.
 */
export function naturalGeometry(a: Rect, b: Rect): EdgeGeometry {
  'worklet';
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  if (prefersHorizontal(a, b)) {
    const dir = bcx >= acx ? 1 : -1;
    const p1x = dir > 0 ? a.x + a.w : a.x;
    const p2x = dir > 0 ? b.x : b.x + b.w;
    const gap = (p2x - p1x) * dir;
    const lo = Math.max(a.y, b.y);
    const hi = Math.min(a.y + a.h, b.y + b.h);
    if (hi - lo >= Math.min(16, a.h, b.h) && gap > 0.5) {
      const y = (lo + hi) / 2;
      return { kind: 'straight', p1x, p1y: y, c1x: p1x, c1y: y, c2x: p2x, c2y: y, p2x, p2y: y, labelX: (p1x + p2x) / 2, labelY: y };
    }
    const p1y = acy;
    const p2y = bcy;
    const c = controlDistance(gap, p2y - p1y);
    const c1x = p1x + dir * c;
    const c2x = p2x - dir * c;
    return { kind: 'curve', p1x, p1y, c1x, c1y: p1y, c2x, c2y: p2y, p2x, p2y, labelX: (p1x + 3 * c1x + 3 * c2x + p2x) / 8, labelY: (p1y + 3 * p1y + 3 * p2y + p2y) / 8 };
  }
  const dir = bcy >= acy ? 1 : -1;
  const p1y = dir > 0 ? a.y + a.h : a.y;
  const p2y = dir > 0 ? b.y : b.y + b.h;
  const gap = (p2y - p1y) * dir;
  const lo = Math.max(a.x, b.x);
  const hi = Math.min(a.x + a.w, b.x + b.w);
  if (hi - lo >= Math.min(16, a.w, b.w) && gap > 0.5) {
    const x = (lo + hi) / 2;
    return { kind: 'straight', p1x: x, p1y, c1x: x, c1y: p1y, c2x: x, c2y: p2y, p2x: x, p2y, labelX: x, labelY: (p1y + p2y) / 2 };
  }
  const p1x = acx;
  const p2x = bcx;
  const c = controlDistance(gap, p2x - p1x);
  const c1y = p1y + dir * c;
  const c2y = p2y - dir * c;
  return { kind: 'curve', p1x, p1y, c1x: p1x, c1y, c2x: p2x, c2y, p2x, p2y, labelX: (p1x + 3 * p1x + 3 * p2x + p2x) / 8, labelY: (p1y + 3 * c1y + 3 * c2y + p2y) / 8 };
}

function geometryToD(g: EdgeGeometry): string {
  'worklet';
  return g.kind === 'straight'
    ? `M${fmt(g.p1x)} ${fmt(g.p1y)}L${fmt(g.p2x)} ${fmt(g.p2y)}`
    : `M${fmt(g.p1x)} ${fmt(g.p1y)}C${fmt(g.c1x)} ${fmt(g.c1y)} ${fmt(g.c2x)} ${fmt(g.c2y)} ${fmt(g.p2x)} ${fmt(g.p2y)}`;
}

/** Ruta natural (sin obstáculos) entre dos rectángulos. Worklet para arrastre en vivo. */
export function edgePathD(a: Rect, b: Rect): string {
  'worklet';
  return geometryToD(naturalGeometry(a, b));
}

/** Medidas de la punta de flecha abierta (chevron) en píxeles lógicos de pantalla. */
export const CONNECTOR_ARROW_LENGTH = 10.5;
export const CONNECTOR_ARROW_HALF_WIDTH = 4.8;
/** Retroceso de la punta para que el trazo de la línea no asome por delante. */
export const CONNECTOR_ARROW_PULL = 0.8;

/**
 * Punta de flecha abierta (chevron) de tamaño constante en pantalla.
 * La longitud, semiancho y retroceso se dividen por el zoom para conservar
 * su tamaño óptico y se dibujan con extremos y uniones redondeados. Worklet.
 */
export function arrowPathFromBase(tipX: number, tipY: number, ux: number, uy: number, zoom = 1): string {
  'worklet';
  const scale = Math.max(0.15, zoom);
  const len = 10.5 / scale;
  const half = 4.8 / scale;
  const pull = 0.8 / scale;
  const bx = tipX - ux * len;
  const by = tipY - uy * len;
  const px = -uy;
  const py = ux;
  const lx = bx + px * half;
  const ly = by + py * half;
  const rx = bx - px * half;
  const ry = by - py * half;
  const tx = tipX - ux * pull;
  const ty = tipY - uy * pull;
  return `M${fmt(lx)} ${fmt(ly)}L${fmt(tx)} ${fmt(ty)}L${fmt(rx)} ${fmt(ry)}`;
}

/** Barra perpendicular de "contradicción", de tamaño constante en pantalla. Worklet. */
export function contradictionPath(x: number, y: number, ux: number, uy: number, zoom = 1): string {
  'worklet';
  const half = 5 / Math.max(0.15, zoom);
  return `M${fmt(x + uy * half)} ${fmt(y - ux * half)}L${fmt(x - uy * half)} ${fmt(y + ux * half)}`;
}

export function edgeArrowD(a: Rect, b: Rect, zoom = 1): string {
  'worklet';
  const g = naturalGeometry(a, b);
  let tx = g.kind === 'straight' ? g.p2x - g.p1x : g.p2x - g.c2x;
  let ty = g.kind === 'straight' ? g.p2y - g.p1y : g.p2y - g.c2y;
  let len = Math.hypot(tx, ty);
  if (len < 1e-4) {
    tx = g.p2x - g.p1x;
    ty = g.p2y - g.p1y;
    len = Math.hypot(tx, ty) || 1;
  }
  return arrowPathFromBase(g.p2x, g.p2y, tx / len, ty / len, zoom);
}

export function edgeLabelPoint(a: Rect, b: Rect): Point {
  'worklet';
  const g = naturalGeometry(a, b);
  return { x: g.labelX, y: g.labelY };
}

export function sampleGeometry(g: EdgeGeometry, steps = 18): Point[] {
  if (g.kind === 'straight') {
    const n = Math.max(2, Math.ceil(steps));
    const pts: Point[] = [];
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      pts.push({ x: g.p1x + (g.p2x - g.p1x) * t, y: g.p1y + (g.p2y - g.p1y) * t });
    }
    return pts;
  }
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * u * g.p1x + 3 * u * u * t * g.c1x + 3 * u * t * t * g.c2x + t * t * t * g.p2x,
      y: u * u * u * g.p1y + 3 * u * u * t * g.c1y + 3 * u * t * t * g.c2y + t * t * t * g.p2y,
    });
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Conectores: enrutado con conciencia de obstáculos (arquitectónico)
// ---------------------------------------------------------------------------

export interface ArrowBase {
  x: number;
  y: number;
  ux: number;
  uy: number;
}

export interface RoutedConnector {
  kind: 'straight' | 'curve' | 'detour';
  d: string;
  arrowBase: ArrowBase;
  labelPoint: Point;
  samples: Point[];
  /** Start anchor on the source note edge (avoids materializing samples for endpoint dots). */
  start?: Point;
}

// ---------------------------------------------------------------------------
// Conectores: constantes visuales y puntos de puerto
// ---------------------------------------------------------------------------

/** Grosor constante en pantalla del conector normal (px lógicos). */
export const CONNECTOR_STROKE_WIDTH = 1.25;
/** Grosor constante en pantalla del conector resaltado/enfocado (px lógicos). */
export const CONNECTOR_HIGHLIGHT_STROKE_WIDTH = 2;
/** Opacidad serena de los conectores normales; el resaltado usa 1. */
export const CONNECTOR_BASE_OPACITY = 0.9;
/** Radio en unidades de mundo del punto de puerto sólido en el borde de la nota. */
export const CONNECTOR_DOT_RADIUS = 2.75;
/** @deprecated Los puntos son sólidos; se conserva el export por compatibilidad. */
export const CONNECTOR_DOT_STROKE_WIDTH = 0;
/** Opacidad suave de conectores normales en zoom compacto. */
export const CONNECTOR_COMPACT_OPACITY = 0.82;
/** Opacidad suave de conectores normales en grafos densos. */
export const CONNECTOR_DENSE_OPACITY = 0.86;
/** A partir de este número de rutas visibles se aplica la opacidad densa. */
export const DENSE_CONNECTOR_VISUAL_THRESHOLD = 80;
/** Holgura por defecto al rodear obstáculos (unidades de mundo). */
export const DEFAULT_ROUTE_CLEARANCE = 14;
/** Radio de esquina por defecto del trazado ortogonal (unidades de mundo). */
export const DEFAULT_ROUTE_CORNER_RADIUS = 12;

export interface ConnectorVisual {
  width: number;
  opacity: number;
}

/** Grosor ligeramente mayor para puntas y barras: se leen mejor que la línea. */
export function connectorMarkerStrokeWidth(width: number): number {
  return width + 0.35;
}

/** Estilo visual determinista de un conector según foco, zoom y densidad. */
export function connectorVisual(options: { highlighted?: boolean; level?: NoteRenderLevel; dense?: boolean }): ConnectorVisual {
  if (options.highlighted) return { width: CONNECTOR_HIGHLIGHT_STROKE_WIDTH, opacity: 1 };
  let opacity = CONNECTOR_BASE_OPACITY;
  if (options.level === 'compact') opacity = Math.min(opacity, CONNECTOR_COMPACT_OPACITY);
  if (options.dense) opacity = Math.min(opacity, CONNECTOR_DENSE_OPACITY);
  return { width: CONNECTOR_STROKE_WIDTH, opacity };
}

/** Extremos de la ruta en coordenadas de mundo (inicio y llegada sobre el borde de la nota). */
export function connectorEndpoints(route: RoutedConnector): [Point, Point] {
  const start = route.start ?? route.samples[0];
  return [{ x: start.x, y: start.y }, { x: route.arrowBase.x, y: route.arrowBase.y }];
}

/** Círculo en coordenadas de mundo para un punto de puerto sólido. */
export function dotPathD(x: number, y: number, radius = CONNECTOR_DOT_RADIUS): string {
  const r = Math.max(0.5, radius);
  const d = 2 * r;
  return `M${fmt(x - r)} ${fmt(y)}a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(d)} 0a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-d)} 0Z`;
}

export interface ConnectorDotEdge {
  directed?: boolean;
  reference?: 'single' | 'mutual';
}

/**
 * Elige dónde lleva punto sólido una conexión:
 * - simétrica (no dirigida): ambos extremos;
 * - dirigida simple: solo el origen (el destino ya tiene punta de flecha);
 * - referencia mutua: ninguno (hay punta en ambos extremos).
 */
export function connectorDotEndpoints(edge: ConnectorDotEdge, route: RoutedConnector): Point[] {
  if (edge.reference === 'mutual') return [];
  const [start, end] = connectorEndpoints(route);
  if (edge.directed) return [start];
  return [start, end];
}

/** The first tangent reflects the allocated port, even when a detour changes faces. */
export function sourceArrowBase(route: RoutedConnector): ArrowBase {
  const start = route.start ?? route.samples[0];
  if (route.kind !== 'detour') {
    // Natural Béziers leave and enter on parallel tangents.
    return { ...start, ux: -route.arrowBase.ux, uy: -route.arrowBase.uy };
  }
  const next = route.samples[1];
  if (!next) return { ...start, ux: -route.arrowBase.ux, uy: -route.arrowBase.uy };
  const dx = start.x - next.x, dy = start.y - next.y;
  const length = Math.hypot(dx, dy) || 1;
  return { ...start, ux: dx / length, uy: dy / length };
}

export interface RouteOptions {
  clearance?: number;
  cornerRadius?: number;
  /** Allocated offsets along the facing sides, in world units. */
  sourceOffset?: number;
  targetOffset?: number;
}

function pointInInflated(p: Point, o: Rect, inflate: number): boolean {
  return p.x >= o.x - inflate && p.x <= o.x + o.w + inflate && p.y >= o.y - inflate && p.y <= o.y + o.h + inflate;
}

/** Liang–Barsky segment vs inflated rect; avoids sampling straight routes. */
function segmentIntersectsInflated(ax: number, ay: number, bx: number, by: number, o: Rect, inflate: number): boolean {
  const left = o.x - inflate;
  const right = o.x + o.w + inflate;
  const top = o.y - inflate;
  const bottom = o.y + o.h + inflate;
  if ((ax < left && bx < left) || (ax > right && bx > right) || (ay < top && by < top) || (ay > bottom && by > bottom)) return false;
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [ax - left, right - ax, ay - top, bottom - ay];
  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

/** Conservative control-point bounds: only curves near an obstacle get sampled. */
function curveMayHitInflated(g: EdgeGeometry, o: Rect, inflate: number): boolean {
  const left = o.x - inflate;
  const right = o.x + o.w + inflate;
  const top = o.y - inflate;
  const bottom = o.y + o.h + inflate;
  const minX = Math.min(g.p1x, g.c1x, g.c2x, g.p2x);
  const maxX = Math.max(g.p1x, g.c1x, g.c2x, g.p2x);
  const minY = Math.min(g.p1y, g.c1y, g.c2y, g.p2y);
  const maxY = Math.max(g.p1y, g.c1y, g.c2y, g.p2y);
  return maxX >= left && minX <= right && maxY >= top && minY <= bottom;
}

function applyCurveControls(g: EdgeGeometry, horizontalAxis: boolean, dir: number, c: number): void {
  if (horizontalAxis) {
    g.c1x = g.p1x + dir * c; g.c2x = g.p2x - dir * c;
    g.c1y = g.p1y; g.c2y = g.p2y;
  } else {
    g.c1y = g.p1y + dir * c; g.c2y = g.p2y - dir * c;
    g.c1x = g.p1x; g.c2x = g.p2x;
  }
}

/**
 * Con puertos desplazados, la curva debe quedarse en el corredor entre las caras
 * enfrentadas: si el control supera ~3·hueco, la coordenada del eje puede
 * sobrepasar la cara y volver a entrar en la propia nota. Se acota solo en ese
 * caso; con huecos normales se conserva la longitud pedida por la fórmula.
 */
function fitCurveControls(
  g: EdgeGeometry, horizontalAxis: boolean, dir: number, gap: number, desired: number,
): void {
  const safe = Math.max(0, gap * 2.95);
  applyCurveControls(g, horizontalAxis, dir, Math.min(desired, safe));
}

function pathHitsRect(samples: Point[], rect: Rect, inflate: number): boolean {
  const left = rect.x - inflate, right = rect.x + rect.w + inflate;
  const top = rect.y - inflate, bottom = rect.y + rect.h + inflate;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (pointInInflated(a, rect, inflate) || pointInInflated(b, rect, inflate)) return true;
    let enter = 0, exit = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    const clip = (p: number, q: number) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) enter = Math.max(enter, r); else exit = Math.min(exit, r);
      return enter <= exit;
    };
    if (clip(-dx, a.x-left) && clip(dx, right-a.x) && clip(-dy,a.y-top) && clip(dy,bottom-a.y)) return true;
  }
  return false;
}

function arrowBaseOfGeometry(g: EdgeGeometry): ArrowBase {
  'worklet';
  let tx = g.kind === 'straight' ? g.p2x - g.p1x : g.p2x - g.c2x;
  let ty = g.kind === 'straight' ? g.p2y - g.p1y : g.p2y - g.c2y;
  let len = Math.hypot(tx, ty);
  if (len < 1e-4) {
    tx = g.p2x - g.p1x;
    ty = g.p2y - g.p1y;
    len = Math.hypot(tx, ty) || 1;
  }
  return { x: g.p2x, y: g.p2y, ux: tx / len, uy: ty / len };
}

function simplifyPolyline(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.5) continue;
    out.push(p);
  }
  const clean: Point[] = [];
  for (let i = 0; i < out.length; i += 1) {
    if (i > 0 && i < out.length - 1) {
      const a = clean[clean.length - 1] ?? out[i - 1];
      const b = out[i];
      const c = out[i + 1];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      if (Math.abs(cross) < 0.01 && dot >= 0) continue;
    }
    clean.push(out[i]);
  }
  return clean;
}

/** Polilínea ortogonal con esquinas redondeadas; base del trazado arquitectónico. */
export function roundedPolylinePath(points: Point[], radius: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${fmt(points[0].x)} ${fmt(points[0].y)}`;
  const out: string[] = [`M${fmt(points[0].x)} ${fmt(points[0].y)}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const inDx = cur.x - prev.x;
    const inDy = cur.y - prev.y;
    const outDx = next.x - cur.x;
    const outDy = next.y - cur.y;
    const inLen = Math.hypot(inDx, inDy);
    const outLen = Math.hypot(outDx, outDy);
    if (inLen < 0.1 || outLen < 0.1) continue;
    const cross = inDx * outDy - inDy * outDx;
    const dot = inDx * outDx + inDy * outDy;
    if (Math.abs(cross) < 1e-4 && dot > 0) {
      out.push(`L${fmt(cur.x)} ${fmt(cur.y)}`);
      continue;
    }
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const ax = cur.x - (inDx / inLen) * r;
    const ay = cur.y - (inDy / inLen) * r;
    const bx = cur.x + (outDx / outLen) * r;
    const by = cur.y + (outDy / outLen) * r;
    out.push(`L${fmt(ax)} ${fmt(ay)}`, `Q${fmt(cur.x)} ${fmt(cur.y)} ${fmt(bx)} ${fmt(by)}`);
  }
  const last = points[points.length - 1];
  out.push(`L${fmt(last.x)} ${fmt(last.y)}`);
  return out.join('');
}

interface PolylineGeometry {
  d: string;
  samples: Point[];
  labelPoint: Point;
  arrowBase: ArrowBase;
  length: number;
}

function buildPolylineGeometry(rawPoints: Point[], radius: number): PolylineGeometry {
  const pts = simplifyPolyline(rawPoints);
  if (pts.length < 2) {
    const p = pts[0] ?? { x: 0, y: 0 };
    return { d: `M${fmt(p.x)} ${fmt(p.y)}`, samples: [p], labelPoint: p, arrowBase: { x: p.x, y: p.y, ux: 1, uy: 0 }, length: 0 };
  }
  // Sample the actual rounded path (quadratic corners), not the sharp polyline.
  const samples: Point[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1], cur = pts[i], next = pts[i + 1];
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    const ex = next.x - cur.x, ey = next.y - cur.y;
    const inLen = Math.hypot(dx,dy), outLen = Math.hypot(ex,ey);
    if (inLen < 0.1 || outLen < 0.1) continue;
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const a = { x: cur.x - dx / inLen * r, y: cur.y - dy / inLen * r };
    const b = { x: cur.x + ex / outLen * r, y: cur.y + ey / outLen * r };
    samples.push(a);
    for (let j = 1; j <= 8; j++) {
      const t = j / 8, u = 1 - t;
      samples.push({ x: u*u*a.x + 2*u*t*cur.x + t*t*b.x, y: u*u*a.y + 2*u*t*cur.y + t*t*b.y });
    }
  }
  samples.push(pts[pts.length - 1]);
  const segLens = samples.slice(1).map((p, i) => Math.hypot(p.x - samples[i].x, p.y - samples[i].y));
  const length = segLens.reduce((sum, len) => sum + len, 0);
  let remaining = length / 2;
  let labelPoint = pts[pts.length - 1];
  for (let i = 0; i < samples.length - 1; i += 1) {
    if (remaining <= segLens[i] || i === samples.length - 2) {
      const t = segLens[i] > 0 ? Math.max(0, Math.min(1, remaining / segLens[i])) : 0;
      labelPoint = { x: samples[i].x + (samples[i + 1].x - samples[i].x) * t, y: samples[i].y + (samples[i + 1].y - samples[i].y) * t };
      break;
    }
    remaining -= segLens[i];
  }
  const prev = pts[pts.length - 2];
  const last = pts[pts.length - 1];
  let tx = last.x - prev.x;
  let ty = last.y - prev.y;
  const l = Math.hypot(tx, ty) || 1;
  tx /= l;
  ty /= l;
  return {
    d: roundedPolylinePath(pts, radius),
    samples,
    labelPoint,
    arrowBase: { x: last.x, y: last.y, ux: tx, uy: ty },
    length,
  };
}

/**
 * Enruta una conexión entre dos notas evitando otras notas visibles.
 * Sin obstáculos usa recta/curva natural; si el corredor está bloqueado,
 * rodea por un pasillo superior/inferior (o izquierdo/derecho) con curvas suaves.
 */
export function routeEdge(a: Rect, b: Rect, obstacles: Rect[] = [], options: RouteOptions = {}): RoutedConnector {
  const clearance = options.clearance ?? DEFAULT_ROUTE_CLEARANCE;
  const cornerRadius = options.cornerRadius ?? DEFAULT_ROUTE_CORNER_RADIUS;
  const g = naturalGeometry(a, b);
  const sourceOffset = options.sourceOffset ?? 0;
  const targetOffset = options.targetOffset ?? 0;
  const horizontal = prefersHorizontal(a, b);
  if (sourceOffset || targetOffset) {
    const clampPort = (v: number, lo: number, length: number) => {
      const inset = Math.min(8, length / 2);
      return Math.min(lo + length - inset, Math.max(lo + inset, v));
    };
    if (horizontal) {
      g.p1y = clampPort(g.p1y + sourceOffset, a.y, a.h);
      g.p2y = clampPort(g.p2y + targetOffset, b.y, b.h);
      g.c1y = g.p1y; g.c2y = g.p2y;
      if (g.kind === 'curve' || Math.abs(g.p1y - g.p2y) > 0.5) {
        const dir = g.p2x >= g.p1x ? 1 : -1;
        const gap = Math.max(0, (g.p2x - g.p1x) * dir);
        g.kind = 'curve';
        const c = controlDistance(gap, g.p2y - g.p1y);
        fitCurveControls(g, true, dir, gap, c);
      }
    } else {
      g.p1x = clampPort(g.p1x + sourceOffset, a.x, a.w);
      g.p2x = clampPort(g.p2x + targetOffset, b.x, b.w);
      g.c1x = g.p1x; g.c2x = g.p2x;
      if (g.kind === 'curve' || Math.abs(g.p1x - g.p2x) > 0.5) {
        const dir = g.p2y >= g.p1y ? 1 : -1;
        const gap = Math.max(0, (g.p2y - g.p1y) * dir);
        g.kind = 'curve';
        const c = controlDistance(gap, g.p2x - g.p1x);
        fitCurveControls(g, false, dir, gap, c);
      }
    }
    g.labelX = (g.p1x + 3 * g.c1x + 3 * g.c2x + g.p2x) / 8;
    g.labelY = (g.p1y + 3 * g.c1y + 3 * g.c2y + g.p2y) / 8;
  }

  // Test obstacles analytically first; only sample curves whose control hull
  // actually overlaps an inflated obstacle. Straight paths never sample.
  let naturalSamples: Point[] | null = null;
  const samplesOf = () => naturalSamples ?? (naturalSamples = sampleGeometry(g, 24));
  let blocked = false;
  for (const o of obstacles) {
    if (o === a || o === b) continue;
    if (g.kind === 'straight') {
      if (segmentIntersectsInflated(g.p1x, g.p1y, g.p2x, g.p2y, o, clearance)) {
        blocked = true;
        break;
      }
    } else if (curveMayHitInflated(g, o, clearance) && pathHitsRect(samplesOf(), o, clearance)) {
      blocked = true;
      break;
    }
  }
  if (!blocked) {
    // Samples are materialized lazily for hit testing / arrow bases.
    return {
      kind: g.kind,
      d: geometryToD(g),
      arrowBase: arrowBaseOfGeometry(g),
      labelPoint: { x: g.labelX, y: g.labelY },
      start: { x: g.p1x, y: g.p1y },
      get samples() {
        return samplesOf();
      },
    };
  }

  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const candidates: PolylineGeometry[] = [];
  // Gentle separation for adjacent ports: lanes and exit stubs shift a few
  // units according to the allocated port offset so parallel detours diverge.
  const laneShift = Math.max(-4, Math.min(4, sourceOffset * 0.15));
  const sourceStagger = Math.max(-6, Math.min(6, sourceOffset * 0.25));
  const targetStagger = Math.max(-6, Math.min(6, targetOffset * 0.25));

  if (prefersHorizontal(a, b)) {
    const dir = bcx >= acx ? 1 : -1;
    const p1 = { x: g.p1x, y: g.p1y };
    const p2 = { x: g.p2x, y: g.p2y };
    const gap = (p2.x - p1.x) * dir;
    const stub = Math.max(14, Math.min(40, gap > 0 ? gap * 0.28 : 24));
    const x1 = p1.x + dir * Math.max(8, stub + sourceStagger);
    const x2 = p2.x - dir * Math.max(8, stub + targetStagger);
    const spanLeft = Math.min(x1, x2, a.x, b.x);
    const spanRight = Math.max(x1, x2, a.x + a.w, b.x + b.w);
    const bandTop = Math.min(a.y, b.y);
    const bandBottom = Math.max(a.y + a.h, b.y + b.h);
    const relevant = obstacles.filter(
      (o) => o !== a && o !== b && o.x - clearance <= spanRight && o.x + o.w + clearance >= spanLeft && o.y - clearance <= bandBottom && o.y + o.h + clearance >= bandTop,
    );
    let topLane = bandTop - clearance - cornerRadius - 4;
    let bottomLane = bandBottom + clearance + cornerRadius + 4;
    for (const o of relevant) {
      topLane = Math.min(topLane, o.y - clearance - cornerRadius - 4);
      bottomLane = Math.max(bottomLane, o.y + o.h + clearance + cornerRadius + 4);
    }
    const lanes = [
      { y: topLane + laneShift, top: true },
      { y: bottomLane + laneShift, top: false },
    ];
    for (const { y: laneY, top } of lanes) {
      candidates.push(buildPolylineGeometry(
        [p1, { x: x1, y: p1.y }, { x: x1, y: laneY }, { x: x2, y: laneY }, { x: x2, y: p2.y }, p2],
        cornerRadius,
      ));
      // A neighbour may occupy the exit stub. Leave through a free face instead.
      candidates.push(buildPolylineGeometry([
        { x: acx, y: top ? a.y : a.y + a.h }, { x: acx, y: laneY },
        { x: bcx, y: laneY }, { x: bcx, y: top ? b.y : b.y + b.h },
      ], cornerRadius));
    }
  } else {
    const dir = bcy >= acy ? 1 : -1;
    const p1 = { x: g.p1x, y: g.p1y };
    const p2 = { x: g.p2x, y: g.p2y };
    const gap = (p2.y - p1.y) * dir;
    const stub = Math.max(14, Math.min(40, gap > 0 ? gap * 0.28 : 24));
    const y1 = p1.y + dir * Math.max(8, stub + sourceStagger);
    const y2 = p2.y - dir * Math.max(8, stub + targetStagger);
    const spanTop = Math.min(y1, y2, a.y, b.y);
    const spanBottom = Math.max(y1, y2, a.y + a.h, b.y + b.h);
    const bandLeft = Math.min(a.x, b.x);
    const bandRight = Math.max(a.x + a.w, b.x + b.w);
    const relevant = obstacles.filter(
      (o) => o !== a && o !== b && o.y - clearance <= spanBottom && o.y + o.h + clearance >= spanTop && o.x - clearance <= bandRight && o.x + o.w + clearance >= bandLeft,
    );
    let leftLane = bandLeft - clearance - cornerRadius - 4;
    let rightLane = bandRight + clearance + cornerRadius + 4;
    for (const o of relevant) {
      leftLane = Math.min(leftLane, o.x - clearance - cornerRadius - 4);
      rightLane = Math.max(rightLane, o.x + o.w + clearance + cornerRadius + 4);
    }
    const lanes = [
      { x: leftLane + laneShift, left: true },
      { x: rightLane + laneShift, left: false },
    ];
    for (const { x: laneX, left } of lanes) {
      candidates.push(buildPolylineGeometry(
        [p1, { x: p1.x, y: y1 }, { x: laneX, y: y1 }, { x: laneX, y: y2 }, { x: p2.x, y: y2 }, p2],
        cornerRadius,
      ));
      candidates.push(buildPolylineGeometry([
        { x: left ? a.x : a.x + a.w, y: acy }, { x: laneX, y: acy },
        { x: laneX, y: bcy }, { x: left ? b.x : b.x + b.w, y: bcy },
      ], cornerRadius));
    }
  }

  let best = candidates[0];
  let fewestHits = Infinity;
  let bestAligned = false;
  for (const candidate of candidates) {
    const collisions = obstacles.filter(o => o !== a && o !== b && pathHitsRect(candidate.samples, o, clearance)).length;
    // Preserve facing ports unless leaving through another face avoids an obstacle.
    const aligned = horizontal ? !!candidate.arrowBase.ux : !!candidate.arrowBase.uy;
    if (collisions < fewestHits || (collisions === fewestHits &&
      (aligned !== bestAligned ? aligned : candidate.length < best.length))) {
      fewestHits = collisions;
      bestAligned = aligned;
      best = candidate;
    }
  }
  return { kind: 'detour', d: best.d, arrowBase: best.arrowBase, labelPoint: best.labelPoint, samples: best.samples, start: best.samples[0] };
}
