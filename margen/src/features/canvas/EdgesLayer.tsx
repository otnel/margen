import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path as SvgPath, Polygon } from 'react-native-svg';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import type { Theme } from '@/design/theme';
import { edgeArrowPoints, edgeBounds, edgeLabelPoint, edgePathD, rectForNote, type Rect } from './layout';

const AnimatedPath = Animated.createAnimatedComponent(SvgPath);
const AnimatedPolygon = Animated.createAnimatedComponent(Polygon);

interface AnimatedEdgeProps {
  edge: Edge;
  sourceRect: Rect;
  targetRect: Rect;
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  color: string;
  camZ: SharedValue<number>;
}

function AnimatedEdge({ edge, sourceRect, targetRect, dragId, dragX, dragY, color, camZ }: AnimatedEdgeProps) {
  const pathProps = useAnimatedProps(() => {
    'worklet';
    const a = { ...sourceRect };
    const b = { ...targetRect };
    if (dragId.value === edge.sourceId) { a.x += dragX.value; a.y += dragY.value; }
    if (dragId.value === edge.targetId) { b.x += dragX.value; b.y += dragY.value; }
    return { d: edgePathD(a, b), strokeWidth: 1.5 / Math.max(0.15, camZ.value) };
  });
  const arrowProps = useAnimatedProps(() => {
    'worklet';
    const a = { ...sourceRect };
    const b = { ...targetRect };
    if (dragId.value === edge.sourceId) { a.x += dragX.value; a.y += dragY.value; }
    if (dragId.value === edge.targetId) { b.x += dragX.value; b.y += dragY.value; }
    return { points: edgeArrowPoints(a, b, camZ.value) };
  });
  return (
    <>
      <AnimatedPath animatedProps={pathProps} stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round" />
      {edge.directed ? <AnimatedPolygon animatedProps={arrowProps} fill={color} /> : null}
    </>
  );
}

interface EdgesLayerProps {
  notes: NoteWithPlacement[];
  edges: Edge[];
  suggestion: { sourceId: string; targetId: string } | null;
  /** Origen local del contenedor de mundo (para acotar el área táctil del lienzo). */
  origin: { x: number; y: number };
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  theme: Theme;
  camZ: SharedValue<number>;
}

function toLocalRect(note: NoteWithPlacement, origin: { x: number; y: number }): Rect {
  const r = rectForNote(note);
  return { x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h };
}

/** Capa SVG de conectores confirmados y sugerencias discontinuas en coordenadas locales del mundo. */
export function EdgesLayer({ notes, edges, suggestion, origin, dragId, dragX, dragY, theme, camZ }: EdgesLayerProps) {
  const bounds = edgeBounds(notes);
  if (!bounds) return null;
  const byId = new Map(notes.map((n) => [n.id, n]));
  const c = theme.colors;

  let suggestionLabel: { x: number; y: number } | null = null;
  let suggestionPath: string | null = null;
  if (suggestion) {
    const s = byId.get(suggestion.sourceId);
    const t = byId.get(suggestion.targetId);
    if (s && t) {
      const sr = toLocalRect(s, origin);
      const tr = toLocalRect(t, origin);
      suggestionPath = edgePathD(sr, tr);
      suggestionLabel = edgeLabelPoint(sr, tr);
    }
  }

  const localLeft = bounds.x - origin.x;
  const localTop = bounds.y - origin.y;
  const localMinX = bounds.x - origin.x;
  const localMinY = bounds.y - origin.y;

  return (
    <>
      <Svg
        pointerEvents="none"
        style={{ position: 'absolute', left: localLeft, top: localTop }}
        width={bounds.w}
        height={bounds.h}
        viewBox={`${localMinX} ${localMinY} ${bounds.w} ${bounds.h}`}
      >
        {edges.map((edge) => {
          const s = byId.get(edge.sourceId);
          const t = byId.get(edge.targetId);
          if (!s || !t) return null;
          return (
            <AnimatedEdge
              key={edge.id}
              edge={edge}
              sourceRect={toLocalRect(s, origin)}
              targetRect={toLocalRect(t, origin)}
              dragId={dragId}
              dragX={dragX}
              dragY={dragY}
              color={c.connector}
              camZ={camZ}
            />
          );
        })}
        {suggestionPath ? (
          <SvgPath d={suggestionPath} stroke={c.accent} strokeWidth={1.7} strokeDasharray="6 6" fill="none" strokeLinecap="round" />
        ) : null}
      </Svg>
      {suggestionLabel ? (
        <View
          pointerEvents="none"
          style={[styles.suggestionLabel, { left: suggestionLabel.x - 58, top: suggestionLabel.y - 22, backgroundColor: c.canvas }]}
        >
          <Text style={[theme.typography.caption, { color: c.accent, fontWeight: '600' }]}>Sugerencia de IA</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  suggestionLabel: { position: 'absolute', width: 116, alignItems: 'center', paddingVertical: 2, borderRadius: 4 },
});
