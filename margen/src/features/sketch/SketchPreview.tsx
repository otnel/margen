import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import type { SketchDocument } from '@/domain/types';
import { buildStrokePath, displayInkColor, strokeRenderWidth } from '@/domain/sketch';
import { elementPath, formatNumber } from '@/domain/geometry';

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
}

/** Miniatura vectorial fiel de un boceto (tinta libre + elementos geométricos). */
export function SketchPreview({ doc, width, height, background = '#FFFFFF', inkOverride = null, geometryColor = '#171717', foreground = '#171717' }: SketchPreviewProps) {
  const w = formatNumber(doc.width);
  const h = formatNumber(doc.height);
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${w} ${h}`}>
      {background ? <Rect x={0} y={0} width={doc.width} height={doc.height} fill={background} /> : null}
      {doc.strokes.map((stroke) => (
        <Path
          key={stroke.id}
          d={buildStrokePath(stroke.points)}
          stroke={inkOverride ?? displayInkColor(stroke.color, foreground)}
          strokeWidth={strokeRenderWidth(stroke)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {doc.elements.map((el) => (
        <Path key={el.id} d={elementPath(el)} stroke={inkOverride ?? geometryColor} strokeWidth={2} strokeLinecap="round" fill="none" />
      ))}
    </Svg>
  );
}
