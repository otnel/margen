import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { G as SvgG, Path as SvgPath } from 'react-native-svg';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import type { Theme } from '@/design/theme';
import { radius } from '@/design/tokens';
import { deriveSummary, truncate } from '@/domain/text';
import { EdgesLayer } from '@/features/canvas/EdgesLayer';
import { NoteNode } from '@/features/canvas/NoteNode';
import { ConnectionHandle } from '@/features/canvas/CanvasOverlays';
import type { CanvasActions } from './useCanvasActions';
import type { CanvasCamera } from './useCanvasCamera';
import type { CanvasConnections } from './useCanvasConnections';
import type { CanvasGestures } from './useCanvasGestures';
import type { CanvasScene } from './useCanvasScene';
import type { CanvasState } from './useCanvasState';

const AnimatedG = Animated.createAnimatedComponent(SvgG);
type AnimatedGProps = React.ComponentProps<typeof AnimatedG>;

interface CanvasStageProps {
  theme: Theme;
  loading: boolean;
  loadError: string | null;
  camera: CanvasCamera;
  scene: CanvasScene;
  state: CanvasState;
  gestures: CanvasGestures;
  connections: CanvasConnections;
  actions: CanvasActions;
}

/** Viewport interactivo: fondo de gestos, conectores, grupos de resumen, notas y punto de conexión. */
export function CanvasStage({
  theme, loading, loadError, camera, scene, state, gestures, connections, actions,
}: CanvasStageProps) {
  const c = theme.colors;
  const {
    camX, camY, camZ, dragId, dragX, dragY, dragPending,
    overviewMatrix, renderCamera, viewportSize, viewportRef, handleLayout, applyCamera,
  } = camera;
  const {
    detail, visibleNotes, routes, overviewRoutes, visibleGroups,
    groupWidth, groupHeight, originX, originY, worldBounds,
    connectTargetId, connectHandleInfo, counts, suggestionLine,
  } = scene;
  const {
    selectedIds, selectionMode, connectDrag, noteMenu, locatedNoteId, draggingNoteId, focusedEdgeId,
  } = state;
  const { previewX, previewY } = connections;

  const worldStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: camX.value + originX * camZ.value },
      { translateY: camY.value + originY * camZ.value },
      { scale: camZ.value },
    ],
  }));

  return (
    <View style={[styles.viewport, { backgroundColor: c.canvas }]} onLayout={handleLayout}>
      <GestureDetector gesture={gestures.canvasGesture}>
        <View style={StyleSheet.absoluteFill} accessible={false} pointerEvents={loading || loadError ? 'none' : 'auto'} />
      </GestureDetector>
      {detail === 'overview' && viewportSize.width > 0 ? (
        <Svg pointerEvents="none" width={viewportSize.width} height={viewportSize.height} style={styles.overviewEdges}>
          <AnimatedG animatedProps={overviewMatrix as unknown as AnimatedGProps['animatedProps']}>
            {overviewRoutes.map((r) => (
              <SvgPath
                key={r.key}
                d={r.d}
                stroke={c.connector}
                strokeWidth={r.width}
                vectorEffect="non-scaling-stroke"
                fill="none"
                strokeLinecap="round"
              />
            ))}
          </AnimatedG>
        </Svg>
      ) : null}
      {detail !== 'overview' && viewportSize.width > 0 ? (
        <EdgesLayer
          notes={visibleNotes}
          routes={routes}
          camX={camX}
          camY={camY}
          camZ={camZ}
          camera={renderCamera}
          viewport={viewportSize}
          suggestion={suggestionLine}
          dragId={dragId}
          dragX={dragX}
          dragY={dragY}
          theme={theme}
          level={detail === 'compact' ? 'compact' : 'detail'}
          draggingId={draggingNoteId}
          highlightIds={selectedIds}
          focusedEdgeId={focusedEdgeId}
          previewSourceId={connectDrag?.sourceId ?? null}
          previewX={previewX}
          previewY={previewY}
        />
      ) : null}
      <Animated.View
        pointerEvents={loading || loadError ? 'none' : 'box-none'}
        style={[styles.world, { width: worldBounds.w, height: worldBounds.h }, worldStyle]}
      >
        {detail === 'overview'
          ? visibleGroups.map((group) => {
              const z = Math.max(0.15, renderCamera.z);
              const gx = groupWidth;
              const gy = groupHeight;
              return (
                <Pressable
                  key={group.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${group.count} notas en esta región. Acercar`}
                  onPress={() => {
                    const vp = viewportRef.current;
                    const zoom = 0.65;
                    const cx = group.rect.x + group.rect.w / 2;
                    const cy = group.rect.y + group.rect.h / 2;
                    applyCamera({ z: zoom, x: vp.width / 2 - cx * zoom, y: vp.height / 2 - cy * zoom }, true, true);
                  }}
                  style={[styles.clusterMarker, { left: group.x - originX - gx / 2, top: group.y - originY - gy / 2, width: gx, height: gy }]}
                >
                  <View
                    pointerEvents="none"
                    style={[styles.clusterSheet, { left: 4 / z, top: 4 / z, width: gx, height: gy, borderRadius: radius.control / z, backgroundColor: c.noteSurface, borderColor: c.noteHairline, borderWidth: 1 / z }]}
                  />
                  <View
                    pointerEvents="none"
                    style={[styles.clusterSheet, { left: 0, top: 0, width: gx, height: gy, borderRadius: radius.control / z, backgroundColor: c.noteSurface, borderColor: c.noteHairline, borderWidth: 1 / z, padding: 10 / z, gap: 1 / z }]}
                  >
                    <Text style={{ color: c.text, fontSize: 16 / z, lineHeight: 19 / z, fontWeight: '600', letterSpacing: -0.2 / z }}>{group.count}</Text>
                    <Text style={{ color: c.muted, fontSize: 11.5 / z, lineHeight: 15 / z }} numberOfLines={1}>
                      {truncate(deriveSummary(group.representative.body).title, 22)}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          : visibleNotes.map((note) => (
              <NoteNode
                key={note.id}
                note={note}
                originX={originX}
                originY={originY}
                selected={selectedIds.has(note.id)}
                targeted={connectDrag ? connectTargetId === note.id : noteMenu?.noteId === note.id || locatedNoteId === note.id}
                selectionMode={selectionMode}
                connections={counts.get(note.id) ?? 0}
                theme={theme}
                camZ={camZ}
                zoom={detail === 'compact' ? renderCamera.z : 1}
                dragId={dragId}
                dragX={dragX}
                dragY={dragY}
                dragPending={dragPending}
                level={detail === 'compact' ? 'compact' : 'detail'}
                onOpen={connections.handleNoteOpen}
                onLongPress={connections.handleNoteLongPress}
                onToggleSelect={actions.toggleSelect}
                onDragStart={gestures.handleNodeDragStart}
                onDragEnd={gestures.handleNodeDragEnd}
                onDragCancel={gestures.handleNodeDragCancel}
                onHeight={gestures.handleNodeHeight}
              />
            ))}
        {connectHandleInfo && detail !== 'overview' ? (
          <ConnectionHandle
            sourceId={connectHandleInfo.noteId}
            anchorWorld={connectHandleInfo.anchor}
            originX={originX}
            originY={originY}
            zoom={renderCamera.z}
            camZ={camZ}
            onActivate={connections.activateConnectHandle}
            onDragStart={connections.handleConnectDragStart}
            onDragMove={connections.handleConnectDragMove}
            onDragEnd={connections.handleConnectDragEnd}
            onDragCancel={connections.handleConnectDragCancel}
            previewX={previewX}
            previewY={previewY}
            testID="connect-handle"
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  clusterMarker: { position: 'absolute', overflow: 'visible' },
  clusterSheet: { position: 'absolute', overflow: 'hidden' },
  viewport: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  overviewEdges: { position: 'absolute', left: 0, top: 0 },
  world: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left', overflow: 'visible' },
});
