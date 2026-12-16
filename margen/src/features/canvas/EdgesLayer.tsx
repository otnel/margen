import React, { memo, useMemo, useRef } from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';
import Svg, { Circle as SvgCircle, G, Path as SvgPath } from 'react-native-svg';
import Animated, {
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import type { CameraState, Edge, NoteWithPlacement } from '@/domain/types';
import { EDGE_TYPE_INFO } from '@/domain/graph';
import type { Theme } from '@/design/theme';
import type { CanvasRoute } from './spatial';
import type { NoteRenderLevel } from './composition';
import { useCameraMatrix } from './cameraMatrix';
import {
  arrowPathFromBase,
  CONNECTOR_STROKE_WIDTH,
  connectorDotEndpoints,
  connectorMarkerStrokeWidth,
  connectorVisual,
  contradictionPath,
  DEFAULT_ROUTE_CLEARANCE,
  DEFAULT_ROUTE_CORNER_RADIUS,
  DENSE_CONNECTOR_VISUAL_THRESHOLD,
  dotPathD,
  edgeArrowD,
  edgeLabelPoint,
  edgePathD,
  rectForNote,
  routeEdge,
  sourceArrowBase,
  type ArrowBase,
  type Rect,
} from './layout';

const AnimatedPath = Animated.createAnimatedComponent(SvgPath);
const AnimatedCircle = Animated.createAnimatedComponent(SvgCircle);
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
  opacity: number;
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
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase, opacity,
  arrowX, arrowY, arrowUx, arrowUy, reverseArrow,
}: EdgeDragProps & {
  reverseArrow?: ArrowBase;
  camZ: SharedValue<number>;
  color: string;
  strokeWidthBase: number;
  opacity: number;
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
      strokeOpacity={opacity}
      strokeWidth={connectorMarkerStrokeWidth(strokeWidthBase)}
      vectorEffect="non-scaling-stroke"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function AnimatedContradiction({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase, opacity,
  markerX, markerY, markerUx, markerUy,
}: EdgeDragProps & {
  camZ: SharedValue<number>;
  color: string;
  strokeWidthBase: number;
  opacity: number;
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
      strokeOpacity={opacity}
      strokeWidth={strokeWidthBase}
      vectorEffect="non-scaling-stroke"
      strokeLinecap="round"
      fill="none"
    />
  );
}

/** Solo las conexiones de la nota arrastrada mantienen worklets de movimiento. */
const AnimatedEdge = memo(function AnimatedEdge({
  edge, sourceRect, targetRect, dragId, dragX, dragY, camZ, color, strokeWidthBase, opacity,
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
        strokeOpacity={opacity}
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
          opacity={opacity}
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
          opacity={opacity}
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

/** Vista previa de conexión animada en el hilo de UI (sin re-render JS por frame). */
function AnimatedConnectPreview({
  sourceRect, previewX, previewY, camZ, color,
}: {
  sourceRect: Rect;
  previewX: SharedValue<number>;
  previewY: SharedValue<number>;
  camZ: SharedValue<number>;
  color: string;
}) {
  const pathProps = useAnimatedProps(() => {
    'worklet';
    const x = previewX.value;
    const y = previewY.value;
    const z = Math.max(0.15, camZ.value);
    return {
      d: edgePathD(sourceRect, { x: x - 5, y: y - 5, w: 10, h: 10 }),
      strokeWidth: 1.5 / z,
      strokeDasharray: `${5 / z} ${5 / z}`,
    };
  });
  const dotProps = useAnimatedProps(() => {
    'worklet';
    const z = Math.max(0.15, camZ.value);
    return { cx: previewX.value, cy: previewY.value, r: 4 / z };
  });
  return (
    <>
      <AnimatedPath animatedProps={pathProps} stroke={color} fill="none" strokeLinecap="round" />
      <AnimatedCircle animatedProps={dotProps} fill={color} />
    </>
  );
}

interface MarkerBase {
  kind: 'arrow' | 'contradiction';
  x: number;
  y: number;
  ux: number;
  uy: number;
}

interface MarkerBatch {
  key: string;
  color: string;
  width: number;
  opacity: number;
  markers: MarkerBase[];
}

interface LineBatch {
  key: string;
  color: string;
  width: number;
  opacity: number;
  d: string;
}

interface DotBatch {
  key: string;
  color: string;
  opacity: number;
  d: string;
}

type StyledRoute = {
  item: CanvasRoute;
  animated: boolean;
  color: string;
  width: number;
  opacity: number;
};

interface StaticBatches {
  lineBatches: LineBatch[];
  markerBatches: MarkerBatch[];
  dotBatches: DotBatch[];
  animatedRoutes: StyledRoute[];
}

/** Zoom quantization for static arrowheads: ~2.5% steps keep them screen-constant without per-frame work. */
const MARKER_ZOOM_STEPS = 40;
/** Énfasis de la lente activa: enlace resaltado 1.5 px azul; resto atenuado a 0.18. */
const LENS_HIGHLIGHT_STROKE_WIDTH = 1.5;
const LENS_MUTED_OPACITY = 0.18;

/**
 * Puntas y barras estáticas en el hilo de UI: los segmentos base se calculan una
 * vez en JS y el tamaño dependiente del zoom se recalcula en un worklet cuando
 * cambia el bucket de zoom, sin re-renderizar la capa en cada frame.
 */
const AnimatedMarkerBatch = memo(function AnimatedMarkerBatch({
  markers, zoom, color, strokeWidthBase, opacity,
}: {
  markers: MarkerBase[];
  zoom: SharedValue<number>;
  color: string;
  strokeWidthBase: number;
  opacity: number;
}) {
  const markerProps = useAnimatedProps(() => {
    'worklet';
    const z = Math.max(0.15, zoom.value);
    let d = '';
    for (let i = 0; i < markers.length; i += 1) {
      const marker = markers[i];
      const part = marker.kind === 'contradiction'
        ? contradictionPath(marker.x, marker.y, marker.ux, marker.uy, z)
        : arrowPathFromBase(marker.x, marker.y, marker.ux, marker.uy, z);
      d = i === 0 ? part : `${d} ${part}`;
    }
    return { d };
  });
  return (
    <AnimatedPath
      animatedProps={markerProps}
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={connectorMarkerStrokeWidth(strokeWidthBase)}
      vectorEffect="non-scaling-stroke"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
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
  borderRadius?: number;
  paddingHorizontal?: number;
  paddingVertical?: number;
  borderColor?: string;
  borderWidth?: number;
}

/** Etiqueta en espacio de pantalla que sigue a un punto de mundo con la cámara animada. */
function EdgeLabel({
  x, y, width, lift, camera, camX, camY, camZ, textStyle, backgroundColor, label,
  borderRadius = 999, paddingHorizontal = 10, paddingVertical = 4, borderColor, borderWidth = 0,
}: EdgeLabelProps) {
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
          paddingHorizontal,
          paddingVertical,
          borderRadius,
          backgroundColor,
          borderColor,
          borderWidth: borderColor ? borderWidth : 0,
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
  /**
   * Vista previa UI-thread opcional (coordenadas de mundo). Si se pasan junto con
   * `previewSourceId` (o `connectPreview.sourceId`), la línea tentativa se anima
   * con `useAnimatedProps` sin re-renderizar JS en cada movimiento.
   */
  previewX?: SharedValue<number>;
  previewY?: SharedValue<number>;
  /** Nota origen para la vista previa compartida cuando `connectPreview` es null. */
  previewSourceId?: string | null;
  /** Lente de pensamiento activa (distinta de explorar): atenúa los enlaces no resaltados. */
  lensActive?: boolean;
  /** Conexiones resaltadas por la lente activa. */
  lensHighlightIds?: ReadonlySet<string> | null;
}

/**
 * Capa de conectores dibujada en un SVG del tamaño del viewport (espacio de pantalla).
 * El mundo se proyecta con una matriz sobre el grupo SVG: nunca se asigna un bitmap
 * proporcional al tamaño del mundo/zoom, por lo que el uso de memoria es constante.
 *
 * Las conexiones estáticas se agrupan en unos pocos Path (una por color/grosor); las
 * puntas abiertas y barras de contradicción se dimensionan en el hilo de UI por
 * bucket de zoom, y solo las conexiones de la nota arrastrada tienen worklets por
 * arista. Las líneas del mundo se serializan una vez para que el paneo no
 * reconstruya cadenas.
 */
export const EdgesLayer = memo(function EdgesLayer({
  notes, routes, suggestion, dragId, dragX, dragY, camX, camY, camZ, camera, viewport, theme,
  level = 'detail', draggingId = null, highlightIds, focusedEdgeId, connectPreview, previewX, previewY, previewSourceId,
  lensActive = false, lensHighlightIds = null,
}: EdgesLayerProps) {
  const c = theme.colors;
  const z = Math.max(0.15, camera.z);
  const groupProps = useCameraMatrix(camX, camY, camZ);
  const markerZoom = useSharedValue(Math.round(z * MARKER_ZOOM_STEPS) / MARKER_ZOOM_STEPS);

  // Keep static markers sized for the screen without a JS render per frame:
  // the worklet only receives coarse zoom buckets on the UI thread.
  useAnimatedReaction(
    () => {
      'worklet';
      return Math.round(Math.max(0.15, camZ.value) * MARKER_ZOOM_STEPS) / MARKER_ZOOM_STEPS;
    },
    (bucket) => {
      'worklet';
      if (markerZoom.value !== bucket) markerZoom.value = bucket;
    },
  );

  const rectCacheRef = useRef<{ byId: Map<string, NoteWithPlacement>; level: NoteRenderLevel; map: Map<string, Rect> } | null>(null);
  const rectMap = useMemo(() => {
    const previous = rectCacheRef.current;
    if (previous && previous.level === level && previous.byId.size === notes.length && notes.every((n) => previous.byId.get(n.id) === n)) {
      return previous.map;
    }
    const map = new Map<string, Rect>();
    for (const n of notes) map.set(n.id, rectForNote(n, level));
    rectCacheRef.current = { byId: new Map(notes.map((n) => [n.id, n])), level, map };
    return map;
  }, [notes, level]);

  const suggestionSourceId = suggestion?.sourceId ?? null;
  const suggestionTargetId = suggestion?.targetId ?? null;
  const suggestionRoute = useMemo(() => {
    if (!suggestionSourceId || !suggestionTargetId) return null;
    const a = rectMap.get(suggestionSourceId);
    const b = rectMap.get(suggestionTargetId);
    if (!a || !b) return null;
    const obstacles: Rect[] = [];
    for (const [id, rect] of rectMap) {
      if (id !== suggestionSourceId && id !== suggestionTargetId) obstacles.push(rect);
    }
    return routeEdge(a, b, obstacles, { clearance: DEFAULT_ROUTE_CLEARANCE, cornerRadius: DEFAULT_ROUTE_CORNER_RADIUS });
  }, [rectMap, suggestionSourceId, suggestionTargetId]);

  const preview = useMemo(() => {
    if (!connectPreview) return null;
    const a = rectMap.get(connectPreview.sourceId);
    if (!a) return null;
    const { x, y } = connectPreview;
    return { d: edgePathD(a, { x: x - 5, y: y - 5, w: 10, h: 10 }), x, y };
  }, [rectMap, connectPreview]);

  const sharedPreviewSourceId = previewSourceId ?? connectPreview?.sourceId ?? null;
  const sharedPreviewRect = sharedPreviewSourceId ? rectMap.get(sharedPreviewSourceId) ?? null : null;
  const useSharedPreview = !!sharedPreviewRect && !!previewX && !!previewY;

  const denseRoutes = routes.length >= DENSE_CONNECTOR_VISUAL_THRESHOLD;
  const styledRoutes = useMemo(() => routes.map((item) => {
    const { edge } = item;
    const highlighted = edge.id === focusedEdgeId || !!highlightIds?.has(edge.sourceId) || !!highlightIds?.has(edge.targetId);
    const animated = draggingId != null && (edge.sourceId === draggingId || edge.targetId === draggingId);
    if (highlighted) {
      const visual = connectorVisual({ highlighted, level, dense: denseRoutes });
      return { item, animated, color: c.accent, width: visual.width, opacity: visual.opacity };
    }
    if (lensActive && lensHighlightIds?.has(edge.id)) {
      return { item, animated, color: c.accent, width: LENS_HIGHLIGHT_STROKE_WIDTH, opacity: 1 };
    }
    if (lensActive) {
      return { item, animated, color: c.connector, width: CONNECTOR_STROKE_WIDTH, opacity: LENS_MUTED_OPACITY };
    }
    const visual = connectorVisual({ highlighted, level, dense: denseRoutes });
    return { item, animated, color: c.connector, width: visual.width, opacity: visual.opacity };
  }), [routes, focusedEdgeId, highlightIds, draggingId, level, denseRoutes, c.accent, c.connector, lensActive, lensHighlightIds]);

  const batchCacheRef = useRef<{ byEdgeId: Map<string, StyledRoute>; count: number; result: StaticBatches } | null>(null);

  // Líneas del mundo y geometría base de puntas/barras: independientes del zoom
  // y del paneo. Si las rutas cacheadas son las mismas (mismo objeto `route`),
  // se reutilizan los lotes aunque el viewport haya cambiado de bucket.
  const { lineBatches, markerBatches, dotBatches, animatedRoutes } = useMemo<StaticBatches>(() => {
    const previous = batchCacheRef.current;
    if (previous && previous.count === styledRoutes.length && styledRoutes.every((styled) => {
      const prev = previous.byEdgeId.get(styled.item.edge.id);
      return prev !== undefined
        && prev.item.route === styled.item.route
        && prev.item.edge === styled.item.edge
        && prev.animated === styled.animated
        && prev.color === styled.color
        && prev.width === styled.width
        && prev.opacity === styled.opacity;
    })) {
      return previous.result;
    }

    const lines = new Map<string, { key: string; color: string; width: number; opacity: number; parts: string[] }>();
    const markers = new Map<string, MarkerBatch>();
    const dots = new Map<string, { key: string; color: string; opacity: number; parts: string[] }>();
    const animated: StyledRoute[] = [];
    for (const styled of styledRoutes) {
      if (styled.animated) {
        animated.push(styled);
        continue;
      }
      const key = styled.color + '|' + styled.width + '|' + styled.opacity;
      let lineBatch = lines.get(key);
      if (!lineBatch) {
        lineBatch = { key, color: styled.color, width: styled.width, opacity: styled.opacity, parts: [] };
        lines.set(key, lineBatch);
      }
      lineBatch.parts.push(styled.item.route.d);

      const { edge, route } = styled.item;
      // Solid port dots only where an arrowhead does not already mark the end:
      // symmetric edges get both ends, directed edges the source only, and
      // mutual references none (an open arrow points into each note).
      const dotPoints = connectorDotEndpoints(edge, route);
      if (dotPoints.length > 0) {
        const dotKey = styled.color + '|' + styled.opacity;
        let dotBatch = dots.get(dotKey);
        if (!dotBatch) {
          dotBatch = { key: dotKey, color: styled.color, opacity: styled.opacity, parts: [] };
          dots.set(dotKey, dotBatch);
        }
        for (const point of dotPoints) dotBatch.parts.push(dotPathD(point.x, point.y));
      }

      if (edge.type !== 'contradiccion' && !edge.directed) continue;
      let markerBatch = markers.get(key);
      if (!markerBatch) {
        markerBatch = { key, color: styled.color, width: styled.width, opacity: styled.opacity, markers: [] };
        markers.set(key, markerBatch);
      }
      if (edge.type === 'contradiccion') {
        markerBatch.markers.push({
          kind: 'contradiction',
          x: route.labelPoint.x,
          y: route.labelPoint.y,
          ux: route.arrowBase.ux,
          uy: route.arrowBase.uy,
        });
      }
      if (edge.directed) {
        markerBatch.markers.push({
          kind: 'arrow',
          x: route.arrowBase.x,
          y: route.arrowBase.y,
          ux: route.arrowBase.ux,
          uy: route.arrowBase.uy,
        });
        if (edge.reference === 'mutual') {
          const { x, y, ux, uy } = sourceArrowBase(route);
          markerBatch.markers.push({ kind: 'arrow', x, y, ux, uy });
        }
      }
    }
    const result: StaticBatches = {
      lineBatches: [...lines.values()].map(({ key, color, width, opacity, parts }) => ({ key, color, width, opacity, d: parts.join(' ') })),
      markerBatches: [...markers.values()],
      dotBatches: [...dots.values()].map(({ key, color, opacity, parts }) => ({ key, color, opacity, d: parts.join(' ') })),
      animatedRoutes: animated,
    };
    batchCacheRef.current = {
      byEdgeId: new Map(styledRoutes.map((styled) => [styled.item.edge.id, styled])),
      count: styledRoutes.length,
      result,
    };
    return result;
  }, [styledRoutes]);

  const focusedItem = useMemo(
    () => (focusedEdgeId ? routes.find((it) => it.edge.id === focusedEdgeId) ?? null : null),
    [focusedEdgeId, routes],
  );
  const focusedLabel = focusedItem ? EDGE_TYPE_INFO[focusedItem.edge.type]?.label ?? '' : '';

  if (viewport.width <= 0 || viewport.height <= 0) return null;

  return (
    <>
      <Svg pointerEvents="none" style={[styles.svg, { width: viewport.width, height: viewport.height }]} width={viewport.width} height={viewport.height}>
        <AnimatedG animatedProps={groupProps as unknown as AnimatedGProps['animatedProps']}>
          {lineBatches.map((batch) => (
            <SvgPath
              key={batch.key}
              d={batch.d}
              stroke={batch.color}
              strokeOpacity={batch.opacity}
              strokeWidth={batch.width}
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {dotBatches.map((batch) => (
            <SvgPath
              key={'d-' + batch.key}
              d={batch.d}
              fill={batch.color}
              fillOpacity={batch.opacity}
              stroke="none"
            />
          ))}
          {markerBatches.map((batch) => (
            <AnimatedMarkerBatch
              key={'m-' + batch.key}
              markers={batch.markers}
              zoom={markerZoom}
              color={batch.color}
              strokeWidthBase={batch.width}
              opacity={batch.opacity}
            />
          ))}
          {animatedRoutes.map(({ item: { edge, route, sourceRect, targetRect }, color, width, opacity }) => (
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
              opacity={opacity}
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
          ))}
          {useSharedPreview && sharedPreviewRect && previewX && previewY ? (
            <AnimatedConnectPreview
              sourceRect={sharedPreviewRect}
              previewX={previewX}
              previewY={previewY}
              camZ={camZ}
              color={c.accent}
            />
          ) : preview ? (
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
          {suggestionRoute ? (
            <>
              <SvgPath
                d={suggestionRoute.d}
                stroke={c.accent}
                strokeWidth={1.5 / z}
                strokeDasharray={`${6 / z} ${6 / z}`}
                fill="none"
                strokeLinecap="butt"
              />
              <SvgPath
                d={arrowPathFromBase(
                  suggestionRoute.arrowBase.x,
                  suggestionRoute.arrowBase.y,
                  suggestionRoute.arrowBase.ux,
                  suggestionRoute.arrowBase.uy,
                  z,
                )}
                stroke={c.accent}
                strokeWidth={connectorMarkerStrokeWidth(1.5)}
                vectorEffect="non-scaling-stroke"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <SvgPath
                d={dotPathD(
                  suggestionRoute.start?.x ?? suggestionRoute.samples[0].x,
                  suggestionRoute.start?.y ?? suggestionRoute.samples[0].y,
                )}
                fill={c.accent}
              />
            </>
          ) : null}
        </AnimatedG>
      </Svg>
      {suggestionRoute ? (
        <EdgeLabel
          x={suggestionRoute.labelPoint.x}
          y={suggestionRoute.labelPoint.y}
          width={136}
          lift={32}
          camera={camera}
          camX={camX}
          camY={camY}
          camZ={camZ}
          textStyle={{ color: c.accent, fontWeight: '600', fontSize: 12, lineHeight: 16 }}
          backgroundColor={c.accentSoft}
          label="Sugerencia local"
        />
      ) : null}
      {focusedItem && focusedLabel ? (
        <EdgeLabel
          x={focusedItem.route.labelPoint.x}
          y={focusedItem.route.labelPoint.y}
          width={150}
          lift={30}
          camera={camera}
          camX={camX}
          camY={camY}
          camZ={camZ}
          textStyle={{
            color: c.text,
            fontWeight: '600',
            fontSize: 12,
            lineHeight: 16,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
          }}
          backgroundColor={c.surface}
          borderColor={c.controlBorder}
          borderWidth={StyleSheet.hairlineWidth}
          label={focusedLabel}
        />
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  svg: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  overlayLabel: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
