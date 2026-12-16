import React, { useCallback, useRef } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import type { SketchDocument } from '@/domain/types';
import { buildStrokePath, displayInkColor, parseViewBox, resolveSketchViewBox, strokeRenderWidth } from '@/domain/sketch';
import { elementPath, type Bounds } from '@/domain/geometry';

interface SketchPreviewProps {
  doc: SketchDocument;
  width: number;
  height: number;
  /** Fondo del boceto; por defecto blanco como papel. */
  background?: string | null;
  inkOverride?: string | null;
  geometryColor?: string;
  /** Theme-aware foreground for default ink only; explicit ink colors are preserved. */
  foreground?: string;
  /**
   * Grosor mínimo de trazo en píxeles de pantalla (0 = fiel al documento).
   * Compensa el escalado de miniaturas pequeñas sin alterar el documento ni la exportación.
   */
  minStrokeWidth?: number;
  /** Rectángulo visible en coordenadas del documento ("minX minY ancho alto"). */
  viewBox?: string;
  /** Área visible en coordenadas del documento; se usa si `viewBox` no es válido. */
  bounds?: Bounds;
  /** Se llama una vez cuando el SVG terminó de medirse. */
  onReady?: () => void;
}

/** Miniatura vectorial fiel de un boceto (tinta libre + elementos geométricos). */
export function SketchPreview({
  doc,
  width,
  height,
  background = '#FFFFFF',
  inkOverride = null,
  geometryColor = '#171717',
  foreground = '#171717',
  minStrokeWidth = 0,
  viewBox,
  bounds,
  onReady,
}: SketchPreviewProps) {
  const resolvedViewBox = resolveSketchViewBox(doc, { viewBox, bounds });
  const view = parseViewBox(resolvedViewBox) ?? { minX: 0, minY: 0, maxX: doc.width, maxY: doc.height };
  const viewWidth = Math.max(0, view.maxX - view.minX);
  const viewHeight = Math.max(0, view.maxY - view.minY);
  const displayScale = Math.min(width / Math.max(1, viewWidth), height / Math.max(1, viewHeight));
  const minDocumentStroke = minStrokeWidth > 0 && displayScale > 0 ? minStrokeWidth / displayScale : 0;
  const elementStrokeWidth = Math.max(2, minDocumentStroke);
  const notified = useRef(false);
  const handleLayout = useCallback(() => {
    if (notified.current) return;
    notified.current = true;
    onReady?.();
  }, [onReady]);
  return (
    <Svg
      width={width}
      height={height}
      viewBox={resolvedViewBox}
      preserveAspectRatio="xMidYMid meet"
      onLayout={onReady ? handleLayout : undefined}
    >
      {background ? (
        <Rect
          x={view.minX}
          y={view.minY}
          width={viewWidth}
          height={viewHeight}
          fill={background}
        />
      ) : null}
      {doc.strokes.map((stroke) => (
        <Path
          key={stroke.id}
          d={buildStrokePath(stroke.points)}
          stroke={inkOverride ?? displayInkColor(stroke.color, foreground)}
          strokeWidth={Math.max(strokeRenderWidth(stroke), minDocumentStroke)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {doc.elements.map((el) => (
        <Path key={el.id} d={elementPath(el)} stroke={inkOverride ?? geometryColor} strokeWidth={elementStrokeWidth} strokeLinecap="round" fill="none" />
      ))}
    </Svg>
  );
}
