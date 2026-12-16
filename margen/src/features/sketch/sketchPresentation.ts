import type { IconName } from '../../components/Icon';
import { clamp } from '../../domain/geometry';
import type { GeometryElement } from '../../domain/types';

export type SketchTool = 'pen' | 'eraser' | 'ruler' | 'compass' | 'select' | 'hand';
export const sketchToolOrder: readonly SketchTool[] = ['pen', 'eraser', 'ruler', 'compass', 'select', 'hand'];
export const MIN_SKETCH_SCALE = 0.001;
export const MAX_SKETCH_SCALE = 8;
export interface SketchViewState { scale: number; tx: number; ty: number }

export interface SketchToolMeta {
  icon: IconName;
  label: string;
  hint: string;
}

/** Etiquetas, descripciones e iconos de las seis herramientas principales. */
export const sketchToolMeta: Readonly<Record<SketchTool, SketchToolMeta>> = {
  pen: { icon: 'pen', label: 'Lápiz', hint: 'Dibuja trazos libres.' },
  eraser: { icon: 'eraser', label: 'Borrador', hint: 'Retira trazos u objetos completos.' },
  ruler: { icon: 'ruler', label: 'Regla', hint: 'Traza segmentos alineados.' },
  compass: { icon: 'compass', label: 'Compás', hint: 'Construye círculos o arcos.' },
  select: { icon: 'check-square', label: 'Seleccionar', hint: 'Edita un objeto geométrico.' },
  hand: { icon: 'hand', label: 'Mover lienzo', hint: 'Desplaza la hoja sin dibujar.' },
};

/** Instrumentos auxiliares opcionales (medir, transportador, cuadrícula). */
export type SketchAuxTool = 'measure' | 'protractor' | 'grid';
export const sketchAuxToolOrder: readonly SketchAuxTool[] = ['measure', 'protractor', 'grid'];
export interface SketchInstrumentMeta {
  label: string;
  hint: string;
}
export interface SketchAuxToolMeta extends SketchInstrumentMeta {
  icon: IconName;
}
export const sketchAuxToolMeta: Readonly<Record<SketchAuxTool, SketchAuxToolMeta>> = {
  measure: { icon: 'measure', label: 'Medir', hint: 'Mide la distancia entre dos puntos o un objeto.' },
  protractor: { icon: 'protractor', label: 'Transportador', hint: 'Mide un ángulo o construye uno con valor definido.' },
  grid: { icon: 'grid', label: 'Cuadrícula', hint: 'Ajusta y alinea los trazos a una cuadrícula opcional.' },
};
export type SketchInstrument = SketchTool | SketchAuxTool;
export const sketchInstrumentMeta: Readonly<Record<SketchInstrument, SketchInstrumentMeta>> = {
  pen: sketchToolMeta.pen,
  eraser: sketchToolMeta.eraser,
  ruler: sketchToolMeta.ruler,
  compass: sketchToolMeta.compass,
  select: sketchToolMeta.select,
  hand: sketchToolMeta.hand,
  measure: sketchAuxToolMeta.measure,
  protractor: sketchAuxToolMeta.protractor,
  grid: sketchAuxToolMeta.grid,
};

/** Nombre breve y accesible de un elemento geométrico según su posición 1-based. */
export function sketchElementName(element: GeometryElement, index: number): string {
  const type = element.type === 'segment' ? 'Segmento' : element.type === 'circle' ? 'Círculo' : 'Arco';
  return `${type} ${index + 1}`;
}

/** Lista de nombres accesibles en el orden de los elementos del documento. */
export function sketchElementNames(elements: readonly GeometryElement[]): string[] {
  return elements.map((element, index) => sketchElementName(element, index));
}

/** Porcentaje visible de zoom (p. ej. "100%"). Un valor inválido se muestra como 100%. */
export function sketchScaleLabel(scale: number): string {
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return `${Math.round(safe * 100)}%`;
}

/** The drawing viewport starts below the header, not at the screen origin. */
export function fitSketchViewport(w: number, h: number, paperW: number, paperH: number): SketchViewState {
  const scale = clamp(Math.min(Math.max(1,w-24)/Math.max(1,paperW), Math.max(1,h-24)/Math.max(1,paperH)),MIN_SKETCH_SCALE,4);
  return { scale, tx:(w-paperW*scale)/2, ty:(h-paperH*scale)/2 };
}

/** Zoom around the visible paper area's center, keeping the same world point under it. */
export function zoomSketchViewport(view: SketchViewState, w: number, h: number, factor: number): SketchViewState {
  if (!Number.isFinite(factor) || factor <= 0 || view.scale <= 0) return view;
  const scale = clamp(view.scale*factor,MIN_SKETCH_SCALE,MAX_SKETCH_SCALE);
  const k = scale/view.scale;
  return { scale, tx:w/2-(w/2-view.tx)*k, ty:h/2-(h/2-view.ty)*k };
}
