import type { CameraState, Edge, NoteWithPlacement } from '@/domain/types';
import type { CanvasEdge } from '../../domain/knowledge';
import type { NoteRenderLevel } from './composition';
import { naturalGeometry, rectForNote, routeEdge, type Rect, type RoutedConnector } from './layout';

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
  for (const note of notes) {
    const r = rectForNote(note);
    rects.set(note.id,r);
    const x0 = Math.floor(r.x / CELL), x1 = Math.floor((r.x + r.w) / CELL);
    const y0 = Math.floor(r.y / CELL), y1 = Math.floor((r.y + r.h) / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { large.push(note); continue; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = x + ':' + y;
      const bucket = cells.get(key);
      if (bucket) bucket.push(note); else cells.set(key, [note]);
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
  const r = rectForNote(note);
  return Math.floor((r.x + r.w / 2) / cell) + ':' + Math.floor((r.y + r.h / 2) / cell);
}

export function groupNotes(notes: NoteWithPlacement[], cell = OVERVIEW_CELL): SpatialGroup[] {
  const groups = new Map<string, SpatialGroup>();
  for (const n of notes) {
    const r = rectForNote(n);
    const ix = Math.floor((r.x + r.w / 2) / cell), iy = Math.floor((r.y + r.h / 2) / cell);
    const id = groupKey(n, cell);
    const g = groups.get(id);
    if (g) {
      g.count++;
      const x = Math.min(g.rect.x, r.x), y = Math.min(g.rect.y, r.y);
      g.rect = { x, y, w: Math.max(g.rect.x + g.rect.w, r.x + r.w) - x, h: Math.max(g.rect.y + g.rect.h, r.y + r.h) - y };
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
  let best: Edge | null = null;
  let bestDistance = tolerance;
  for (const e of edges) {
    const a = rects.get(e.sourceId);
    const b = rects.get(e.targetId);
    if (!a || !b) continue;
    const nearby = queryRectGrid(grid, routeObstacleArea(a, b));
    const obstacles = nearby.filter(entry => entry.id !== e.sourceId && entry.id !== e.targetId).map(entry => entry.rect);
    const route = routeEdge(a, b, obstacles, { clearance: 10, cornerRadius: 10 });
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
  const keys = new Map(notes.map(n => [n.id, groupKey(n, cell)]));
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

/** Allocate from the whole graph, independently of which notes happen to be mounted. */
export function allocateConnectorPorts(rects: ReadonlyMap<string, Rect>, edges: readonly Edge[]): Map<string, number> {
  type Endpoint = { edgeId: string; end: 'source' | 'target'; preferred: number; span: number; center: number; natural: number };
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
      const entry = {edgeId:edge.id,end,preferred:horizontal?other.y+other.h/2:other.x+other.w/2,
        span:horizontal?r.h:r.w, center:horizontal?r.y+r.h/2:r.x+r.w/2, natural:horizontal?y:x};
      const list = buckets.get(key);
      if (list) list.push(entry); else buckets.set(key,[entry]);
    };
    add(edge.sourceId,'source',a,g.p1x,g.p1y,b);
    add(edge.targetId,'target',b,g.p2x,g.p2y,a);
  }
  for (const endpoints of buckets.values()) {
    if (endpoints.length < 2) continue;
    endpoints.sort((a,b)=>a.preferred-b.preferred || a.edgeId.localeCompare(b.edgeId));
    const step = Math.min(12, Math.max(0,endpoints[0].span-16)/(endpoints.length-1));
    endpoints.forEach((e,j)=>offsets.set(e.edgeId+':'+e.end,e.center+(j-(endpoints.length-1)/2)*step-e.natural));
  }
  return offsets;
}

/** Margen extra alrededor de una ruta para consultar solo obstáculos potencialmente relevantes. */
const ROUTE_OBSTACLE_MARGIN = 64;
/** Presupuesto de rutas con esquiva de obstáculos en detalle; el resto usa geometría natural simple. */
export const FULL_ROUTE_BUDGET = 180;
/** Umbral adaptativo de conexiones antes de podar primero los extremos fuera de pantalla. */
export const DENSE_EDGE_BUDGET = 300;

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
  /** Si se supera, se conservan todas las conexiones internas y se podan stubs fuera de pantalla. */
  denseEdgeBudget?: number;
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
  const offsets = portOffsets ?? allocateConnectorPorts(rects, edges);
  const grid = buildRectGrid(rects);
  const viewport = options.viewport;
  const fullBudget = options.fullRouteBudget ?? FULL_ROUTE_BUDGET;
  const denseBudget = options.denseEdgeBudget ?? DENSE_EDGE_BUDGET;

  type Candidate = { edge: CanvasEdge; sourceRect: Rect; targetRect: Rect; internal: boolean };
  const candidates: Candidate[] = [];
  for (const edge of edges) {
    const sourceRect = rects.get(edge.sourceId) ?? endpointRects?.get(edge.sourceId);
    const targetRect = rects.get(edge.targetId) ?? endpointRects?.get(edge.targetId);
    if (!sourceRect || !targetRect) continue;
    // Culling por geometría visible: si el corredor de la conexión no toca pantalla, no se rutea.
    if (viewport && !intersects(routeObstacleArea(sourceRect, targetRect), viewport)) continue;
    const internal = rects.has(edge.sourceId) && rects.has(edge.targetId);
    candidates.push({ edge, sourceRect, targetRect, internal });
  }

  // En grafos densos se sacrifican primero las conexiones hacia notas fuera de pantalla,
  // nunca las que unen dos notas visibles; el modelo de datos no cambia.
  let allowedExternal: Set<string> | null = null;
  if (candidates.length > denseBudget) {
    const internalCount = candidates.reduce((n, c) => n + (c.internal ? 1 : 0), 0);
    const externalBudget = Math.max(0, denseBudget - internalCount);
    const external = candidates
      .filter(c => !c.internal)
      .sort((x, y) => centerDistanceSq(x.sourceRect, x.targetRect) - centerDistanceSq(y.sourceRect, y.targetRect) || x.edge.id.localeCompare(y.edge.id));
    allowedExternal = new Set(external.slice(0, externalBudget).map(c => c.edge.id));
  }

  const result: CanvasRoute[] = [];
  let fullRoutesUsed = 0;
  for (const { edge, sourceRect, targetRect, internal } of candidates) {
    if (!internal && allowedExternal && !allowedExternal.has(edge.id)) continue;
    const routeOptions = {
      clearance: 10,
      cornerRadius: 10,
      sourceOffset: offsets.get(edge.id + ':source'),
      targetOffset: offsets.get(edge.id + ':target'),
    };
    const useFullRoute = level === 'detail' && internal && fullRoutesUsed < fullBudget;
    let obstacles: Rect[] = [];
    if (useFullRoute) {
      fullRoutesUsed += 1;
      obstacles = queryRectGrid(grid, routeObstacleArea(sourceRect, targetRect))
        .filter(entry => entry.id !== edge.sourceId && entry.id !== edge.targetId)
        .map(entry => entry.rect);
    }
    result.push({ edge, sourceRect, targetRect, route: routeEdge(sourceRect, targetRect, obstacles, routeOptions) });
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
