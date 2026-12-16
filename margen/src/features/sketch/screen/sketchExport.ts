import type { Bounds } from '@/domain/geometry';
import type { SketchDocument } from '@/domain/types';
import { formatViewBox, paddedSketchBounds, sketchToSvg } from '@/domain/sketch';

export interface SketchExportLayout {
  bounds: Bounds;
  viewBox: string;
  width: number;
  height: number;
}

/**
 * Área visible y tamaño de salida fiel al contenido (con margen proporcional).
 * Sin contenido paddedSketchBounds devuelve la hoja completa como respaldo.
 */
export function sketchExportLayout(doc: SketchDocument, maxEdge = 1000): SketchExportLayout {
  const bounds = paddedSketchBounds(doc);
  const contentWidth = Math.max(1, bounds.maxX - bounds.minX);
  const contentHeight = Math.max(1, bounds.maxY - bounds.minY);
  const edge = Number.isFinite(maxEdge) && maxEdge > 0 ? maxEdge : 1000;
  const scale = edge / Math.max(contentWidth, contentHeight);
  return {
    bounds,
    viewBox: formatViewBox(bounds),
    width: Math.max(1, Math.round(contentWidth * scale)),
    height: Math.max(1, Math.round(contentHeight * scale)),
  };
}

/** SVG de exportación usando el viewBox de contenido. */
export function sketchExportSvg(
  doc: SketchDocument,
  options: { maxEdge?: number; background?: string | null; inkOverride?: string | null } = {},
): string {
  const layout = sketchExportLayout(doc, options.maxEdge);
  return sketchToSvg(doc, {
    viewBox: layout.viewBox,
    width: layout.width,
    height: layout.height,
    background: options.background,
    strokeColorOverride: options.inkOverride ?? null,
  });
}
