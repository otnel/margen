import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View, findNodeHandle, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { controlPressedOpacity, iconSizes, layout, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { Icon, type IconName } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { useAnnounce, useAnnounceChange } from '@/hooks/useAnnounce';
import { type PopoverMargins, type PopoverRect, placePopover } from './popover';

interface AnchoredPopoverProps {
  anchor: PopoverRect;
  size: { w: number; h: number };
  onClose: () => void;
  /** Optional Android hardware-back handler; falls back to the canvas behavior otherwise. */
  onRequestClose?: () => void;
  children: React.ReactNode;
  nonModal?: boolean;
  testID?: string;
  /** Nombre accesible del menú; se anuncia al abrir. */
  accessibilityLabel?: string;
}

/** Menú flotante junto a un objeto del lienzo. Sin fondo oscuro ni hoja modal. */
export function AnchoredPopover({ anchor, size, onClose, onRequestClose, children, nonModal = false, testID, accessibilityLabel }: AnchoredPopoverProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const label = accessibilityLabel ?? 'Menú contextual';
  const announce = useAnnounce();
  const popoverRef = useRef<React.ComponentRef<typeof View>>(null);
  const maxHeight = Math.max(1, height - insets.top - insets.bottom - spacing.xl);
  const availableWidth = Math.max(1, width - insets.left - insets.right - spacing.xl);
  const popoverWidth = Math.min(size.w, availableWidth);
  const [measured, setMeasured] = useState(0);
  const requestCloseRef = useRef(onRequestClose ?? onClose);
  requestCloseRef.current = onRequestClose ?? onClose;
  useEffect(() => {
    // Atraer el foco accesible al menú al abrirse y anunciar su propósito
    // (VoiceOver no respeta accessibilityLiveRegion).
    announce(label);
    const timer = setTimeout(() => {
      const node = popoverRef.current;
      if (!node) return;
      const tag = findNodeHandle(node as unknown as React.Component);
      if (tag == null) return;
      try { AccessibilityInfo.setAccessibilityFocus(tag); } catch { /* noop */ }
    }, 60);
    return () => clearTimeout(timer);
  }, [announce, label]);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      requestCloseRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);
  const margins: PopoverMargins = { top: insets.top, bottom: insets.bottom, left: insets.left, right: insets.right, margin: spacing.md, gap: spacing.sm };
  const pos = placePopover(anchor, { w: popoverWidth, h: Math.min(maxHeight, measured || size.h) }, { width, height }, margins);
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      {!nonModal ? <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar menú contextual" /> : null}
      <View
        ref={popoverRef}
        testID={testID}
        accessibilityRole="menu"
        accessibilityLabel={label}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        accessibilityActions={[{ name: 'dismiss', label: 'Cerrar menú' }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'dismiss') onClose(); }}
        style={[
          styles.popover,
          { left: pos.x, top: pos.y, width: popoverWidth, maxHeight, backgroundColor: c.surface, borderColor: c.controlBorder },
        ]}
      >
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled" onContentSizeChange={(_w, h) => setMeasured(h + 10)} style={{ flexGrow: 0, flexShrink: 1 }}>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

const rowMinHeight = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

interface PopoverRowProps {
  icon?: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
  testID?: string;
  trailing?: React.ReactNode;
}

export function PopoverRow({ icon, label, onPress, danger, disabled, testID, trailing }: PopoverRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const labelColor = disabled ? c.disabledText : danger ? c.danger : c.text;
  const iconColor = disabled ? c.disabledIcon : danger ? c.danger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={disabled ? undefined : { color: c.subtle }}
      style={({ pressed }) => [
        styles.row,
        { minHeight: rowMinHeight, backgroundColor: disabled ? c.subtle : pressed ? c.subtle : 'transparent' },
        pressed && !disabled ? { opacity: controlPressedOpacity } : null,
        focusRingStyle(c.accent, focused, -2),
      ]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={iconSizes.md} color={iconColor} />
        </View>
      ) : null}
      <Text style={[theme.typography.label, { color: labelColor, flex: 1 }]}>{label}</Text>
      {trailing ?? null}
    </Pressable>
  );
}

interface ConnectionHandleProps {
  sourceId: string;
  /** Punto de anclaje en coordenadas de mundo (borde derecho, centro vertical de la nota). */
  anchorWorld: { x: number; y: number };
  originX: number;
  originY: number;
  zoom: number;
  camZ: SharedValue<number>;
  onActivate: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, worldX: number, worldY: number) => void;
  onDragEnd: (id: string, worldX: number, worldY: number) => void;
  onDragCancel: () => void;
  /** Optional UI-thread preview coordinates written during the drag (world space). */
  previewX?: SharedValue<number>;
  previewY?: SharedValue<number>;
  testID?: string;
}

/** Punto de conexión que aparece solo al seleccionar una nota; se arrastra hasta otra nota. */
export const ConnectionHandle = memo(function ConnectionHandle({
  sourceId, anchorWorld, originX, originY, zoom, camZ, onActivate, onDragStart, onDragMove, onDragEnd, onDragCancel, previewX, previewY, testID,
}: ConnectionHandleProps) {
  const theme = useTheme();
  const c = theme.colors;
  const z = Math.max(0.15, zoom);
  const size = (Platform.OS === 'android' ? touchTargetAndroid : touchTarget) / z;

  // Coalesce JS drag callbacks to one per animation frame to avoid redundant renders.
  const onDragMoveRef = useRef(onDragMove);
  onDragMoveRef.current = onDragMove;
  const onDragEndRef = useRef(onDragEnd);
  onDragEndRef.current = onDragEnd;
  const onDragCancelRef = useRef(onDragCancel);
  onDragCancelRef.current = onDragCancel;
  const pendingMoveRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const frameRef = useRef<number | null>(null);
  const flushMove = useCallback(() => {
    frameRef.current = null;
    const pending = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (pending) onDragMoveRef.current(pending.id, pending.x, pending.y);
  }, []);
  const queueMove = useCallback((id: string, x: number, y: number) => {
    pendingMoveRef.current = { id, x, y };
    if (frameRef.current == null) {
      frameRef.current = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(flushMove)
        : (setTimeout(flushMove, 16) as unknown as number);
    }
  }, [flushMove]);
  const clearPendingMove = useCallback(() => {
    if (frameRef.current != null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frameRef.current);
      else clearTimeout(frameRef.current as unknown as ReturnType<typeof setTimeout>);
      frameRef.current = null;
    }
    pendingMoveRef.current = null;
  }, []);
  const finishDrag = useCallback((id: string, x: number, y: number) => {
    clearPendingMove();
    onDragEndRef.current(id, x, y);
  }, [clearPendingMove]);
  const cancelDrag = useCallback(() => {
    clearPendingMove();
    onDragCancelRef.current();
  }, [clearPendingMove]);
  useEffect(() => () => clearPendingMove(), [clearPendingMove]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(6)
      .onStart(() => {
        'worklet';
        if (previewX) previewX.value = anchorWorld.x;
        if (previewY) previewY.value = anchorWorld.y;
        runOnJS(onDragStart)(sourceId);
      })
      .onUpdate((e) => {
        'worklet';
        const wx = anchorWorld.x + e.translationX / camZ.value;
        const wy = anchorWorld.y + e.translationY / camZ.value;
        if (previewX) previewX.value = wx;
        if (previewY) previewY.value = wy;
        runOnJS(queueMove)(sourceId, wx, wy);
      })
      .onEnd((e) => {
        'worklet';
        const wx = anchorWorld.x + e.translationX / camZ.value;
        const wy = anchorWorld.y + e.translationY / camZ.value;
        if (previewX) previewX.value = wx;
        if (previewY) previewY.value = wy;
        runOnJS(finishDrag)(sourceId, wx, wy);
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success) runOnJS(cancelDrag)();
      });
    const tap = Gesture.Tap()
      .maxDuration(300)
      .maxDistance(8)
      .onEnd((_e, success) => {
        'worklet';
        if (success) runOnJS(onActivate)(sourceId);
      });
    return Gesture.Race(pan, tap);
  }, [sourceId, anchorWorld.x, anchorWorld.y, camZ, onActivate, onDragStart, queueMove, finishDrag, cancelDrag, previewX, previewY]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel="Conectar desde esta nota"
        accessibilityHint="Arrastra hasta otra nota o toca y luego elige una nota destino"
        accessibilityActions={[{ name: 'activate', label: 'Conectar' }]}
        onAccessibilityTap={() => onActivate(sourceId)}
        onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'activate') onActivate(sourceId); }}
        testID={testID}
        style={[
          styles.handle,
          {
            left: anchorWorld.x - originX - size / 2,
            top: anchorWorld.y - originY - size / 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: 'transparent',
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={{
            width: 12 / z,
            height: 12 / z,
            borderRadius: 6 / z,
            borderColor: c.accent,
            borderWidth: 1.5 / z,
            backgroundColor: c.surface,
          }}
        />
      </Animated.View>
    </GestureDetector>
  );
});

interface HintChipProps {
  label: string;
  actionLabel: string;
  onAction: () => void;
  bottomInset: number;
  /** Optional horizontal safe-area insets so the chip clears notches in landscape. */
  leftInset?: number;
  rightInset?: number;
}

/** Aviso discreto y temporal para el modo conectar / mover. */
export function HintChip({ label, actionLabel, onAction, bottomInset, leftInset = 0, rightInset = 0 }: HintChipProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  useAnnounceChange(label);
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.hintWrap,
        {
          bottom: Math.max(bottomInset, spacing.md) + spacing.md,
          paddingLeft: Math.max(leftInset, spacing.lg),
          paddingRight: Math.max(rightInset, spacing.lg),
        },
      ]}
    >
      <View style={[styles.hintChip, { backgroundColor: c.surface, borderColor: c.controlBorder }]} accessibilityLiveRegion="polite">
        <Text style={[theme.typography.metadata, { color: c.text, flexShrink: 1 }]}>{label}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          onFocus={onFocus}
          onBlur={onBlur}
          hitSlop={6}
          android_ripple={{ color: c.subtle }}
          style={({ pressed }) => [
            styles.hintAction,
            { backgroundColor: pressed ? c.subtle : 'transparent' },
            focusRingStyle(c.accent, focused, -2),
          ]}
        >
          <Text style={[theme.typography.label, { color: c.accent }]}>{actionLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 40 },
  popover: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingVertical: spacing.xs,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.control,
  },
  rowIcon: { width: iconSizes.xxl, alignItems: 'center', justifyContent: 'center' },
  handle: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 6 },
  hintWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 12 },
  hintChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.full,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: 0,
    maxWidth: layout.sheetMaxWidth,
  },
  hintAction: { minHeight: rowMinHeight, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.full, overflow: 'hidden' },
});
