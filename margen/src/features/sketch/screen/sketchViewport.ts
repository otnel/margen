import type { Bounds } from '@/domain/geometry';
import { fitSketchViewport, type SketchViewState } from '../sketchPresentation';

/** Centrar y ajustar un área de contenido (documento) dentro del lienzo visible. */
export function fitBoundsViewport(w: number, h: number, bounds: Bounds): SketchViewState {
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const base = fitSketchViewport(w, h, width, height);
  return {
    scale: base.scale,
    tx: base.tx - bounds.minX * base.scale,
    ty: base.ty - bounds.minY * base.scale,
  };
}
