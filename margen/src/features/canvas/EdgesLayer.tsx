import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle as SvgCircle, Path as SvgPath } from 'react-native-svg';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { EDGE_TYPE_INFO } from '@/domain/graph';
import type { Theme } from '@/design/theme';
import type { NoteRenderLevel } from './composition';
import {
  arrowPathFromBase,
  edgeArrowD,
  edgeBounds,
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
  arrowX: number;
  arrowY: number;
  arrowUx: number;
  arrowUy: number;
}

function AnimatedEdge({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase,
  routeD, arrowX, arrowY, arrowUx, arrowUy,
}: AnimatedEdgeProps) {
  const pathProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId;
    const movingTarget = dragId.value === edge.targetId;
    const sw = strokeWidthBase / Math.max(0.15, camZ.value);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x += dragX.value; a.y += dragY.value; }
      if (movingTarget) { b.x += dragX.value; b.y += dragY.value; }
      return { d: edgePathD(a, b), strokeWidth: sw };
    }
    return { d: routeD, strokeWidth: sw };
  });
  const arrowProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId;
    const movingTarget = dragId.value === edge.targetId;
    const sw = strokeWidthBase / Math.max(0.15, camZ.value);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x += dragX.value; a.y += dragY.value; }
      if (movingTarget) { b.x += dragX.value; b.y += dragY.value; }
      return { d: edgeArrowD(a, b, camZ.value), strokeWidth: sw };
    }
    return { d: arrowPathFromBase(arrowX, arrowY, arrowUx, arrowUy, camZ.value), strokeWidth: sw };
  });
  return (
    <>
      <AnimatedPath animatedProps={pathProps} stroke={color} strokeWidth={strokeWidthBase} fill="none" strokeLinecap="round" />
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
  edges: Edge[];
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

interface EdgeGeometryItem {
  edge: Edge;
  route: RoutedConnector;
  sourceRect: Rect;
  targetRect: Rect;
}

/** Capa de conectores arquitectónicos, sugerencias discontinuas y etiqueta de relación enfocada. */
export function EdgesLayer({
  notes, edges, suggestion, origin, dragId, dragX, dragY, camZ, theme, level = 'detail', zoom = 1, highlightIds, focusedEdgeId, connectPreview,
}: EdgesLayerProps) {
  const c = theme.colors;
  const bounds = edgeBounds(notes, level);
  const z = Math.max(0.15, zoom);

  const computed = useMemo(() => {
    const rectMap = new Map<string, Rect>();
    for (const n of notes) {
      const r = rectForNote(n, level);
      rectMap.set(n.id, { x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h });
    }
    const items: EdgeGeometryItem[] = [];
    const obstaclesFor = (sourceId: string, targetId: string) => {
      const list: Rect[] = [];
      for (const [id, r] of rectMap) if (id !== sourceId && id !== targetId) list.push(r);
      return list;
    };
    for (const edge of edges) {
      const a = rectMap.get(edge.sourceId);
      const b = rectMap.get(edge.targetId);
      if (!a || !b) continue;
      const route = routeEdge(a, b, obstaclesFor(edge.sourceId, edge.targetId), { clearance: 10, cornerRadius: 10 });
      items.push({ edge, route, sourceRect: a, targetRect: b });
    }
    let suggestionItem: { route: RoutedConnector } | null = null;
    if (suggestion) {
      const a = rectMap.get(suggestion.sourceId);
      const b = rectMap.get(suggestion.targetId);
      if (a && b) {
        suggestionItem = { route: routeEdge(a, b, obstaclesFor(suggestion.sourceId, suggestion.targetId), { clearance: 10, cornerRadius: 10 }) };
      }
    }
    let preview: { d: string; x: number; y: number } | null = null;
    if (connectPreview) {
      const a = rectMap.get(connectPreview.sourceId);
      if (a) {
        const fx = connectPreview.x - origin.x;
        const fy = connectPreview.y - origin.y;
        preview = { d: edgePathD(a, { x: fx - 5, y: fy - 5, w: 10, h: 10 }), x: fx, y: fy };
      }
    }
    return { items, suggestionItem, preview };
  }, [notes, edges, suggestion, origin.x, origin.y, level, connectPreview]);

  if (!bounds) return null;

  const localLeft = bounds.x - origin.x;
  const localTop = bounds.y - origin.y;
  const focusedItem = focusedEdgeId ? computed.items.find((it) => it.edge.id === focusedEdgeId) ?? null : null;
  const focusedLabel = focusedItem ? EDGE_TYPE_INFO[focusedItem.edge.type]?.label ?? '' : '';

  return (
    <>
      <Svg
        pointerEvents="none"
        style={{ position: 'absolute', left: localLeft, top: localTop }}
        width={bounds.w}
        height={bounds.h}
        viewBox={`${localLeft} ${localTop} ${bounds.w} ${bounds.h}`}
      >
        {computed.items.map(({ edge, route, sourceRect, targetRect }) => {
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
              arrowX={route.arrowBase.x}
              arrowY={route.arrowBase.y}
              arrowUx={route.arrowBase.ux}
              arrowUy={route.arrowBase.uy}
            />
          );
        })}
        {computed.preview ? (
          <>
            <SvgPath
              d={computed.preview.d}
              stroke={c.accent}
              strokeWidth={1.5 / z}
              strokeDasharray={`${5 / z} ${5 / z}`}
              fill="none"
              strokeLinecap="round"
            />
            <SvgCircle cx={computed.preview.x} cy={computed.preview.y} r={4 / z} fill={c.accent} />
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
              left: computed.suggestionItem.route.labelPoint.x - 60 / z,
              top: computed.suggestionItem.route.labelPoint.y - 22 / z,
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
              left: focusedItem.route.labelPoint.x - 70 / z,
              top: focusedItem.route.labelPoint.y - 24 / z,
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
