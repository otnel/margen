import type { GeometryElement, SketchDocument, Stroke, StrokePoint } from './types';
import { newId } from './ids';
import {
  clamp,
  distance,
  distancePointToElement,
  elementBounds,
  elementPath,
  formatNumber,
  isFiniteNumber,
  sanitizeElement,
  type Bounds,
} from './geometry';

export const SKETCH_FORMAT_VERSION = 1 as const;
export const SKETCH_WIDTH = 1000;
export const SKETCH_HEIGHT = 1000;
export const MAX_POINTS_PER_STROKE = 20000;
export const MAX_STROKES = 5000;
export const MAX_ELEMENTS = 5000;
export const MAX_TOTAL_POINTS = 200000;
export const DEFAULT_STROKE_COLOR = '#171717';
export const DEFAULT_STROKE_WIDTH = 2.6;

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeInkColor(color: unknown): string {
  return typeof color === 'string' && COLOR_RE.test(color) ? color : DEFAULT_STROKE_COLOR;
}

/** Adapt only the default document ink for display. Never mutate stored or exported colors. */
export function displayInkColor(color: unknown, foreground: string): string {
  const normalized = normalizeInkColor(color);
  return normalized.toLowerCase() === DEFAULT_STROKE_COLOR.toLowerCase() ? foreground : normalized;
}

export function createEmptySketch(): SketchDocument {
  return {
    formatVersion: SKETCH_FORMAT_VERSION,
    width: SKETCH_WIDTH,
    height: SKETCH_HEIGHT,
    strokes: [],
    elements: [],
  };
}

export function cloneSketch(doc: SketchDocument): SketchDocument {
  return {
    formatVersion: doc.formatVersion,
    width: doc.width,
    height: doc.height,
    strokes: doc.strokes.map((s) => ({ ...s, points: s.points.map((pt) => ({ ...pt })) })),
    elements: doc.elements.map((el) => ({ ...el })),
  };
}

export function createStroke(
  points: StrokePoint[],
  options: { color?: string; width?: number; id?: string } = {},
): Stroke {
  if (!Array.isArray(points) || points.length === 0) throw new Error('El trazo necesita al menos un punto.');
  const clean: StrokePoint[] = [];
  for (const pt of points) {
    if (!pt || !isFiniteNumber(pt.x) || !isFiniteNumber(pt.y)) throw new Error('Punto de trazo inválido.');
    const p = isFiniteNumber(pt.p) ? clamp(pt.p, 0, 1) : 0.5;
    const last = clean[clean.length - 1];
    if (last && distance(last, pt) < 0.01) continue;
    clean.push({ x: pt.x, y: pt.y, p });
  }
  if (!clean.length) clean.push({ x: points[0].x, y: points[0].y, p: 0.5 });
  const width = isFiniteNumber(options.width) ? clamp(options.width, 0.5, 40) : DEFAULT_STROKE_WIDTH;
  return {
    id: options.id ?? newId('stroke'),
    color: normalizeInkColor(options.color ?? DEFAULT_STROKE_COLOR),
    width,
    points: clean,
  };
}

export function sanitizeStroke(raw: unknown, index = 0): Stroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.points) || obj.points.length === 0 || obj.points.length > MAX_POINTS_PER_STROKE) return null;
  const points: StrokePoint[] = [];
  for (const item of obj.points) {
    if (!item || typeof item !== 'object') return null;
    const pt = item as Record<string, unknown>;
    if (!isFiniteNumber(pt.x) || !isFiniteNumber(pt.y)) return null;
    if (Math.abs(pt.x) > 100000 || Math.abs(pt.y) > 100000) return null;
    points.push({ x: pt.x, y: pt.y, p: isFiniteNumber(pt.p) ? clamp(pt.p, 0, 1) : 0.5 });
  }
  const width = isFiniteNumber(obj.width) ? clamp(obj.width, 0.5, 40) : DEFAULT_STROKE_WIDTH;
  const id = typeof obj.id === 'string' && obj.id.length > 0 && obj.id.length <= 128 ? obj.id : `stroke_import_${index}`;
  const clean: StrokePoint[] = [];
  for (const pt of points) {
    const last = clean[clean.length - 1];
    if (last && distance(last, pt) < 0.01) continue;
    clean.push(pt);
  }
  if (!clean.length) clean.push(points[0]);
  return { id, color: normalizeInkColor(obj.color), width, points: clean };
}

/** Valida un documento de boceto no confiable (importación). Devuelve null si es inválido. */
export function validateSketchDocument(raw: unknown): SketchDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.formatVersion !== SKETCH_FORMAT_VERSION && obj.formatVersion !== undefined) return null;
  const width = obj.width;
  const height = obj.height;
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  if (width < 100 || width > 10000 || height < 100 || height > 10000) return null;
  if (!Array.isArray(obj.strokes) || !Array.isArray(obj.elements)) return null;
  if (obj.strokes.length > MAX_STROKES || obj.elements.length > MAX_ELEMENTS) return null;
  const strokes: Stroke[] = [];
  const usedStrokeIds = new Set<string>();
  let totalPoints = 0;
  for (let i = 0; i < obj.strokes.length; i += 1) {
    const stroke = sanitizeStroke(obj.strokes[i], i);
    if (!stroke) return null;
    totalPoints += stroke.points.length;
    if (totalPoints > MAX_TOTAL_POINTS) return null;
    if (usedStrokeIds.has(stroke.id)) stroke.id = newId('stroke');
    usedStrokeIds.add(stroke.id);
    strokes.push(stroke);
  }
  const elements: GeometryElement[] = [];
  const usedElementIds = new Set<string>();
  for (let i = 0; i < obj.elements.length; i += 1) {
    const el = sanitizeElement(obj.elements[i]);
    if (!el) return null;
    if (usedElementIds.has(el.id)) el.id = newId('geo');
    usedElementIds.add(el.id);
    elements.push(el);
  }
  return { formatVersion: SKETCH_FORMAT_VERSION, width, height, strokes, elements };
}

export function buildStrokePath(points: StrokePoint[]): string {
  if (!points.length) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M${formatNumber(p.x)} ${formatNumber(p.y)}l0.01 0`;
  }
  let d = `M${formatNumber(points[0].x)} ${formatNumber(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const current = points[i];
    const next = points[i + 1];
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    d += `Q${formatNumber(current.x)} ${formatNumber(current.y)} ${formatNumber(midX)} ${formatNumber(midY)}`;
  }
  const last = points[points.length - 1];
  d += `L${formatNumber(last.x)} ${formatNumber(last.y)}`;
  return d;
}

export function strokeAveragePressure(stroke: Stroke): number {
  if (!stroke.points.length) return 0.5;
  let sum = 0;
  for (const pt of stroke.points) sum += isFiniteNumber(pt.p) ? pt.p : 0.5;
  return sum / stroke.points.length;
}

/** La presión capturada modula el grosor del trazo; sin stylus (0.5) conserva el ancho base. */
export function strokeRenderWidth(stroke: Stroke): number {
  const avg = strokeAveragePressure(stroke);
  return stroke.width * clamp(0.7 + 0.6 * avg, 0.6, 1.5);
}

export function addStroke(doc: SketchDocument, stroke: Stroke): SketchDocument {
  return { ...doc, strokes: [...doc.strokes, stroke] };
}

export function addElement(doc: SketchDocument, element: GeometryElement): SketchDocument {
  return { ...doc, elements: [...doc.elements, element] };
}

export function replaceElement(doc: SketchDocument, element: GeometryElement): SketchDocument {
  return { ...doc, elements: doc.elements.map((el) => (el.id === element.id ? element : el)) };
}

export function removeItem(doc: SketchDocument, itemId: string): SketchDocument {
  return {
    ...doc,
    strokes: doc.strokes.filter((s) => s.id !== itemId),
    elements: doc.elements.filter((el) => el.id !== itemId),
  };
}

export function sketchIsEmpty(doc: SketchDocument): boolean {
  return doc.strokes.length === 0 && doc.elements.length === 0;
}

export function sketchBounds(doc: SketchDocument): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number, margin: number) => {
    minX = Math.min(minX, x - margin);
    minY = Math.min(minY, y - margin);
    maxX = Math.max(maxX, x + margin);
    maxY = Math.max(maxY, y + margin);
  };
  for (const stroke of doc.strokes) {
    const margin = strokeRenderWidth(stroke) / 2;
    for (const pt of stroke.points) include(pt.x, pt.y, margin);
  }
  for (const el of doc.elements) {
    const b = elementBounds(el);
    include(b.minX, b.minY, 4);
    include(b.maxX, b.maxY, 4);
  }
  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY };
}

export function hitTestStroke(stroke: Stroke, p: { x: number; y: number }, tolerance: number): boolean {
  const tol = tolerance + strokeRenderWidth(stroke) / 2;
  const pts = stroke.points;
  if (pts.length === 1) return distance(p, pts[0]) <= tol;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let t = 0;
    if (len2 > 1e-9) t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
    const cx = a.x + dx * t;
    const cy = a.y + dy * t;
    if (Math.hypot(p.x - cx, p.y - cy) <= tol) return true;
  }
  return false;
}

/** Devuelve una copia sin el elemento o trazo alcanzado por el borrador, o null si no hubo cambios. */
export function eraseAt(doc: SketchDocument, p: { x: number; y: number }, tolerance: number): SketchDocument | null {
  for (let i = doc.elements.length - 1; i >= 0; i -= 1) {
    if (distancePointToElement(p, doc.elements[i]) <= tolerance) {
      return { ...doc, elements: doc.elements.filter((_, idx) => idx !== i) };
    }
  }
  for (let i = doc.strokes.length - 1; i >= 0; i -= 1) {
    if (hitTestStroke(doc.strokes[i], p, tolerance)) {
      return { ...doc, strokes: doc.strokes.filter((_, idx) => idx !== i) };
    }
  }
  return null;
}

export interface SvgOptions {
  /** Color de fondo; null para fondo transparente. */
  background?: string | null;
  strokeColorOverride?: string | null;
}

export function sketchToSvg(doc: SketchDocument, options: SvgOptions = {}): string {
  const background = options.background === undefined ? '#FFFFFF' : options.background;
  const w = formatNumber(doc.width);
  const h = formatNumber(doc.height);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
  ];
  if (background) {
    parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${background}"/>`);
  }
  parts.push('<g fill="none" stroke-linecap="round" stroke-linejoin="round">');
  const inkOverride = options.strokeColorOverride ?? null;
  for (const stroke of doc.strokes) {
    parts.push(
      `<path d="${buildStrokePath(stroke.points)}" stroke="${inkOverride ?? normalizeInkColor(stroke.color)}" stroke-width="${formatNumber(strokeRenderWidth(stroke))}"/>`,
    );
  }
  for (const el of doc.elements) {
    parts.push(`<path d="${elementPath(el)}" stroke="${inkOverride ?? '#171717'}" stroke-width="2"/>`);
  }
  parts.push('</g></svg>');
  return parts.join('');
}

export function sketchSummary(doc: SketchDocument): string {
  const strokes = doc.strokes.length;
  const elements = doc.elements.length;
  const parts: string[] = [];
  if (strokes) parts.push(`${strokes} ${strokes === 1 ? 'trazo' : 'trazos'}`);
  if (elements) parts.push(`${elements} ${elements === 1 ? 'elemento' : 'elementos'}`);
  return parts.length ? parts.join(' · ') : 'Boceto vacío';
}

/** Stored freehand source is not an empty drawing when reading or decoding fails. */
export function decodeStoredSketch(source: string, elements: GeometryElement[], width: number, height: number): SketchDocument {
  const raw: unknown = JSON.parse(source);
  if (!raw || typeof raw !== 'object') throw new Error('El archivo del boceto está dañado.');
  const data = raw as Record<string, unknown>;
  if (data.width !== width || data.height !== height) throw new Error('Las dimensiones del boceto no coinciden con su registro.');
  const doc = validateSketchDocument({ ...data, elements });
  if (!doc) throw new Error('El archivo del boceto está dañado.');
  return doc;
}
