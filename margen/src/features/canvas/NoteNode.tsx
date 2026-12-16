import React, { memo, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Icon } from '@/components/Icon';
import type { NoteWithPlacement } from '@/domain/types';
import { truncate } from '@/domain/text';
import type { Theme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { canvasText, composeNote, type NoteRenderLevel } from './composition';
import type { InlineSpan } from '@/domain/markdown';
import { spanStyle } from '../editor/spanStyle';
import { noteHeight } from './layout';
import { CanvasSketchPreview } from './CanvasSketchPreview';

/** Cap dynamic type inside fixed-geometry canvas nodes so text does not clip. */
const NODE_MAX_FONT_SCALE = 1.3;

/** Énfasis visual de la lente de pensamiento activa sobre una nota. */
export type NoteLensState = 'highlight' | 'muted' | 'normal';

interface NoteNodeProps {
  note: NoteWithPlacement;
  originX: number;
  originY: number;
  selected: boolean;
  /** Nota destino mientras se arrastra una conexión nueva. */
  targeted?: boolean;
  /** Énfasis de la lente activa; selección y destino siempre tienen prioridad. */
  lensState?: NoteLensState;
  selectionMode: boolean;
  connections: number;
  theme: Theme;
  camZ: SharedValue<number>;
  zoom?: number;
  dragId: SharedValue<string>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  dragPending: SharedValue<boolean>;
  /** 'detail' muestra la composición completa; 'compact' conserva la identidad y retira lo secundario. */
  level?: NoteRenderLevel;
  onOpen: (id: string) => void;
  onLongPress: (id: string) => void;
  onToggleSelect: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: (id: string, x: number, y: number) => void;
  onDragCancel: () => void;
  onHeight: (id: string, height: number) => void;
  /**
   * Optional live drag callback in world coordinates. The node updates its own
   * shared values on the UI thread; this callback is only for parents that need
   * to mirror the drag in JS (it crosses the bridge once per gesture update).
   */
  onDragMove?: (id: string, x: number, y: number) => void;
}

export const NoteNode = memo(function NoteNode({
  note, originX, originY, selected, targeted = false, lensState = 'normal', selectionMode, connections, theme, camZ, dragId, dragX, dragY, dragPending,
  level = 'detail', zoom = 1, onOpen, onLongPress, onToggleSelect, onDragStart, onDragEnd, onDragCancel, onHeight, onDragMove,
}: NoteNodeProps) {
  const c = theme.colors;
  const { body, attachmentCount, imageUri, hasSketch, sketchAttachmentId } = note;
  const comp = useMemo(() => composeNote({ body, attachmentCount, imageUri, hasSketch, sketchAttachmentId }), [body, attachmentCount, imageUri, hasSketch, sketchAttachmentId]);
  const preview = useMemo(() => level === 'detail' && comp.kind !== 'media' ? canvasText(body, comp.kind) : null,
    [body, comp.kind, level]);
  function formatted(spans: InlineSpan[] | undefined, fallback: string) {
    if (!spans?.length) return fallback;
    return spans.map((span, index) => (
      <Text key={index} style={spanStyle(span, theme)} maxFontSizeMultiplier={NODE_MAX_FONT_SCALE}>{span.text}</Text>
    ));
  }
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  // Per-node drag state: only this node's worklet reacts to its own drag.
  const localDragX = useSharedValue(note.placement.x);
  const localDragY = useSharedValue(note.placement.y);
  const localDragging = useSharedValue(false);

  // Parent clears the global drag id when it acknowledges or cancels the drop.
  useAnimatedReaction(
    () => dragId.value,
    (activeId) => {
      'worklet';
      if (localDragging.value && activeId !== note.id) {
        localDragging.value = false;
      }
    },
  );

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

  const beginDrag = useCallback(() => {
    onDragStart(note.id);
  }, [note.id, onDragStart]);

  const abortDrag = useCallback(() => {
    onDragCancel();
  }, [onDragCancel]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(!selectionMode)
      .maxPointers(1)
      .minDistance(8)
      .onStart(() => {
        'worklet';
        startX.value = note.placement.x;
        startY.value = note.placement.y;
        dragPending.value = false;
        dragX.value = startX.value;
        dragY.value = startY.value;
        localDragX.value = startX.value;
        localDragY.value = startY.value;
        localDragging.value = true;
        dragId.value = note.id;
        runOnJS(beginDrag)();
      })
      .onUpdate((e) => {
        'worklet';
        if (dragId.value !== note.id || e.numberOfPointers > 1) return;
        const wx = startX.value + e.translationX / camZ.value;
        const wy = startY.value + e.translationY / camZ.value;
        localDragX.value = wx;
        localDragY.value = wy;
        dragX.value = wx;
        dragY.value = wy;
        if (onDragMove) runOnJS(onDragMove)(note.id, wx, wy);
      })
      .onEnd((e, success) => {
        'worklet';
        if (!success || dragId.value !== note.id) return;
        if (e.numberOfPointers > 1) {
          dragId.value = '';
          dragPending.value = false;
          localDragging.value = false;
          runOnJS(abortDrag)();
          return;
        }
        const nx = Math.round((startX.value + e.translationX / camZ.value) * 10) / 10;
        const ny = Math.round((startY.value + e.translationY / camZ.value) * 10) / 10;
        // Keep the absolute visual position until the parent acknowledges it.
        localDragX.value = nx;
        localDragY.value = ny;
        dragX.value = nx;
        dragY.value = ny;
        dragPending.value = true;
        runOnJS(commitDrag)(nx, ny);
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success && dragId.value === note.id) {
          dragId.value = '';
          dragPending.value = false;
          localDragging.value = false;
          runOnJS(abortDrag)();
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
  }, [note.id, note.placement.x, note.placement.y, camZ, dragId, dragX, dragY, dragPending, startX, startY, localDragX, localDragY, localDragging, commitDrag, beginDrag, abortDrag, handleLongPress, handleTap, selectionMode, onDragMove]);

  // Reads only this node's local shared values; global dragX/dragY no longer
  // schedule work on every mounted node. Placement is captured per render so
  // the acknowledged prop update lands at the same position without a jump.
  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    if (!localDragging.value) {
      return { transform: [{ translateX: 0 }, { translateY: 0 }] };
    }
    return {
      transform: [
        { translateX: localDragX.value - note.placement.x },
        { translateY: localDragY.value - note.placement.y },
      ],
    };
  });

  const onLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    if (level === 'detail') onHeight(note.id, e.nativeEvent.layout.height);
  }, [level, note.id, onHeight]);

  // La naturaleza visual se anuncia con texto cuando el título no la expresa
  // (por ejemplo, callouts `?` cuyo prefijo no forma parte del resumen).
  const naturePrefix = comp.nature === 'question'
    ? (comp.displayTitle.includes('?') || /^pregunta\b/i.test(comp.displayTitle) ? '' : 'Pregunta. ')
    : comp.nature === 'quote' && !/^cita\b/i.test(comp.displayTitle)
      ? 'Cita. '
      : '';
  const a11yLabel = `${naturePrefix}${comp.displayTitle}${comp.displayExcerpt ? '. ' + truncate(comp.displayExcerpt, 120) : ''}. ${connections} ${connections === 1 ? 'conexión' : 'conexiones'}.${comp.metaText ? ' ' + comp.metaText + '.' : ''}`;

  const accentState = selected || targeted;
  const questionMark = comp.marker && !accentState ? comp.marker : null;
  // Selección y destino mandan sobre la lente. La lente solo cambia borde y
  // fondo: el texto conserva sus tokens de contraste en ambos temas.
  const frameBorderWidth = accentState ? 2 : lensState === 'highlight' ? 1.5 : 1;
  const frameBackground = accentState ? c.accentSoft : lensState === 'muted' ? c.subtle : c.noteSurface;
  const frameBorderColor = accentState ? c.accent : lensState === 'highlight' ? c.accent : c.noteHairline;
  const baseHint = selectionMode
    ? 'Toca para seleccionar o deseleccionar'
    : 'Toca para abrir la nota; mantén presionado para ver acciones';
  const a11yHint = lensState === 'muted' && !accentState
    ? `${baseHint}. Atenuada por la lente activa`
    : baseHint;
  // Screen-space minimum for compact titles: never below ~14 dp, bounded so a
  // low zoom does not inflate text beyond its editorial scale.
  const compactFont = Math.min(
    comp.titleFontSize * 1.6,
    Math.max(comp.titleFontSize, 14 / Math.max(0.34, zoom)),
  );
  const compactLine = compactFont * 1.25;
  const compactAvailable = noteHeight(note, level) - (comp.mediaHeight ?? 0) - comp.paddingY * 2;
  const compactLines = Math.max(1, Math.min(3, comp.maxTitleLines, Math.floor(compactAvailable / compactLine)));
  const innerWidth = Math.max(1, comp.width - frameBorderWidth * 2);
  const mediaInnerHeight = comp.mediaHeight != null ? Math.max(1, comp.mediaHeight - spacing.xs * 2) : 0;
  const visual = comp.mediaHeight != null ? (
    <View style={[styles.mediaBlock, { height: comp.mediaHeight }]}>
      {note.imageUri ? (
        <Image
          source={{ uri: note.imageUri }}
          style={[styles.mediaImage, { width: innerWidth, height: mediaInnerHeight }]}
          contentFit="contain"
          accessible={false}
        />
      ) : note.sketchAttachmentId ? (
        <CanvasSketchPreview attachmentId={note.sketchAttachmentId} version={note.sketchUpdatedAt ?? ''} width={innerWidth} height={mediaInnerHeight} theme={theme} />
      ) : null}
    </View>
  ) : null;
  const titleTextStyle = {
    color: c.text,
    fontSize: comp.titleFontSize,
    lineHeight: comp.titleLineHeight,
    fontWeight: comp.titleFontWeight,
    letterSpacing: comp.titleLetterSpacing,
    fontFamily: comp.titleFontFamily,
    fontStyle: comp.italicTitle ? 'italic' : 'normal',
  } as const;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          styles.node,
          {
            left: note.placement.x - originX,
            top: note.placement.y - originY,
            width: comp.width,
            borderRadius: comp.radius,
            borderWidth: frameBorderWidth,
            backgroundColor: frameBackground,
            borderColor: frameBorderColor,
          },
          level === 'compact' ? { height: noteHeight(note, level) } : null,
          animatedStyle,
        ]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint={a11yHint}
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
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[styles.selectionMark, { backgroundColor: c.accent }]}
          >
            <Icon name="check" size={12} color={c.onAccent} strokeWidth={2.8} />
          </View>
        ) : null}

        {comp.nature === 'quote' ? (
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[styles.quoteRule, { backgroundColor: c.noteHairline }]}
          />
        ) : null}

        {questionMark ? (
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={styles.questionMark}
          >
            <Text
              allowFontScaling={false}
              style={[styles.questionGlyph, { color: c.muted }]}
            >
              {questionMark}
            </Text>
          </View>
        ) : null}

        {visual}
        {level === 'compact' ? (
          <View style={{ paddingHorizontal: comp.paddingX, paddingTop: comp.paddingY, paddingBottom: comp.paddingY, overflow: 'hidden' }}>
            {comp.showTitle ? <Text style={[titleTextStyle, { fontSize: compactFont, lineHeight: compactLine }]} numberOfLines={compactLines} maxFontSizeMultiplier={NODE_MAX_FONT_SCALE}>{comp.displayTitle}</Text> : null}
          </View>
        ) : (
          <>
            <View style={{ paddingHorizontal: comp.paddingX, paddingTop: comp.paddingY, paddingBottom: comp.paddingY, gap: comp.gap }}>
              {comp.showTitle ? (
                <Text style={titleTextStyle} numberOfLines={comp.maxTitleLines} maxFontSizeMultiplier={NODE_MAX_FONT_SCALE}>
                  {formatted(preview?.title, comp.displayTitle)}
                </Text>
              ) : null}
              {comp.displayExcerpt && comp.maxExcerptLines > 0 ? (
                <Text
                  style={{
                    color: comp.kind === 'prose' ? c.text : c.muted,
                    fontSize: comp.excerptFontSize,
                    lineHeight: comp.excerptLineHeight,
                    fontFamily: comp.excerptFontFamily,
                    fontStyle: comp.italicExcerpt ? 'italic' : 'normal',
                  }}
                  numberOfLines={comp.maxExcerptLines}
                  maxFontSizeMultiplier={NODE_MAX_FONT_SCALE}
                >
                  {formatted(preview?.excerpt, comp.displayExcerpt)}
                </Text>
              ) : null}
              {comp.metaText ? (
                <Text style={[theme.typography.caption, { color: c.muted }]} numberOfLines={1} maxFontSizeMultiplier={NODE_MAX_FONT_SCALE}>{comp.metaText}</Text>
              ) : null}
            </View>
          </>
        )}
      </Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  node: {
    position: 'absolute',
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  mediaBlock: {
    width: '100%',
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mediaImage: { backgroundColor: 'transparent' },
  selectionMark: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: 20,
    height: 20,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  quoteRule: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.md,
    bottom: spacing.md,
    width: 2,
    borderRadius: radius.full,
    zIndex: 1,
  },
  questionMark: {
    position: 'absolute',
    top: spacing.md,
    // Dentro del margen derecho de 16 u: no pisa el texto ni altera la altura.
    right: spacing.xs,
    zIndex: 1,
  },
  questionGlyph: {
    fontSize: 17,
    lineHeight: 20,
    fontWeight: '600',
  },
});
