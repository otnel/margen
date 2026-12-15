import { nodeMetrics } from '@/design/tokens';
import type { CameraState, NoteWithPlacement } from '@/domain/types';
import { deriveSummary, truncate } from '@/domain/text';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 2.5;

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/** Estimación determinista de la altura del nodo; onLayout la corrige con la altura real. */
export function estimateNodeHeight(note: Pick<NoteWithPlacement, 'body' | 'attachmentCount' | 'imageUri' | 'hasSketch'>): number {
  const { title, excerpt } = deriveSummary(note.body);
  const titleLines = Math.max(1, Math.min(nodeMetrics.maxTitleLines, Math.ceil(truncate(title, 120).length / 23)));
  const excerptLines = excerpt ? Math.min(nodeMetrics.maxExcerptLines, Math.ceil(truncate(excerpt, 180).length / 30)) : 0;
  let h = nodeMetrics.padding * 2;
  h += titleLines * 21;
  if (excerptLines > 0) h += 4 + excerptLines * 18;
  if (note.imageUri) h += 8 + nodeMetrics.thumbnailHeight;
  if (note.attachmentCount > 0) h += 6 + 16;
  return Math.max(nodeMetrics.minHeight, Math.round(h));
}

export function noteHeight(note: NoteWithPlacement): number {
  return note.placement.height > 20 ? note.placement.height : estimateNodeHeight(note);
}

export function rectForNote(note: NoteWithPlacement): Rect {
  return { x: note.placement.x, y: note.placement.y, w: note.placement.width, h: noteHeight(note) };
}

function fmt(n: number): string {
  'worklet';
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

/** Curva de Bézier cúbica entre los bordes visibles de dos rectángulos. */
export function edgeAnchors(a: Rect, b: Rect): { p1x: number; p1y: number; c1x: number; c1y: number; c2x: number; c2y: number; p2x: number; p2y: number } {
  'worklet';
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const dir = dx >= 0 ? 1 : -1;
    const p1x = dir > 0 ? a.x + a.w : a.x;
    const p1y = acy;
    const p2x = dir > 0 ? b.x : b.x + b.w;
    const p2y = bcy;
    const c = Math.max(36, Math.abs(p2x - p1x) * 0.45);
    return { p1x, p1y, c1x: p1x + dir * c, c1y: p1y, c2x: p2x - dir * c, c2y: p2y, p2x, p2y };
  }
  const dir = dy >= 0 ? 1 : -1;
  const p1x = acx;
  const p1y = dir > 0 ? a.y + a.h : a.y;
  const p2x = bcx;
  const p2y = dir > 0 ? b.y : b.y + b.h;
  const c = Math.max(36, Math.abs(p2y - p1y) * 0.45);
  return { p1x, p1y, c1x: p1x, c1y: p1y + dir * c, c2x: p2x, c2y: p2y - dir * c, p2x, p2y };
}

export function edgePathD(a: Rect, b: Rect): string {
  'worklet';
  const p = edgeAnchors(a, b);
  return `M${fmt(p.p1x)} ${fmt(p.p1y)}C${fmt(p.c1x)} ${fmt(p.c1y)} ${fmt(p.c2x)} ${fmt(p.c2y)} ${fmt(p.p2x)} ${fmt(p.p2y)}`;
}

/** Triángulo de flecha para relaciones dirigidas, apoyado en el extremo destino. */
export function edgeArrowPoints(a: Rect, b: Rect, zoom = 1): string {
  'worklet';
  const p = edgeAnchors(a, b);
  let tx = p.p2x - p.c2x;
  let ty = p.p2y - p.c2y;
  const len = Math.hypot(tx, ty);
  if (len < 0.001) {
    tx = p.p2x - p.p1x;
    ty = p.p2y - p.p1y;
  }
  const l2 = Math.hypot(tx, ty) || 1;
  const ux = tx / l2;
  const uy = ty / l2;
  const scale = Math.max(0.15, zoom);
  const size = 9 / scale;
  const half = 4.2 / scale;
  const tipX = p.p2x;
  const tipY = p.p2y;
  const baseX = tipX - ux * size;
  const baseY = tipY - uy * size;
  const px = -uy;
  const py = ux;
  const leftX = baseX + px * half;
  const leftY = baseY + py * half;
  const rightX = baseX - px * half;
  const rightY = baseY - py * half;
  return `${fmt(tipX)},${fmt(tipY)} ${fmt(leftX)},${fmt(leftY)} ${fmt(rightX)},${fmt(rightY)}`;
}

export function edgeLabelPoint(a: Rect, b: Rect): { x: number; y: number } {
  const p = edgeAnchors(a, b);
  // Punto medio de la curva cúbica en t = 0.5.
  const x = 0.125 * p.p1x + 0.375 * p.c1x + 0.375 * p.c2x + 0.125 * p.p2x;
  const y = 0.125 * p.p1y + 0.375 * p.c1y + 0.375 * p.c2y + 0.125 * p.p2y;
  return { x, y };
}

/** Busca una posición libre (sin solapar notas) cerca del punto deseado. */
export function findFreeSpot(
  notes: Pick<NoteWithPlacement, 'placement'>[],
  x: number,
  y: number,
  width = nodeMetrics.width,
  estimatedHeight = 100,
): { x: number; y: number } {
  const overlap = (px: number, py: number) =>
    notes.some(
      (n) =>
        px < n.placement.x + n.placement.width + 24 &&
        px + width + 24 > n.placement.x &&
        py < n.placement.y + n.placement.height + 24 &&
        py + estimatedHeight + 24 > n.placement.y,
    );
  let cx = x;
  let cy = y;
  for (let i = 0; i < 24 && overlap(cx, cy); i += 1) {
    cy += estimatedHeight + 36;
  }
  return { x: cx, y: cy };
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
export function cameraCenteredOnNote(note: Pick<NoteWithPlacement, 'placement'>, viewport: { width: number; height: number; top: number; bottom: number }, zoom: number): CameraState {
  const z = clampZoom(Math.max(zoom, 0.8));
  const r = { x: note.placement.x, y: note.placement.y, w: note.placement.width, h: note.placement.height };
  return {
    z,
    x: viewport.width / 2 - (r.x + r.w / 2) * z,
    y: viewport.top + (viewport.height - viewport.top - viewport.bottom) / 2 - (r.y + r.h / 2) * z,
  };
}

export function edgeBounds(notes: NoteWithPlacement[]): { x: number; y: number; w: number; h: number } | null {
  if (!notes.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of notes) {
    const r = rectForNote(n);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  const pad = 320;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
