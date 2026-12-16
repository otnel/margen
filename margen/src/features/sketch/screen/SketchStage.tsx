import React, { memo, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle as SvgCircle, G, Line, Path as SvgPath, Rect } from 'react-native-svg';
import { useTheme } from '@/design/theme';
import {
  compassHandles,
  DEG_TO_RAD,
  elementLabel,
  elementPath,
  type CompassGuide,
  type Point,
  type RulerGuide,
} from '@/domain/geometry';
import {
  buildStrokePath,
  displayInkColor,
  strokeRenderWidth,
} from '@/domain/sketch';
import type { GeometryElement, SketchDocument, Stroke } from '@/domain/types';
import { sketchElementName, type SketchViewState } from '../sketchPresentation';
import { gridLines, type Measurement } from '../sketchTools';
import type { LiveInkSnapshot, LiveInkStore } from './liveInk';
import type { ProtractorState, RulerPreview, SketchEditorTool } from './sketchScreenTypes';
import type { SketchGesturesApi } from './useSketchGestures';

/** Límite del caché de rutas por trazo; cubre el máximo de trazos de un documento. */
const STROKE_PATH_CACHE_LIMIT = 5000;

function strokePathSignature(stroke: Stroke, width: number): string {
  return `${stroke.id}|${stroke.points.length}|${width}|${stroke.color}`;
}

/** Capa de tinta viva: solo este componente se re-renderiza durante un trazo. */
function SketchLiveInkLayer({ store, color }: { store: LiveInkStore; color: string }) {
  const [snapshot, setSnapshot] = useState<LiveInkSnapshot>(() => store.getSnapshot());

  useEffect(() => {
    let raf: number | null = null;
    const unsubscribe = store.subscribe(() => {
      if (raf !== null) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        const next = store.getSnapshot();
        setSnapshot((prev) =>
          prev.active === next.active && prev.path === next.path && prev.width === next.width ? prev : next,
        );
      });
    });
    return () => {
      unsubscribe();
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [store]);

  if (!snapshot.active || !snapshot.path) return null;
  return (
    <SvgPath
      d={snapshot.path}
      stroke={color}
      strokeWidth={snapshot.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

interface SketchStageProps {
  canvasRef: RefObject<ComponentRef<typeof View> | null>;
  doc: SketchDocument;
  view: SketchViewState;
  canvasSize: { w: number; h: number };
  selectedElementId: string | null;
  tool: SketchEditorTool;
  gridEnabled: boolean;
  gridSize: number;
  rulerGuide: RulerGuide | null;
  rulerPreview: RulerPreview | null;
  compassGuide: CompassGuide | null;
  liveInkStore: LiveInkStore;
  measurement: Measurement | null;
  measurePreview: RulerPreview | null;
  protractor: ProtractorState;
  onLayout: (e: LayoutChangeEvent) => void;
  /** Quita la selección actual desde una acción accesible del lienzo. */
  onClearSelection?: () => void;
  respondents: Pick<
    SketchGesturesApi,
    'handleResponderGrant' | 'handleResponderStart' | 'handleResponderMove' | 'handleResponderRelease' | 'handleResponderTerminate'
  >;
}

export const SketchStage = memo(function SketchStage({
  canvasRef,
  doc,
  view,
  canvasSize,
  selectedElementId,
  tool,
  gridEnabled,
  gridSize,
  rulerGuide,
  rulerPreview,
  compassGuide,
  liveInkStore,
  measurement,
  measurePreview,
  protractor,
  onLayout,
  onClearSelection,
  respondents,
}: SketchStageProps) {
  const theme = useTheme();
  const c = theme.colors;
  const selectedIndex = selectedElementId
    ? doc.elements.findIndex((element) => element.id === selectedElementId)
    : -1;
  const selectedElement = selectedIndex >= 0 ? doc.elements[selectedIndex] : null;
  const strokesLabel = `${doc.strokes.length} ${doc.strokes.length === 1 ? 'trazo' : 'trazos'}`;
  const elementsLabel = `${doc.elements.length} ${doc.elements.length === 1 ? 'elemento' : 'elementos'}`;
  const canvasLabel = `Lienzo del boceto, ${strokesLabel}, ${elementsLabel}${
    selectedElement
      ? `. Seleccionado: ${sketchElementName(selectedElement, selectedIndex)}, ${elementLabel(selectedElement)}`
      : ''
  }`;
  const accessibilityActions = onClearSelection && selectedElement
    ? [{ name: 'clearSelection', label: 'Quitar selección' }]
    : undefined;

  const strokePathCacheRef = useRef<Map<string, string>>(new Map());
  const committedInk = useMemo(() => {
    const cache = strokePathCacheRef.current;
    return doc.strokes.map((stroke) => {
      const width = strokeRenderWidth(stroke);
      const key = strokePathSignature(stroke, width);
      let path = cache.get(key);
      if (path === undefined) {
        path = buildStrokePath(stroke.points);
        if (cache.size >= STROKE_PATH_CACHE_LIMIT) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) cache.delete(oldestKey);
        }
        cache.set(key, path);
      }
      return { id: stroke.id, path, color: stroke.color, width };
    });
  }, [doc.strokes]);
  const committedGeometry = useMemo(
    () => doc.elements.map((element) => ({ id: element.id, path: elementPath(element) })),
    [doc.elements],
  );
  const grid = useMemo(
    () => (gridEnabled
      ? gridLines({ minX: 0, minY: 0, maxX: doc.width, maxY: doc.height }, gridSize)
      : { vertical: [], horizontal: [] }),
    [doc.width, doc.height, gridEnabled, gridSize],
  );

  const guideColor = c.accent;
  // Los manejadores visuales son más pequeños que el radio táctil de 26/28 dp.
  const handleRadius = 6 / view.scale;
  const handleStroke = 1.5 / view.scale;
  const guideStroke = 1.2 / view.scale;
  const guideDash = `${4 / view.scale} ${4 / view.scale}`;

  const rulerVisible = (tool === 'ruler' || rulerPreview !== null) && rulerGuide !== null;
  const compassVisible = tool === 'compass' && compassGuide !== null;
  const measureLine = tool === 'measure' ? measurePreview ?? (measurement ? { start: measurement.start, end: measurement.end } : null) : null;

  const renderCompassGuide = (guide: CompassGuide) => {
    const parts: React.ReactNode[] = [];
    const guideEl: GeometryElement = guide.arc
      ? {
        id: 'guide',
        type: 'arc',
        cx: guide.cx,
        cy: guide.cy,
        r: guide.r,
        startRad: guide.startDeg * DEG_TO_RAD,
        sweepRad: guide.sweepDeg * DEG_TO_RAD,
      }
      : { id: 'guide', type: 'circle', cx: guide.cx, cy: guide.cy, r: guide.r };
    if (!guide.arc || Math.abs(guide.sweepDeg) <= 360) {
      try {
        parts.push(
          <SvgPath
            key="compass-guide"
            d={elementPath(guideEl)}
            stroke={guideColor}
            strokeWidth={guideStroke}
            strokeDasharray={guideDash}
            fill="none"
          />,
        );
      } catch {
        // Guía inválida temporalmente mientras se edita.
      }
    }
    const h = compassHandles(guide);
    const handles: Point[] = [h.center, h.radius];
    if (guide.arc) handles.push(h.start, h.end);
    handles.forEach((pt, index) => {
      parts.push(
        <SvgCircle
          key={`compass-h-${index}`}
          cx={pt.x}
          cy={pt.y}
          r={handleRadius}
          fill={c.canvas}
          stroke={guideColor}
          strokeWidth={handleStroke}
        />,
      );
    });
    return parts;
  };

  const renderProtractor = () => {
    const parts: React.ReactNode[] = [];
    const { points } = protractor;
    if (points.length >= 2) {
      parts.push(
        <Line
          key="protractor-ray-a"
          x1={points[0].x}
          y1={points[0].y}
          x2={points[1].x}
          y2={points[1].y}
          stroke={guideColor}
          strokeWidth={1.6 / view.scale}
          strokeLinecap="round"
        />,
      );
    }
    if (points.length >= 3) {
      parts.push(
        <Line
          key="protractor-ray-b"
          x1={points[0].x}
          y1={points[0].y}
          x2={points[2].x}
          y2={points[2].y}
          stroke={guideColor}
          strokeWidth={1.6 / view.scale}
          strokeLinecap="round"
        />,
      );
    }
    points.forEach((pt, index) => {
      parts.push(
        <SvgCircle
          key={`protractor-p-${index}`}
          cx={pt.x}
          cy={pt.y}
          r={handleRadius}
          fill={index === 0 ? guideColor : c.canvas}
          stroke={guideColor}
          strokeWidth={handleStroke}
        />,
      );
    });
    return parts;
  };

  return (
    <View
      ref={canvasRef}
      accessible
      accessibilityRole="image"
      accessibilityLabel={canvasLabel}
      accessibilityHint="Toca o arrastra para dibujar. En la herramienta Seleccionar, elige objetos en la lista Elementos."
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'clearSelection') onClearSelection?.();
      }}
      style={[styles.canvasArea, { backgroundColor: c.canvas }]}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={respondents.handleResponderGrant}
      onResponderStart={respondents.handleResponderStart}
      onResponderMove={respondents.handleResponderMove}
      onResponderRelease={respondents.handleResponderRelease}
      onResponderTerminate={respondents.handleResponderTerminate}
    >
      {canvasSize.w > 0 && canvasSize.h > 0 ? (
        <Svg width={canvasSize.w} height={canvasSize.h} pointerEvents="none">
          <G transform={`translate(${view.tx}, ${view.ty}) scale(${view.scale})`}>
            <Rect
              x={0}
              y={0}
              width={doc.width}
              height={doc.height}
              fill={c.canvas}
              stroke={c.divider}
              strokeWidth={1 / view.scale}
            />
            {gridEnabled ? (
              <G>
                {grid.vertical.map((x) => (
                  <Line key={`gv-${x}`} x1={x} y1={0} x2={x} y2={doc.height} stroke={c.divider} strokeWidth={0.6 / view.scale} />
                ))}
                {grid.horizontal.map((y) => (
                  <Line key={`gh-${y}`} x1={0} y1={y} x2={doc.width} y2={y} stroke={c.divider} strokeWidth={0.6 / view.scale} />
                ))}
              </G>
            ) : null}
            {committedInk.map((stroke) => (
              <SvgPath
                key={stroke.id}
                d={stroke.path}
                stroke={displayInkColor(stroke.color, c.text)}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            <SketchLiveInkLayer store={liveInkStore} color={c.text} />
            {committedGeometry.map((el) => {
              const isSelected = selectedElementId === el.id;
              return (
                <SvgPath
                  key={el.id}
                  d={el.path}
                  stroke={isSelected ? c.accent : c.text}
                  strokeWidth={isSelected ? 3 : 2}
                  strokeLinecap="round"
                  fill="none"
                />
              );
            })}
            {rulerPreview ? (
              <Line
                x1={rulerPreview.start.x}
                y1={rulerPreview.start.y}
                x2={rulerPreview.end.x}
                y2={rulerPreview.end.y}
                stroke={c.text}
                strokeWidth={2}
                strokeLinecap="round"
              />
            ) : null}
            {measureLine ? (
              <G>
                <Line
                  x1={measureLine.start.x}
                  y1={measureLine.start.y}
                  x2={measureLine.end.x}
                  y2={measureLine.end.y}
                  stroke={guideColor}
                  strokeWidth={1.6 / view.scale}
                  strokeLinecap="round"
                />
                <SvgCircle cx={measureLine.start.x} cy={measureLine.start.y} r={handleRadius} fill={c.canvas} stroke={guideColor} strokeWidth={handleStroke} />
                <SvgCircle cx={measureLine.end.x} cy={measureLine.end.y} r={handleRadius} fill={guideColor} stroke={guideColor} strokeWidth={handleStroke} />
              </G>
            ) : null}
            {rulerVisible && rulerGuide ? (
              <G>
                <Line
                  x1={rulerGuide.p1.x}
                  y1={rulerGuide.p1.y}
                  x2={rulerGuide.p2.x}
                  y2={rulerGuide.p2.y}
                  stroke={guideColor}
                  strokeWidth={guideStroke}
                  strokeDasharray={guideDash}
                />
                <SvgCircle cx={rulerGuide.p1.x} cy={rulerGuide.p1.y} r={handleRadius} fill={c.canvas} stroke={guideColor} strokeWidth={handleStroke} />
                <SvgCircle cx={rulerGuide.p2.x} cy={rulerGuide.p2.y} r={handleRadius} fill={c.canvas} stroke={guideColor} strokeWidth={handleStroke} />
                <SvgCircle
                  cx={(rulerGuide.p1.x + rulerGuide.p2.x) / 2}
                  cy={(rulerGuide.p1.y + rulerGuide.p2.y) / 2}
                  r={handleRadius}
                  fill={guideColor}
                  stroke={c.canvas}
                  strokeWidth={handleStroke}
                />
              </G>
            ) : null}
            {compassVisible && compassGuide ? renderCompassGuide(compassGuide) : null}
            {tool === 'protractor' ? renderProtractor() : null}
          </G>
        </Svg>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  canvasArea: { flex: 1, overflow: 'hidden' },
});
