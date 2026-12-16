import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';
import Svg, { Circle as SvgCircle, G, Path as SvgPath } from 'react-native-svg';
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { CameraState, Edge, NoteWithPlacement } from '@/domain/types';
import { EDGE_TYPE_INFO } from '@/domain/graph';
import type { Theme } from '@/design/theme';
import type { CanvasRoute } from './spatial';
import type { NoteRenderLevel } from './composition';
import { useCameraMatrix } from './cameraMatrix';
import {
  arrowPathFromBase,
  contradictionPath,
  edgeArrowD,
  edgeLabelPoint,
  edgePathD,
  rectForNote,
  routeEdge,
  sourceArrowBase,
  type ArrowBase,
  type Rect,
  type RoutedConnector,
} from './layout';

const AnimatedPath = Animated.createAnimatedComponent(SvgPath);
const AnimatedG = Animated.createAnimatedComponent(G);
type AnimatedGProps = React.ComponentProps<typeof AnimatedG>;

interface EdgeDragProps {
  edge: Edge;
  sourceRect: Rect;
  targetRect: Rect;
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
}

interface AnimatedEdgeProps extends EdgeDragProps {
  reverseArrow?: ArrowBase;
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

function AnimatedArrow({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase,
  arrowX, arrowY, arrowUx, arrowUy, reverseArrow,
}: EdgeDragProps & {
  reverseArrow?: ArrowBase;
  camZ: SharedValue<number>;
  color: string;
  strokeWidthBase: number;
  arrowX: number;
  arrowY: number;
  arrowUx: number;
  arrowUy: number;
}) {
  const arrowProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId && (dragX.value !== sourceRect.x || dragY.value !== sourceRect.y);
    const movingTarget = dragId.value === edge.targetId && (dragX.value !== targetRect.x || dragY.value !== targetRect.y);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x = dragX.value; a.y = dragY.value; }
      if (movingTarget) { b.x = dragX.value; b.y = dragY.value; }
      const forward = edgeArrowD(a, b, camZ.value);
      return { d: reverseArrow ? forward + ' ' + edgeArrowD(b, a, camZ.value) : forward };
    }
    const forward = arrowPathFromBase(arrowX, arrowY, arrowUx, arrowUy, camZ.value);
    if (!reverseArrow) return { d: forward };
    const { x, y, ux, uy } = reverseArrow;
    return { d: forward + ' ' + arrowPathFromBase(x, y, ux, uy, camZ.value) };
  });
  return (
    <AnimatedPath
      animatedProps={arrowProps}
      stroke={color}
      strokeWidth={strokeWidthBase}
      vectorEffect="non-scaling-stroke"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function AnimatedContradiction({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase,
  markerX, markerY, markerUx, markerUy,
}: EdgeDragProps & {
  camZ: SharedValue<number>;
  color: string;
  strokeWidthBase: number;
  markerX: number;
  markerY: number;
  markerUx: number;
  markerUy: number;
}) {
  const contradictionProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId && (dragX.value !== sourceRect.x || dragY.value !== sourceRect.y);
    const movingTarget = dragId.value === edge.targetId && (dragX.value !== targetRect.x || dragY.value !== targetRect.y);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x = dragX.value; a.y = dragY.value; }
      if (movingTarget) { b.x = dragX.value; b.y = dragY.value; }
      const point = edgeLabelPoint(a, b);
      const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
      const bx = b.x + b.w / 2, by = b.y + b.h / 2;
      const length = Math.hypot(bx - ax, by - ay) || 1;
      return { d: contradictionPath(point.x, point.y, (bx - ax) / length, (by - ay) / length, camZ.value) };
    }
    return { d: contradictionPath(markerX, markerY, markerUx, markerUy, camZ.value) };
  });
  return (
    <AnimatedPath
      animatedProps={contradictionProps}
      stroke={color}
      strokeWidth={strokeWidthBase}
      vectorEffect="non-scaling-stroke"
      strokeLinecap="round"
      fill="none"
    />
  );
}

/** Solo las conexiones de la nota arrastrada mantienen worklets de movimiento. */
const AnimatedEdge = memo(function AnimatedEdge({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase,
  routeD, markerX, markerY, markerUx, markerUy, arrowX, arrowY, arrowUx, arrowUy, reverseArrow,
}: AnimatedEdgeProps) {
  const pathProps = useAnimatedProps(() => {
    'worklet';
    const movingSource = dragId.value === edge.sourceId && (dragX.value !== sourceRect.x || dragY.value !== sourceRect.y);
    const movingTarget = dragId.value === edge.targetId && (dragX.value !== targetRect.x || dragY.value !== targetRect.y);
    if (movingSource || movingTarget) {
      const a = { ...sourceRect };
      const b = { ...targetRect };
      if (movingSource) { a.x = dragX.value; a.y = dragY.value; }
      if (movingTarget) { b.x = dragX.value; b.y = dragY.value; }
      return { d: edgePathD(a, b) };
    }
    return { d: routeD };
  });
  const dragProps: EdgeDragProps = { edge, sourceRect, targetRect, dragId, dragX, dragY };
  return (
    <>
      <AnimatedPath
        animatedProps={pathProps}
        stroke={color}
        strokeWidth={strokeWidthBase}
        vectorEffect="non-scaling-stroke"
        fill="none"
        strokeLinecap="round"
      />
      {edge.type === 'contradiccion' ? (
        <AnimatedContradiction
          {...dragProps}
          camZ={camZ}
          color={color}
          strokeWidthBase={strokeWidthBase}
          markerX={markerX}
          markerY={markerY}
          markerUx={markerUx}
          markerUy={markerUy}
        />
      ) : null}
      {edge.directed ? (
        <AnimatedArrow
          {...dragProps}
          camZ={camZ}
          color={color}
          strokeWidthBase={strokeWidthBase}
          arrowX={arrowX}
          arrowY={arrowY}
          arrowUx={arrowUx}
          arrowUy={arrowUy}
          reverseArrow={reverseArrow}
        />
      ) : null}
    </>
  );
});

interface EdgeLabelProps {
  x: number;
  y: number;
  width: number;
  lift: number;
  camera: CameraState;
  camX: SharedValue<number>;
  camY: SharedValue<number>;
  camZ: SharedValue<number>;
  textStyle: TextStyle;
  backgroundColor: string;
  label: string;
}

/** Etiqueta en espacio de pantalla que sigue a un punto de mundo con la cámara animada. */
function EdgeLabel({ x, y, width, lift, camera, camX, camY, camZ, textStyle, backgroundColor, label }: EdgeLabelProps) {
  const z0 = Math.max(0.15, camera.z);
  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    const z = Math.max(0.15, camZ.value);
    return {
      left: x * z + camX.value - width / 2,
      top: y * z + camY.value - lift,
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.overlayLabel,
        {
          width,
          left: x * z0 + camera.x - width / 2,
          top: y * z0 + camera.y - lift,
          paddingVertical: 2,
          borderRadius: 4,
          backgroundColor,
        },
        animatedStyle,
      ]}
    >
      <Text style={textStyle} numberOfLines={1}>
        {label}
      </Text>
    </Animated.View>
  );
}

interface EdgesLayerProps {
  notes: NoteWithPlacement[];
  routes: CanvasRoute[];
  suggestion: { sourceId: string; targetId: string } | null;
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  camX: SharedValue<number>;
  camY: SharedValue<number>;
  camZ: SharedValue<number>;
  camera: CameraState;
  viewport: { width: number; height: number };
  theme: Theme;
  level?: NoteRenderLevel;
  /** Nota que se está arrastrando en este momento (solo sus conexiones se animan). */
  draggingId?: string | null;
  /** Notas seleccionadas: sus conexiones se resaltan durante la interacción. */
  highlightIds?: ReadonlySet<string>;
  /** Conexión enfocada: se resalta y muestra su tipo junto a la línea. */
  focusedEdgeId?: string | null;
  /** Arrastre en curso desde el punto de conexión de una nota (coordenadas de mundo). */
  connectPreview?: { sourceId: string; x: number; y: number } | null;
}

/**
 * Capa de conectores dibujada en un SVG del tamaño del viewport (espacio de pantalla).
 * El mundo se proyecta con una matriz sobre el grupo SVG: nunca se asigna un bitmap
 * proporcional al tamaño del mundo/zoom, por lo que el uso de memoria es constante.
 *
 * Las conexiones estáticas se agrupan en unos pocos Path (una por color/grosor) sin
 * worklets; solo las conexiones de la nota arrastrada usan AnimatedPath.
 */
export function EdgesLayer({
  notes, routes, suggestion, dragId, dragX, dragY, camX, camY, camZ, camera, viewport, theme,
  level = 'detail', draggingId = null, highlightIds, focusedEdgeId, connectPreview,
}: EdgesLayerProps) {
  const c = theme.colors;
  const z = Math.max(0.15, camera.z);
  const groupProps = useCameraMatrix(camX, camY, camZ);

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

  if (viewport.width <= 0 || viewport.height <= 0) return null;

  const focusedItem = focusedEdgeId ? routes.find((it) => it.edge.id === focusedEdgeId) ?? null : null;
  const focusedLabel = focusedItem ? EDGE_TYPE_INFO[focusedItem.edge.type]?.label ?? '' : '';

  const isAnimated = (edge: Edge) => draggingId != null && (edge.sourceId === draggingId || edge.targetId === draggingId);
  const isHighlighted = (edge: Edge) =>
    edge.id === focusedEdgeId || !!highlightIds?.has(edge.sourceId) || !!highlightIds?.has(edge.targetId);
  const edgeColor = (edge: Edge) => (isHighlighted(edge) ? c.accent : c.connector);
  const edgeWidth = (edge: Edge) => (isHighlighted(edge) ? 1.7 : 1.15);

  // Agrupa líneas, flechas y barras estáticas en un Path por estilo para reducir nodos nativos.
  const batches = new Map<string, { color: string; width: number; parts: string[] }>();
  for (const { edge, route } of routes) {
    if (isAnimated(edge)) continue;
    const color = edgeColor(edge);
    const width = edgeWidth(edge);
    const key = color + '|' + width;
    let batch = batches.get(key);
    if (!batch) {
      batch = { color, width, parts: [] };
      batches.set(key, batch);
    }
    batch.parts.push(route.d);
    if (edge.type === 'contradiccion') {
      batch.parts.push(contradictionPath(route.labelPoint.x, route.labelPoint.y, route.arrowBase.ux, route.arrowBase.uy, z));
    }
    if (edge.directed) {
      batch.parts.push(arrowPathFromBase(route.arrowBase.x, route.arrowBase.y, route.arrowBase.ux, route.arrowBase.uy, z));
      if (edge.reference === 'mutual') {
        const { x, y, ux, uy } = sourceArrowBase(route);
        batch.parts.push(arrowPathFromBase(x, y, ux, uy, z));
      }
    }
  }
  const drawnBatches = [...batches.values()];

  return (
    <>
      <Svg pointerEvents="none" style={styles.svg} width={viewport.width} height={viewport.height}>
        <AnimatedG animatedProps={groupProps as unknown as AnimatedGProps['animatedProps']}>
          {drawnBatches.map((batch) => (
            <SvgPath
              key={batch.color + '|' + batch.width}
              d={batch.parts.join(' ')}
              stroke={batch.color}
              strokeWidth={batch.width}
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {routes.map(({ edge, route, sourceRect, targetRect }) => {
            if (!isAnimated(edge)) return null;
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
                color={edgeColor(edge)}
                strokeWidthBase={edgeWidth(edge)}
                routeD={route.d}
                markerX={route.labelPoint.x}
                markerY={route.labelPoint.y}
                markerUx={route.arrowBase.ux}
                markerUy={route.arrowBase.uy}
                arrowX={route.arrowBase.x}
                arrowY={route.arrowBase.y}
                arrowUx={route.arrowBase.ux}
                arrowUy={route.arrowBase.uy}
                reverseArrow={edge.reference === 'mutual' ? sourceArrowBase(route) : undefined}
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
        </AnimatedG>
      </Svg>
      {computed.suggestionItem ? (
        <EdgeLabel
          x={computed.suggestionItem.route.labelPoint.x}
          y={computed.suggestionItem.route.labelPoint.y}
          width={120}
          lift={22}
          camera={camera}
          camX={camX}
          camY={camY}
          camZ={camZ}
          textStyle={{ color: c.accent, fontWeight: '600', fontSize: 12, lineHeight: 16 }}
          backgroundColor={c.canvas}
          label="Sugerencia de IA"
        />
      ) : null}
      {focusedItem && focusedLabel ? (
        <EdgeLabel
          x={focusedItem.route.labelPoint.x}
          y={focusedItem.route.labelPoint.y}
          width={140}
          lift={24}
          camera={camera}
          camX={camX}
          camY={camY}
          camZ={camZ}
          textStyle={{
            color: c.accent,
            fontWeight: '700',
            fontSize: 10.5,
            lineHeight: 14,
            letterSpacing: 0.7,
            textTransform: 'uppercase',
          }}
          backgroundColor={c.canvas}
          label={focusedLabel}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  svg: { position: 'absolute', left: 0, top: 0 },
  overlayLabel: { position: 'absolute', alignItems: 'center' },
});
