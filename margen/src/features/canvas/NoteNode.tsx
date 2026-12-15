import React, { memo, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { NoteWithPlacement } from '@/domain/types';
import { deriveSummary, truncate } from '@/domain/text';
import type { Theme } from '@/design/theme';
import { nodeMetrics, radius } from '@/design/tokens';

interface NoteNodeProps {
  note: NoteWithPlacement;
  originX: number;
  originY: number;
  selected: boolean;
  selectionMode: boolean;
  connections: number;
  theme: Theme;
  camZ: SharedValue<number>;
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  onOpen: (id: string) => void;
  onLongPress: (id: string) => void;
  onToggleSelect: (id: string) => void;
  onDragEnd: (id: string, x: number, y: number) => void;
  onHeight: (id: string, height: number) => void;
}

export const NoteNode = memo(function NoteNode({
  note, originX, originY, selected, selectionMode, connections, theme, camZ, dragId, dragX, dragY,
  onOpen, onLongPress, onToggleSelect, onDragEnd, onHeight,
}: NoteNodeProps) {
  const c = theme.colors;
  const summary = useMemo(() => deriveSummary(note.body), [note.body]);
  const explicitHeading = /^\s{0,3}#{1,6}\s+/.test(note.body.trimStart());
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const handleTap = useCallback(() => {
    if (selectionMode) onToggleSelect(note.id);
    else onOpen(note.id);
  }, [selectionMode, onToggleSelect, onOpen, note.id]);

  const handleLongPress = useCallback(() => {
    if (selectionMode) onToggleSelect(note.id);
    else onLongPress(note.id);
  }, [selectionMode, onToggleSelect, onLongPress, note.id]);

  const commitDrag = useCallback((nx: number, ny: number) => {
    onDragEnd(note.id, nx, ny);
  }, [note.id, onDragEnd]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(!selectionMode)
      .maxPointers(1)
      .minDistance(8)
      .onStart(() => {
        'worklet';
        startX.value = note.placement.x;
        startY.value = note.placement.y;
        dragId.value = note.id;
        dragX.value = 0;
        dragY.value = 0;
      })
      .onUpdate((e) => {
        'worklet';
        if (dragId.value !== note.id || e.numberOfPointers > 1) return;
        dragX.value = e.translationX / camZ.value;
        dragY.value = e.translationY / camZ.value;
      })
      .onEnd((e) => {
        'worklet';
        if (dragId.value !== note.id) return;
        if (e.numberOfPointers > 1) { dragId.value = ''; dragX.value = 0; dragY.value = 0; return; }
        const nx = startX.value + e.translationX / camZ.value;
        const ny = startY.value + e.translationY / camZ.value;
        dragId.value = '';
        dragX.value = 0;
        dragY.value = 0;
        runOnJS(commitDrag)(nx, ny);
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success && dragId.value === note.id) {
          dragId.value = '';
          dragX.value = 0;
          dragY.value = 0;
        }
      });
    const longPress = Gesture.LongPress()
      .minDuration(420)
      .maxDistance(10)
      .onStart(() => {
        'worklet';
        runOnJS(handleLongPress)();
      });
    const tap = Gesture.Tap()
      .maxDuration(300)
      .maxDistance(10)
      .onEnd((_e, success) => {
        'worklet';
        if (success) runOnJS(handleTap)();
      });
    return Gesture.Race(pan, longPress, tap);
  }, [note.id, note.placement.x, note.placement.y, camZ, dragId, dragX, dragY, startX, startY, commitDrag, handleLongPress, handleTap, selectionMode]);

  const animatedStyle = useAnimatedStyle(() => {
    const dragging = dragId.value === note.id;
    return {
      transform: dragging ? [{ translateX: dragX.value }, { translateY: dragY.value }] : [{ translateX: 0 }, { translateY: 0 }],
    };
  });

  const onLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    onHeight(note.id, e.nativeEvent.layout.height);
  }, [note.id, onHeight]);

  const metaParts: string[] = [];
  if (note.attachmentCount > 0) metaParts.push(`${note.attachmentCount} ${note.attachmentCount === 1 ? 'adjunto' : 'adjuntos'}`);

  const a11yLabel = `${summary.title}${summary.excerpt ? '. ' + truncate(summary.excerpt, 120) : ''}. ${connections} ${connections === 1 ? 'conexión' : 'conexiones'}.${note.attachmentCount ? ' ' + metaParts.join(', ') + '.' : ''}`;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          styles.node,
          {
            left: note.placement.x - originX,
            top: note.placement.y - originY,
            width: note.placement.width,
            backgroundColor: selected ? c.accentSoft : c.surface,
            borderColor: selected ? c.accent : c.controlBorder,
          },
          animatedStyle,
        ]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint={selectionMode ? 'Toca para seleccionar o deseleccionar' : 'Toca para abrir la nota; mantén presionado para ver acciones'}
        accessibilityState={{ selected }}
        accessibilityActions={[
          { name: 'activate', label: selectionMode ? (selected ? 'Deseleccionar' : 'Seleccionar') : 'Abrir nota' },
          ...(!selectionMode ? [{ name: 'longpress', label: 'Acciones de nota' }] : []),
        ]}
        onAccessibilityTap={handleTap}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'activate') handleTap();
          else if (event.nativeEvent.actionName === 'longpress') handleLongPress();
        }}
        onLayout={onLayout}
      >
        {selected ? (
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.selectionMark, { backgroundColor: c.accent, borderColor: c.canvas }]}>
            <Icon name="check" size={12} color={c.onAccent} strokeWidth={2.4} />
          </View>
        ) : null}
        <Text style={[explicitHeading ? theme.typography.nodeTitle : theme.typography.nodeText, { color: c.text }]} numberOfLines={nodeMetrics.maxTitleLines}>
          {summary.title}
        </Text>
        {summary.excerpt ? (
          <Text style={[theme.typography.nodeExcerpt, { color: c.muted }]} numberOfLines={nodeMetrics.maxExcerptLines}>
            {summary.excerpt}
          </Text>
        ) : null}
        {note.imageUri ? (
          <Image
            source={{ uri: note.imageUri }}
            style={[styles.thumb, { height: nodeMetrics.thumbnailHeight, backgroundColor: c.subtle }]}
            contentFit="contain"
            accessible={false}
          />
        ) : null}
        {metaParts.length ? (
          <Text style={[theme.typography.caption, { color: c.muted }]} numberOfLines={1}>{metaParts.join(' · ')}</Text>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  node: {
    position: 'absolute',
    borderRadius: radius.md,
    borderWidth: 1,
    minHeight: nodeMetrics.minHeight,
    padding: nodeMetrics.padding,
    gap: nodeMetrics.gap,
  },
  thumb: { borderRadius: radius.sm, marginTop: 4 },
  selectionMark: { position: 'absolute', top: -8, right: -8, width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
