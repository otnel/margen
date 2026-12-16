import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle as SvgCircle, Path as SvgPath } from 'react-native-svg';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { EDGE_TYPE_INFO } from '@/domain/graph';
import type { Theme } from '@/design/theme';
import type { CanvasRoute } from './spatial';
import type { NoteRenderLevel } from './composition';
import {
  arrowPathFromBase,
  edgeArrowD,
  edgeLabelPoint,
  edgePathD,
  rectForNote,
  routeEdge,
  type Rect,
  type RoutedConnector,
} from './layout';

const AnimatedPath = Animated.createAnimatedComponent(SvgPath);

interface AnimatedEdgeProps {
  edge: Edge;
  sourceRect: Rect;
  targetRect: Rect;
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  camZ: SharedValue<number>;
  color: string;
  strokeWidthBase: number;
  routeD: string;
  markerX: number;
  markerY: number;
  markerUx: number;
  markerUy: number;
  arrowX: number;
  arrowY: number;
  arrowUx: number;
  arrowUy: number;
}

function AnimatedEdge({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase,
  routeD, markerX, markerY, markerUx, markerUy, arrowX, arrowY, arrowUx, arrowUy,
}: AnimatedEdgeProps) {
  const pathProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId && (dragX.value !== sourceRect.x || dragY.value !== sourceRect.y);
    const movingTarget = dragId.value === edge.targetId && (dragX.value !== targetRect.x || dragY.value !== targetRect.y);
    const sw = strokeWidthBase / Math.max(0.15, camZ.value);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x = dragX.value; a.y = dragY.value; }
      if (movingTarget) { b.x = dragX.value; b.y = dragY.value; }
      return { d: edgePathD(a, b), strokeWidth: sw };
    }
    return { d: routeD, strokeWidth: sw };
  });
  const arrowProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId && (dragX.value !== sourceRect.x || dragY.value !== sourceRect.y);
    const movingTarget = dragId.value === edge.targetId && (dragX.value !== targetRect.x || dragY.value !== targetRect.y);
    const sw = strokeWidthBase / Math.max(0.15, camZ.value);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x = dragX.value; a.y = dragY.value; }
      if (movingTarget) { b.x = dragX.value; b.y = dragY.value; }
      return { d: edgeArrowD(a, b, camZ.value), strokeWidth: sw };
    }
    return { d: arrowPathFromBase(arrowX, arrowY, arrowUx, arrowUy, camZ.value), strokeWidth: sw };
  });
  const contradictionProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId && (dragX.value !== sourceRect.x || dragY.value !== sourceRect.y);
    const movingTarget = dragId.value === edge.targetId && (dragX.value !== targetRect.x || dragY.value !== targetRect.y);
    const scale = Math.max(0.15, camZ.value);
    let x = markerX, y = markerY;
    let ux = markerUx, uy = markerUy;
    if (movingSource || movingTarget) {
      const a = { ...sourceRect }, b = { ...targetRect };
      if (movingSource) { a.x = dragX.value; a.y = dragY.value; }
      if (movingTarget) { b.x = dragX.value; b.y = dragY.value; }
      const point = edgeLabelPoint(a, b);
      x = point.x; y = point.y;
      const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
      const bx = b.x + b.w / 2, by = b.y + b.h / 2;
      const length = Math.hypot(bx - ax, by - ay) || 1;
      ux = (bx - ax) / length; uy = (by - ay) / length;
    }
    const half = 5 / scale;
    // A contradiction is a crossbar perpendicular to the relationship, not a fixed diagonal.
    return { d: `M${x + uy * half} ${y - ux * half}L${x - uy * half} ${y + ux * half}`, strokeWidth: strokeWidthBase / scale };
  });
  return (
    <>
      <AnimatedPath animatedProps={pathProps} stroke={color} strokeWidth={strokeWidthBase} fill="none" strokeLinecap="round" />
      {edge.type === 'contradiccion' ? (
        <AnimatedPath
          animatedProps={contradictionProps}
          stroke={color}
          strokeWidth={strokeWidthBase}
          strokeLinecap="round"
          fill="none"
        />
      ) : null}
      {edge.directed ? (
        <AnimatedPath
          animatedProps={arrowProps}
          stroke={color}
          strokeWidth={strokeWidthBase}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </>
  );
}

interface EdgesLayerProps {
  notes: NoteWithPlacement[];
  clipBounds: Rect;
  routes: CanvasRoute[];
  suggestion: { sourceId: string; targetId: string } | null;
  /** Origen local del contenedor de mundo (coordenadas locales = mundo - origen). */
  origin: { x: number; y: number };
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  camZ: SharedValue<number>;
  theme: Theme;
  level?: NoteRenderLevel;
  /** Zoom actual de render (para etiquetas de tamaño constante en pantalla). */
  zoom?: number;
  /** Notas seleccionadas: sus conexiones se resaltan durante la interacción. */
  highlightIds?: ReadonlySet<string>;
  /** Conexión enfocada: se resalta y muestra su tipo junto a la línea. */
  focusedEdgeId?: string | null;
  /** Arrastre en curso desde el punto de conexión de una nota (coordenadas de mundo). */
  connectPreview?: { sourceId: string; x: number; y: number } | null;
}

/** Capa de conectores arquitectónicos, sugerencias discontinuas y etiqueta de relación enfocada. */
export function EdgesLayer({
  notes, clipBounds, routes, suggestion, origin, dragId, dragX, dragY, camZ, theme, level = 'detail', zoom = 1, highlightIds, focusedEdgeId, connectPreview,
}: EdgesLayerProps) {
  const c = theme.colors;
  // Clip to a viewport-sized SVG; never allocate a surface spanning distant endpoints.
  const bounds = clipBounds;
  const z = Math.max(0.15, zoom);

  const computed = useMemo(() => {
    const rectMap = new Map<string, Rect>();
    for (const n of notes) {
      const r = rectForNote(n, level);
      rectMap.set(n.id, r);
    }
    const obstaclesFor = (sourceId: string, targetId: string) =>
      [...rectMap].filter(([id]) => id !== sourceId && id !== targetId).map(([, rect]) => rect);
    let suggestionItem: { route: RoutedConnector } | null = null;
    if (suggestion) {
      const a = rectMap.get(suggestion.sourceId);
      const b = rectMap.get(suggestion.targetId);
      if (a && b) {
        suggestionItem = { route: routeEdge(a, b, obstaclesFor(suggestion.sourceId, suggestion.targetId), { clearance: 10, cornerRadius: 10 }) };
      }
    }
    return { suggestionItem, rectMap };
  }, [notes, suggestion, level]);
  const preview = useMemo(() => {
    if (!connectPreview) return null;
    const a = computed.rectMap.get(connectPreview.sourceId);
    if (!a) return null;
    const { x, y } = connectPreview;
    return { d: edgePathD(a, { x: x - 5, y: y - 5, w: 10, h: 10 }), x, y };
  }, [computed.rectMap, connectPreview]);

  if (bounds.w <= 0 || bounds.h <= 0) return null;

  const localLeft = bounds.x - origin.x;
  const localTop = bounds.y - origin.y;
  const focusedItem = focusedEdgeId ? routes.find((it) => it.edge.id === focusedEdgeId) ?? null : null;
  const focusedLabel = focusedItem ? EDGE_TYPE_INFO[focusedItem.edge.type]?.label ?? '' : '';

  return (
    <>
      <Svg
        pointerEvents="none"
        style={{ position: 'absolute', left: localLeft, top: localTop }}
        width={bounds.w}
        height={bounds.h}
        viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
      >
        {routes.map(({ edge, route, sourceRect, targetRect }) => {
          const highlighted = edge.id === focusedEdgeId || !!highlightIds?.has(edge.sourceId) || !!highlightIds?.has(edge.targetId);
          const color = highlighted ? c.accent : c.connector;
          const width = highlighted ? 1.7 : 1.15;
          return (
            <AnimatedEdge
              key={edge.id}
              edge={edge}
              sourceRect={sourceRect}
              targetRect={targetRect}
              dragId={dragId}
              dragX={dragX}
              dragY={dragY}
              camZ={camZ}
              color={color}
              strokeWidthBase={width}
              routeD={route.d}
              markerX={route.labelPoint.x}
              markerY={route.labelPoint.y}
              markerUx={route.arrowBase.ux}
              markerUy={route.arrowBase.uy}
              arrowX={route.arrowBase.x}
              arrowY={route.arrowBase.y}
              arrowUx={route.arrowBase.ux}
              arrowUy={route.arrowBase.uy}
            />
          );
        })}
        {preview ? (
          <>
            <SvgPath
              d={preview.d}
              stroke={c.accent}
              strokeWidth={1.5 / z}
              strokeDasharray={`${5 / z} ${5 / z}`}
              fill="none"
              strokeLinecap="round"
            />
            <SvgCircle cx={preview.x} cy={preview.y} r={4 / z} fill={c.accent} />
          </>
        ) : null}
        {computed.suggestionItem ? (
          <SvgPath
            d={computed.suggestionItem.route.d}
            stroke={c.accent}
            strokeWidth={1.4 / z}
            strokeDasharray={`${5 / z} ${6 / z}`}
            fill="none"
            strokeLinecap="round"
          />
        ) : null}
      </Svg>
      {computed.suggestionItem ? (
        <View
          pointerEvents="none"
          style={[
            styles.overlayLabel,
            {
              left: computed.suggestionItem.route.labelPoint.x - origin.x - 60 / z,
              top: computed.suggestionItem.route.labelPoint.y - origin.y - 22 / z,
              width: 120 / z,
              paddingVertical: 2 / z,
              borderRadius: 4 / z,
              backgroundColor: c.canvas,
            },
          ]}
        >
          <Text style={{ color: c.accent, fontWeight: '600', fontSize: 12 / z, lineHeight: 16 / z }}>Sugerencia de IA</Text>
        </View>
      ) : null}
      {focusedItem && focusedLabel ? (
        <View
          pointerEvents="none"
          style={[
            styles.overlayLabel,
            {
              left: focusedItem.route.labelPoint.x - origin.x - 70 / z,
              top: focusedItem.route.labelPoint.y - origin.y - 24 / z,
              width: 140 / z,
              paddingVertical: 2 / z,
              borderRadius: 4 / z,
              backgroundColor: c.canvas,
            },
          ]}
        >
          <Text
            style={{
              color: c.accent,
              fontWeight: '700',
              fontSize: 10.5 / z,
              lineHeight: 14 / z,
              letterSpacing: 0.7 / z,
              textTransform: 'uppercase',
            }}
            numberOfLines={1}
          >
            {focusedLabel}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlayLabel: { position: 'absolute', alignItems: 'center' },
});
