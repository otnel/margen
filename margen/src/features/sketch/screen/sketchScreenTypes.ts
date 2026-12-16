import { createArc, createCircle, createSegment, DEG_TO_RAD, normalizeDeg, radToDeg, rulerParams } from '@/domain/geometry';
import type { CompassGuide, Point, RulerGuide } from '@/domain/geometry';
import type { GeometryElement } from '@/domain/types';
import type { SketchTool } from '../sketchPresentation';
import type { ProtractorMeasurement } from '../sketchTools';

/** Core instruments plus auxiliary measuring tools available in the editor. */
export type SketchEditorTool = SketchTool | 'measure' | 'protractor';
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export const DEFAULT_GRID_SIZE = 50;
export const SKETCH_INK = '#171717';
export const MAX_HISTORY = 40;

export interface RulerForm { x: string; y: string; length: string; angle: string }
export interface CompassForm { x: string; y: string; r: string; start: string; sweep: string }
export interface ElementForm {
  kind: 'segment' | 'circle' | 'arc';
  x1?: string;
  y1?: string;
  x2?: string;
  y2?: string;
  cx?: string;
  cy?: string;
  r?: string;
  start?: string;
  sweep?: string;
}

export interface RulerPreview { start: Point; end: Point }

export interface ProtractorState {
  points: Point[];
  measurement: ProtractorMeasurement | null;
}

export const EMPTY_PROTRACTOR: ProtractorState = { points: [], measurement: null };

export function paramValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function fmt(value: number): string {
  const r = Math.round(value * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

const NUMERIC_INPUT_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * Convierte el texto de un campo numérico en un número finito.
 * Acepta coma decimal y signo, pero rechaza prefijos hex/bin/oct y exponentes
 * (Number() los interpretaría silenciosamente).
 */
export function parseNum(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!NUMERIC_INPUT_RE.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function angleDegOf(center: Point, p: Point): number {
  return normalizeDeg(radToDeg(Math.atan2(p.y - center.y, p.x - center.x)));
}

export function elementToForm(el: GeometryElement): ElementForm {
  if (el.type === 'segment') {
    return { kind: 'segment', x1: fmt(el.x1), y1: fmt(el.y1), x2: fmt(el.x2), y2: fmt(el.y2) };
  }
  if (el.type === 'circle') {
    return { kind: 'circle', cx: fmt(el.cx), cy: fmt(el.cy), r: fmt(el.r) };
  }
  return {
    kind: 'arc',
    cx: fmt(el.cx),
    cy: fmt(el.cy),
    r: fmt(el.r),
    start: fmt(normalizeDeg(radToDeg(el.startRad))),
    sweep: fmt(radToDeg(el.sweepRad)),
  };
}

/** Convierte un formulario numérico en un elemento válido; lanza error en español si algo falla. */
export function elementFromForm(el: GeometryElement, form: ElementForm): GeometryElement {
  if (el.type === 'segment') {
    const x1 = parseNum(form.x1 ?? '');
    const y1 = parseNum(form.y1 ?? '');
    const x2 = parseNum(form.x2 ?? '');
    const y2 = parseNum(form.y2 ?? '');
    if (x1 === null || y1 === null || x2 === null || y2 === null) throw new Error('Introduce coordenadas válidas.');
    return createSegment(x1, y1, x2, y2, el.id);
  }
  if (el.type === 'circle') {
    const cx = parseNum(form.cx ?? '');
    const cy = parseNum(form.cy ?? '');
    const r = parseNum(form.r ?? '');
    if (cx === null || cy === null || r === null) throw new Error('Introduce centro y radio válidos.');
    return createCircle(cx, cy, r, el.id);
  }
  const cx = parseNum(form.cx ?? '');
  const cy = parseNum(form.cy ?? '');
  const r = parseNum(form.r ?? '');
  const start = parseNum(form.start ?? '');
  const sweep = parseNum(form.sweep ?? '');
  if (cx === null || cy === null || r === null || start === null || sweep === null) {
    throw new Error('Introduce valores válidos para el arco.');
  }
  return createArc(cx, cy, r, start * DEG_TO_RAD, sweep * DEG_TO_RAD, el.id);
}

export function rulerFormFromGuide(guide: RulerGuide): RulerForm {
  const params = rulerParams(guide);
  return { x: fmt(params.x), y: fmt(params.y), length: fmt(params.length), angle: fmt(params.angleDeg) };
}

export function compassFormFromGuide(guide: CompassGuide): CompassForm {
  return { x: fmt(guide.cx), y: fmt(guide.cy), r: fmt(guide.r), start: fmt(guide.startDeg), sweep: fmt(guide.sweepDeg) };
}
