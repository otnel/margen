import { clamp } from '../../domain/geometry';

export type SketchTool = 'pen' | 'eraser' | 'ruler' | 'compass' | 'select' | 'hand';
export const sketchToolOrder: readonly SketchTool[] = ['pen', 'eraser', 'ruler', 'compass', 'select', 'hand'];
export const MIN_SKETCH_SCALE = 0.001;
export const MAX_SKETCH_SCALE = 8;
export interface SketchViewState { scale: number; tx: number; ty: number }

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
