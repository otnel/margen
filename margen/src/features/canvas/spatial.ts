import type { CameraState, Edge, NoteWithPlacement } from '@/domain/types';
import type { CanvasEdge } from '../../domain/knowledge';
import type { NoteRenderLevel } from './composition';
import { DEFAULT_ROUTE_CLEARANCE, DEFAULT_ROUTE_CORNER_RADIUS, naturalGeometry, rectForNote, routeEdge, type Rect, type RoutedConnector } from './layout';

export type DetailLevel = 'detail' | 'compact' | 'overview';
export function detailLevel(zoom: number): DetailLevel {
  'worklet';
  return zoom < 0.34 ? 'overview' : zoom < 0.65 ? 'compact' : 'detail';
}

/** Hysteresis avoids mode flicker around the two zoom thresholds. */
export function stableDetailLevel(zoom: number, previous: DetailLevel): DetailLevel {
  if (zoom < 0.30) return 'overview';
  if (zoom >= 0.70) return 'detail';
  if (previous === 'overview' && zoom < 0.38) return 'overview';
  if (previous === 'detail' && zoom >= 0.60) return 'detail';
  return 'compact';
}

export function visibleWorld(camera: CameraState, width: number, height: number, overscan = 320): Rect {
  const z = Math.max(0.01, camera.z);
  return { x: (-camera.x - overscan) / z, y: (-camera.y - overscan) / z, w: (width + 2 * overscan) / z, h: (height + 2 * overscan) / z };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

export interface RectEntry { id: string; rect: Rect }
export interface RectGrid {
  cell: number;
  cells: Map<string, RectEntry[]>;
  large: RectEntry[];
  entries: RectEntry[];
}

/** Índice espacial reutilizable de rectángulos (notas visibles u obstáculos). */
export function buildRectGrid(rects: ReadonlyMap<string, Rect>, cell = 512): RectGrid {
  const cells = new Map<string, RectEntry[]>();
  const large: RectEntry[] = [];
  const entries: RectEntry[] = [];
  for (const [id, rect] of rects) {
    const entry = { id, rect };
    entries.push(entry);
    const x0 = Math.floor(rect.x / cell), x1 = Math.floor((rect.x + rect.w) / cell);
    const y0 = Math.floor(rect.y / cell), y1 = Math.floor((rect.y + rect.h) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { large.push(entry); continue; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = x + ':' + y;
      const bucket = cells.get(key);
      if (bucket) bucket.push(entry); else cells.set(key, [entry]);
    }
  }
  return { cell, cells, large, entries };
}

/** Rectángulos del índice que intersectan el área; sin duplicados. */
export function queryRectGrid(grid: RectGrid, area: Rect): RectEntry[] {
  const x0 = Math.floor(area.x / grid.cell), x1 = Math.floor((area.x + area.w) / grid.cell);
  const y0 = Math.floor(area.y / grid.cell), y1 = Math.floor((area.y + area.h) / grid.cell);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) return grid.entries.filter(e => intersects(e.rect, area));
  const found = new Map<string, RectEntry>();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    for (const entry of grid.cells.get(x + ':' + y) ?? []) {
      if (!found.has(entry.id) && intersects(entry.rect, area)) found.set(entry.id, entry);
    }
  }
  for (const entry of grid.large) if (!found.has(entry.id) && intersects(entry.rect, area)) found.set(entry.id, entry);
  return [...found.values()];
}

const CELL = 512;

interface CachedRectEntry {
  body: string;
  attachmentCount: number;
  imageUri: string | null | undefined;
  hasSketch: boolean | undefined;
  sketchAttachmentId: string | null | undefined;
  x: number;
  y: number;
  height: number;
  rx: number;
  ry: number;
  rw: number;
  rh: number;
}

// WeakMap keyed by note object: repeated index/group passes over the same notes
// reuse the measured footprint; mutating content or placement invalidates it.
const NOTE_RECT_CACHE = new WeakMap<NoteWithPlacement, CachedRectEntry>();

/** Same footprint as `rectForNote(note)` (default detail level), cached per note object. */
function measuredRect(note: NoteWithPlacement): Rect {
  const cached = NOTE_RECT_CACHE.get(note);
  const p = note.placement;
  if (
    cached &&
    cached.body === note.body &&
    cached.attachmentCount === note.attachmentCount &&
    cached.imageUri === note.imageUri &&
    cached.hasSketch === note.hasSketch &&
    cached.sketchAttachmentId === note.sketchAttachmentId &&
    cached.x === p.x &&
    cached.y === p.y &&
    cached.height === p.height
  ) {
    return { x: cached.rx, y: cached.ry, w: cached.rw, h: cached.rh };
  }
  const rect = rectForNote(note);
  NOTE_RECT_CACHE.set(note, {
    body: note.body,
    attachmentCount: note.attachmentCount,
    imageUri: note.imageUri,
    hasSketch: note.hasSketch,
    sketchAttachmentId: note.sketchAttachmentId,
    x: p.x,
    y: p.y,
    height: p.height,
    rx: rect.x,
    ry: rect.y,
    rw: rect.w,
    rh: rect.h,
  });
  return rect;
}

export interface SpatialIndex {
  cells: Map<string, NoteWithPlacement[]>;
  large: NoteWithPlacement[];
  all: NoteWithPlacement[];
  rects: Map<string, Rect>;
}
export function indexNotes(notes: NoteWithPlacement[]): SpatialIndex {
  const cells = new Map<string, NoteWithPlacement[]>();
  const large: NoteWithPlacement[] = [];
  const rects = new Map<string, Rect>();
  for (let i = 0; i < notes.length; i += 1) {
    const note = notes[i];
    const r = measuredRect(note);
    rects.set(note.id, r);
    const x0 = Math.floor(r.x / CELL), x1 = Math.floor((r.x + r.w) / CELL);
    const y0 = Math.floor(r.y / CELL), y1 = Math.floor((r.y + r.h) / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { large.push(note); continue; }
    for (let x = x0; x <= x1; x++) {
      const prefix = x + ':';
      for (let y = y0; y <= y1; y++) {
        const key = prefix + y;
        const bucket = cells.get(key);
        if (bucket) bucket.push(note); else cells.set(key, [note]);
      }
    }
  }
  return { cells, large, all: notes, rects };
}

export function queryNotes(index: SpatialIndex, rect: Rect): NoteWithPlacement[] {
  const x0 = Math.floor(rect.x / CELL), x1 = Math.floor((rect.x + rect.w) / CELL);
  const y0 = Math.floor(rect.y / CELL), y1 = Math.floor((rect.y + rect.h) / CELL);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) return index.all.filter(n => intersects(index.rects.get(n.id)!, rect));
  const found = new Map<string, NoteWithPlacement>();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    for (const n of index.cells.get(x + ':' + y) ?? []) if (intersects(index.rects.get(n.id)!, rect)) found.set(n.id, n);
  }
  for (const n of index.large) if (intersects(index.rects.get(n.id)!, rect)) found.set(n.id, n);
  return [...found.values()];
}

export interface SpatialGroup { id: string; x: number; y: number; count: number; representative: NoteWithPlacement; rect: Rect }
export const OVERVIEW_CELL = 768;
export function groupKey(note: NoteWithPlacement, cell = OVERVIEW_CELL): string {
  const r = measuredRect(note);
  return Math.floor((r.x + r.w / 2) / cell) + ':' + Math.floor((r.y + r.h / 2) / cell);
}

export function groupNotes(notes: NoteWithPlacement[], cell = OVERVIEW_CELL): SpatialGroup[] {
  const groups = new Map<string, SpatialGroup>();
  for (let i = 0; i < notes.length; i += 1) {
    const n = notes[i];
    const r = measuredRect(n);
    const ix = Math.floor((r.x + r.w / 2) / cell), iy = Math.floor((r.y + r.h / 2) / cell);
    const id = ix + ':' + iy;
    const g = groups.get(id);
    if (g) {
      g.count++;
      const prev = g.rect;
      const x = Math.min(prev.x, r.x), y = Math.min(prev.y, r.y);
      g.rect = { x, y, w: Math.max(prev.x + prev.w, r.x + r.w) - x, h: Math.max(prev.y + prev.h, r.y + r.h) - y };
    } else groups.set(id, { id, x: (ix + 0.5) * cell, y: (iy + 0.5) * cell, count: 1, representative: n, rect: r });
  }
  return [...groups.values()];
}

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export function nearestEdge(
  edges: Edge[],
  byId: Map<string, NoteWithPlacement>,
  x: number,
  y: number,
  tolerance: number,
  level: NoteRenderLevel = 'detail',
): Edge | null {
  const rects = new Map<string, Rect>();
  for (const [id, n] of byId) rects.set(id, rectForNote(n, level));
  const grid = buildRectGrid(rects);
  const offsets = allocateConnectorPorts(rects, edges);
  let best: Edge | null = null;
  let bestDistance = tolerance;
  for (const e of edges) {
    const a = rects.get(e.sourceId);
    const b = rects.get(e.targetId);
    if (!a || !b) continue;
    const nearby = queryRectGrid(grid, routeObstacleArea(a, b));
    const obstacles = nearby.filter(entry => entry.id !== e.sourceId && entry.id !== e.targetId).map(entry => entry.rect);
    const route = routeEdge(a, b, obstacles, {
      clearance: DEFAULT_ROUTE_CLEARANCE,
      cornerRadius: DEFAULT_ROUTE_CORNER_RADIUS,
      sourceOffset: offsets.get(e.id + ':source'),
      targetOffset: offsets.get(e.id + ':target'),
    });
    const pts = route.samples;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const d = segmentDistance(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      if (d < bestDistance) {
        bestDistance = d;
        best = e;
      }
    }
  }
  return best;
}

export interface OverviewEdge { source: string; target: string; count: number }
/** Aggregate confirmed links between regions, keeping groups spatially stable. */
export function groupConnections(notes: NoteWithPlacement[], edges: Edge[], cell = OVERVIEW_CELL): OverviewEdge[] {
  const keys = new Map<string, string>();
  for (let i = 0; i < notes.length; i += 1) {
    const n = notes[i];
    const r = measuredRect(n);
    keys.set(n.id, Math.floor((r.x + r.w / 2) / cell) + ':' + Math.floor((r.y + r.h / 2) / cell));
  }
  const groups = new Map<string, OverviewEdge>();
  for (const e of edges) {
    const a = keys.get(e.sourceId), b = keys.get(e.targetId);
    if (!a || !b || a === b) continue;
    // Overview is undirected; original direction stays on the detailed graph.
    const [source, target] = a < b ? [a,b] : [b,a];
    const key = source + '|' + target;
    const existing = groups.get(key);
    if (existing) existing.count++; else groups.set(key, { source, target, count: 1 });
  }
  return [...groups.values()];
}

export interface CanvasRoute {
  edge: CanvasEdge;
  route: RoutedConnector;
  sourceRect: Rect;
  targetRect: Rect;
}

/** Margen mínimo desde las esquinas de la cara al repartir puertos (unidades de mundo). */
export const PORT_CORNER_MARGIN = 18;
/** Separación mínima entre puertos en una misma cara (unidades de mundo). */
export const PORT_MIN_SPACING = 16;
/** Separación máxima entre puertos en una misma cara (unidades de mundo). */
export const PORT_MAX_SPACING = 32;
/** A partir de este número de conexiones en una cara se usa todo el ancho útil. */
export const PORT_FULL_SPAN_THRESHOLD = 6;

/**
 * Reparte los puertos de una cara completa: ordena por la posición natural del
 * extremo opuesto (y/x) y distribuye los anclajes centrados en la cara con
 * separación clamp(usable/n, 16..32) y margen 18 desde las esquinas.
 * Con más de 6 conexiones en una cara se usa todo el espacio útil. El desempate
 * por `edgeId` mantiene el resultado determinista al reordenar las aristas.
 */
export function allocateConnectorPorts(rects: ReadonlyMap<string, Rect>, edges: readonly Edge[]): Map<string, number> {
  type Endpoint = { edgeId: string; end: 'source' | 'target'; preferred: number; tie: string; span: number; center: number; natural: number };
  const buckets = new Map<string, Endpoint[]>();
  const offsets = new Map<string, number>();
  for (const edge of edges) {
    const a = rects.get(edge.sourceId), b = rects.get(edge.targetId);
    if (!a || !b) continue;
    const g = naturalGeometry(a,b);
    const horizontal = Math.abs(g.p1x-a.x) < 0.01 || Math.abs(g.p1x-a.x-a.w) < 0.01;
    const add = (id: string, end: Endpoint['end'], r: Rect, x: number, y: number, other: Rect) => {
      const side = horizontal ? (Math.abs(x-r.x)<0.01?'left':'right') : (Math.abs(y-r.y)<0.01?'top':'bottom');
      const key = id + ':' + side;
      const entry: Endpoint = {
        edgeId: edge.id,
        end,
        preferred: horizontal ? other.y + other.h / 2 : other.x + other.w / 2,
        tie: edge.id + ':' + end,
        span: horizontal ? r.h : r.w,
        center: horizontal ? r.y + r.h / 2 : r.x + r.w / 2,
        natural: horizontal ? y : x,
      };
      const list = buckets.get(key);
      if (list) list.push(entry); else buckets.set(key,[entry]);
    };
    add(edge.sourceId,'source',a,g.p1x,g.p1y,b);
    add(edge.targetId,'target',b,g.p2x,g.p2y,a);
  }
  for (const endpoints of buckets.values()) {
    if (endpoints.length < 2) continue;
    endpoints.sort((a, b) => a.preferred - b.preferred || a.tie.localeCompare(b.tie));
    const n = endpoints.length;
    const span = endpoints[0].span;
    const margin = span >= PORT_CORNER_MARGIN * 2 ? PORT_CORNER_MARGIN : span * 0.25;
    const usable = Math.max(0, span - margin * 2);
    const desired = Math.max(PORT_MIN_SPACING, Math.min(PORT_MAX_SPACING, usable / n));
    const fit = usable / (n - 1);
    // Con muchas conexiones se aprovecha todo el ancho útil disponible.
    const spacing = n > PORT_FULL_SPAN_THRESHOLD ? fit : Math.min(desired, fit);
    const center = endpoints[0].center;
    endpoints.forEach((e, j) => {
      const anchor = center + (j - (n - 1) / 2) * spacing;
      offsets.set(e.edgeId + ':' + e.end, anchor - e.natural);
    });
  }
  return offsets;
}

/** Ancho efectivo (diámetro) objetivo del área táctil de un conector en pantalla. */
export const EDGE_HIT_TOLERANCE_SCREEN = 16;

/** Convierte una tolerancia de pantalla (semiancho, px/dp) a unidades de mundo para el zoom dado. */
export function screenToleranceToWorld(screenTolerance: number, zoom: number): number {
  return screenTolerance / Math.max(0.15, zoom);
}

/** Margen extra alrededor de una ruta para consultar solo obstáculos potencialmente relevantes. */
const ROUTE_OBSTACLE_MARGIN = 64;
/** Presupuesto de rutas con esquiva de obstáculos en detalle; el resto usa geometría natural simple. */
export const FULL_ROUTE_BUDGET = 180;
/** Umbral adaptativo de conexiones antes de podar primero los extremos fuera de pantalla. */
export const DENSE_EDGE_BUDGET = 300;
/** Límite duro de rutas dibujadas (internas y externas comparten el presupuesto). */
export const TOTAL_ROUTE_BUDGET = 420;

export interface BoundRouteOptions {
  /** Máximo de elementos que se conservan. */
  limit: number;
  /** Ids que se eligen antes que el resto cuando hay exceso. */
  priorityIds?: Iterable<string>;
}

/**
 * Límite determinista para listas de rutas: primero los ids prioritarios, luego
 * el orden original. Nunca devuelve más de `limit` elementos.
 */
export function boundRouteList<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  options: BoundRouteOptions,
): T[] {
  const limit = Math.max(0, Math.floor(options.limit));
  if (items.length <= limit) return [...items];
  if (limit === 0) return [];
  const priorityIds = new Set(options.priorityIds ?? []);
  const priority: number[] = [];
  const rest: number[] = [];
  for (let index = 0; index < items.length; index += 1) {
    if (priorityIds.has(idOf(items[index]))) priority.push(index);
    else rest.push(index);
  }
  // Keep the earliest indices from each group, then restore input order.
  const keep = new Set<number>();
  for (const index of priority.slice(0, limit)) keep.add(index);
  for (const index of rest.slice(0, Math.max(0, limit - keep.size))) keep.add(index);
  return items.filter((_, index) => keep.has(index));
}

export interface RouteCandidateInfo {
  edgeId: string;
  /** Ambos extremos están montados en pantalla. */
  internal: boolean;
  /** Distancia entre centros; menor se conserva primero entre conexiones externas. */
  distanceSq?: number;
}

export interface RouteSelectionOptions {
  denseEdgeBudget?: number;
  totalRouteBudget?: number;
  priorityEdgeIds?: Iterable<string>;
}

export interface RouteSelection {
  /** Ids que se rutean y dibujan. */
  selected: Set<string>;
}

/**
 * Elige qué conexiones caben en los presupuestos. En grafos densos se podan
 * primero los extremos fuera de pantalla; las internas también quedan acotadas
 * por el presupuesto total, conservando siempre primero los ids prioritarios.
 */
export function selectRoutes(
  candidates: readonly RouteCandidateInfo[],
  options: RouteSelectionOptions = {},
): RouteSelection {
  const denseBudget = Math.max(0, Math.floor(options.denseEdgeBudget ?? DENSE_EDGE_BUDGET));
  const totalBudget = Math.max(0, Math.floor(options.totalRouteBudget ?? TOTAL_ROUTE_BUDGET));
  const limit = candidates.length > denseBudget ? Math.min(denseBudget, totalBudget) : totalBudget;
  if (candidates.length <= limit) {
    return { selected: new Set(candidates.map(c => c.edgeId)) };
  }
  const priorityIds = new Set(options.priorityEdgeIds ?? []);
  const ordered: RouteCandidateInfo[] = [];
  for (const candidate of candidates) if (priorityIds.has(candidate.edgeId)) ordered.push(candidate);
  for (const candidate of candidates) {
    if (!priorityIds.has(candidate.edgeId) && candidate.internal) ordered.push(candidate);
  }
  const external = candidates
    .filter(c => !priorityIds.has(c.edgeId) && !c.internal)
    .sort((a, b) => (a.distanceSq ?? Infinity) - (b.distanceSq ?? Infinity) || a.edgeId.localeCompare(b.edgeId));
  ordered.push(...external);
  return { selected: new Set(ordered.slice(0, limit).map(c => c.edgeId)) };
}

export interface RouteCacheKeyOptions {
  revision?: string | number;
  level?: NoteRenderLevel;
  sourceOffset?: number;
  targetOffset?: number;
  clearance?: number;
  cornerRadius?: number;
  obstacles?: readonly Rect[];
}

function cacheNumber(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Stable key from rounded endpoint geometry, options, obstacles and revision. */
export function routeCacheKey(
  edgeId: string,
  source: Rect,
  target: Rect,
  options: RouteCacheKeyOptions = {},
): string {
  const rect = (r: Rect) => `${cacheNumber(r.x)},${cacheNumber(r.y)},${cacheNumber(r.w)},${cacheNumber(r.h)}`;
  const parts = [
    edgeId,
    rect(source),
    rect(target),
    `so${cacheNumber(options.sourceOffset ?? 0)}`,
    `to${cacheNumber(options.targetOffset ?? 0)}`,
    `c${cacheNumber(options.clearance ?? 14)}`,
    `k${cacheNumber(options.cornerRadius ?? 12)}`,
  ];
  if (options.revision !== undefined) parts.push(`rev:${String(options.revision)}`);
  if (options.level) parts.push(`lvl:${options.level}`);
  if (options.obstacles?.length) {
    const obstacleKeys = options.obstacles.map(rect).sort();
    parts.push('obs:' + obstacleKeys.join(';'));
  }
  return parts.join('|');
}

/**
 * Caché acotada de rutas estables. La clave debe venir de `routeCacheKey` para
 * invalidar cuando cambian posición, revisión u obstáculos.
 */
export class RouteCache {
  private readonly entries = new Map<string, RoutedConnector>();
  private readonly maxEntries: number;

  constructor(maxEntries = 2048) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): RoutedConnector | undefined {
    const hit = this.entries.get(key);
    if (hit === undefined) return undefined;
    // Refresh recency so active routes survive eviction.
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit;
  }

  set(key: string, route: RoutedConnector): void {
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, route);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  resolve(key: string, compute: () => RoutedConnector): RoutedConnector {
    const hit = this.get(key);
    if (hit) return hit;
    const route = compute();
    this.set(key, route);
    return route;
  }

  /** Descarta entradas que ya no corresponden al fotograma actual. */
  retain(keys: ReadonlySet<string>): void {
    for (const key of this.entries.keys()) {
      if (!keys.has(key)) this.entries.delete(key);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}

function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

function expandRect(r: Rect, margin: number): Rect {
  return { x: r.x - margin, y: r.y - margin, w: r.w + margin * 2, h: r.h + margin * 2 };
}

function routeObstacleArea(a: Rect, b: Rect): Rect {
  return expandRect(unionRect(a, b), ROUTE_OBSTACLE_MARGIN);
}

function centerDistanceSq(a: Rect, b: Rect): number {
  const dx = (a.x + a.w / 2) - (b.x + b.w / 2);
  const dy = (a.y + a.h / 2) - (b.y + b.h / 2);
  return dx * dx + dy * dy;
}

export interface RouteBuildOptions {
  /** Rectángulo visible real en coordenadas de mundo: descarta conexiones fuera de pantalla. */
  viewport?: Rect;
  /** Máximo de rutas con esquiva de obstáculos antes de degradar a geometría natural. */
  fullRouteBudget?: number;
  /** Si se supera, se podan primero stubs fuera de pantalla y luego internas. */
  denseEdgeBudget?: number;
  /** Límite duro de rutas totales (internas + externas). */
  totalRouteBudget?: number;
  /** Ids de conexión que se conservan antes que el resto al aplicar presupuestos. */
  priorityEdgeIds?: Iterable<string>;
  /** Caché persistente opcional; las claves incluyen extremos, opciones, obstáculos y revisión. */
  cache?: RouteCache;
  /** Revisión de layout/grafo para invalidar la caché. */
  revision?: string | number;
}

export function buildCanvasRoutes(
  notes: NoteWithPlacement[],
  edges: CanvasEdge[],
  level: NoteRenderLevel,
  portOffsets?: ReadonlyMap<string, number>,
  endpointRects?: ReadonlyMap<string, Rect>,
  options: RouteBuildOptions = {},
): CanvasRoute[] {
  const rects = new Map(notes.map(n => [n.id, rectForNote(n, level)]));
  // Allocate ports across mounted and remote endpoint footprints so an edge
  // keeps its anchor when its other end is offscreen.
  const allocationRects = endpointRects ? new Map([...endpointRects, ...rects]) : rects;
  const offsets = portOffsets ?? allocateConnectorPorts(allocationRects, edges);
  const grid = buildRectGrid(rects);
  const viewport = options.viewport;
  const fullBudget = Math.max(0, Math.floor(options.fullRouteBudget ?? FULL_ROUTE_BUDGET));
  const denseBudget = options.denseEdgeBudget ?? DENSE_EDGE_BUDGET;
  const priorityIds = new Set(options.priorityEdgeIds ?? []);

  type Candidate = { edge: CanvasEdge; sourceRect: Rect; targetRect: Rect; internal: boolean; index: number };
  const candidates: Candidate[] = [];
  for (const edge of edges) {
    const sourceRect = rects.get(edge.sourceId) ?? endpointRects?.get(edge.sourceId);
    const targetRect = rects.get(edge.targetId) ?? endpointRects?.get(edge.targetId);
    if (!sourceRect || !targetRect) continue;
    // Culling por geometría visible: si el corredor de la conexión no toca pantalla, no se rutea.
    if (viewport && !intersects(routeObstacleArea(sourceRect, targetRect), viewport)) continue;
    const internal = rects.has(edge.sourceId) && rects.has(edge.targetId);
    candidates.push({ edge, sourceRect, targetRect, internal, index: candidates.length });
  }

  // Presupuesto total: en grafos densos se sacrifican primero las conexiones
  // hacia notas fuera de pantalla, luego las internas; los ids prioritarios van primero.
  const selection = selectRoutes(
    candidates.map(c => ({
      edgeId: c.edge.id,
      internal: c.internal,
      distanceSq: centerDistanceSq(c.sourceRect, c.targetRect),
    })),
    {
      denseEdgeBudget: denseBudget,
      totalRouteBudget: options.totalRouteBudget ?? TOTAL_ROUTE_BUDGET,
      priorityEdgeIds: priorityIds,
    },
  );

  // Las rutas con esquiva también tienen presupuesto; prioridad primero.
  const fullRouteIds = new Set<string>();
  if (level === 'detail' && fullBudget > 0) {
    const eligible = candidates
      .filter(c => selection.selected.has(c.edge.id) && c.internal)
      .sort((a, b) => Number(priorityIds.has(b.edge.id)) - Number(priorityIds.has(a.edge.id)) || a.index - b.index);
    for (const candidate of eligible.slice(0, fullBudget)) fullRouteIds.add(candidate.edge.id);
  }

  const result: CanvasRoute[] = [];
  for (const { edge, sourceRect, targetRect } of candidates) {
    if (!selection.selected.has(edge.id)) continue;
    const routeOptions = {
      clearance: DEFAULT_ROUTE_CLEARANCE,
      cornerRadius: DEFAULT_ROUTE_CORNER_RADIUS,
      sourceOffset: offsets.get(edge.id + ':source'),
      targetOffset: offsets.get(edge.id + ':target'),
    };
    const useFullRoute = fullRouteIds.has(edge.id);
    let obstacles: Rect[] = [];
    if (useFullRoute) {
      obstacles = queryRectGrid(grid, routeObstacleArea(sourceRect, targetRect))
        .filter(entry => entry.id !== edge.sourceId && entry.id !== edge.targetId)
        .map(entry => entry.rect);
    }
    const computeRoute = () => routeEdge(sourceRect, targetRect, obstacles, routeOptions);
    let route: RoutedConnector;
    if (options.cache) {
      const key = routeCacheKey(edge.id, sourceRect, targetRect, {
        revision: options.revision,
        level,
        sourceOffset: routeOptions.sourceOffset,
        targetOffset: routeOptions.targetOffset,
        clearance: routeOptions.clearance,
        cornerRadius: routeOptions.cornerRadius,
        obstacles: useFullRoute ? obstacles : undefined,
      });
      route = options.cache.resolve(key, computeRoute);
    } else {
      route = computeRoute();
    }
    result.push({ edge, sourceRect, targetRect, route });
  }
  return result;
}

/** On a two-way link either arrowhead opens the note it points to. */
export function referenceTarget(edge: CanvasEdge, routes: readonly CanvasRoute[], x: number, y: number) {
  if (edge.reference === 'mutual') {
    const route = routes.find(item => item.edge === edge)?.route;
    if (route) {
      const start = route.samples[0], end = route.arrowBase;
      if (Math.hypot(start.x - x, start.y - y) < Math.hypot(end.x - x, end.y - y)) return edge.sourceId;
    }
  }
  return edge.targetId;
}

export function hitCanvasRoutes(routes: readonly CanvasRoute[], x: number, y: number, tolerance: number): CanvasEdge | null {
  let best: CanvasEdge | null = null, distance = tolerance;
  for (const { edge, route } of routes) {
    for (let j = 1; j < route.samples.length; j++) {
      const a = route.samples[j - 1], b = route.samples[j];
      const d = segmentDistance(x, y, a.x, a.y, b.x, b.y);
      if (d < distance) { distance = d; best = edge; }
    }
  }
  return best;
}
