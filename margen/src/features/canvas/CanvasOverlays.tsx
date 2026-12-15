import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { Icon, type IconName } from '@/components/Icon';
import { type PopoverMargins, type PopoverRect, placePopover } from './popover';

interface AnchoredPopoverProps {
  anchor: PopoverRect;
  size: { w: number; h: number };
  onClose: () => void;
  children: React.ReactNode;
  testID?: string;
}

/** Menú flotante junto a un objeto del lienzo. Sin fondo oscuro ni hoja modal. */
export function AnchoredPopover({ anchor, size, onClose, children, testID }: AnchoredPopoverProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const margins: PopoverMargins = { top: insets.top, bottom: insets.bottom, margin: 12, gap: 10 };
  const pos = placePopover(anchor, size, { width, height }, margins);
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar menú contextual" />
      <View
        testID={testID}
        accessibilityRole="menu"
        style={[
          styles.popover,
          { left: pos.x, top: pos.y, width: size.w, backgroundColor: c.surface, borderColor: c.divider },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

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
  const fg = danger ? c.danger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.subtle : 'transparent' }, disabled && styles.disabled]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={18} color={fg} />
        </View>
      ) : null}
      <Text style={[theme.typography.label, { color: fg, flex: 1 }]} numberOfLines={1}>{label}</Text>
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
  testID?: string;
}

/** Punto de conexión que aparece solo al seleccionar una nota; se arrastra hasta otra nota. */
export function ConnectionHandle({
  sourceId, anchorWorld, originX, originY, zoom, camZ, onActivate, onDragStart, onDragMove, onDragEnd, onDragCancel, testID,
}: ConnectionHandleProps) {
  const theme = useTheme();
  const c = theme.colors;
  const z = Math.max(0.15, zoom);
  const size = (Platform.OS === 'android' ? 48 : 44) / z;
  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(6)
      .onStart(() => {
        'worklet';
        runOnJS(onDragStart)(sourceId);
      })
      .onUpdate((e) => {
        'worklet';
        const wx = anchorWorld.x + e.translationX / camZ.value;
        const wy = anchorWorld.y + e.translationY / camZ.value;
        runOnJS(onDragMove)(sourceId, wx, wy);
      })
      .onEnd((e) => {
        'worklet';
        const wx = anchorWorld.x + e.translationX / camZ.value;
        const wy = anchorWorld.y + e.translationY / camZ.value;
        runOnJS(onDragEnd)(sourceId, wx, wy);
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success) runOnJS(onDragCancel)();
      });
    const tap = Gesture.Tap()
      .maxDuration(300)
      .maxDistance(8)
      .onEnd((_e, success) => {
        'worklet';
        if (success) runOnJS(onActivate)(sourceId);
      });
    return Gesture.Race(pan, tap);
  }, [sourceId, anchorWorld.x, anchorWorld.y, camZ, onActivate, onDragStart, onDragMove, onDragEnd, onDragCancel]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel="Conectar desde esta nota"
        accessibilityHint="Arrastra hasta otra nota o toca y luego elige una nota destino"
        accessibilityActions={[{ name: 'activate', label: 'Conectar' }]}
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
}

interface HintChipProps {
  label: string;
  actionLabel: string;
  onAction: () => void;
  bottomInset: number;
}

/** Aviso discreto y temporal para el modo conectar / mover. */
export function HintChip({ label, actionLabel, onAction, bottomInset }: HintChipProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View pointerEvents="box-none" style={[styles.hintWrap, { bottom: Math.max(bottomInset, 12) + 12 }]}>
      <View style={[styles.hintChip, { backgroundColor: c.surface, borderColor: c.divider }]} accessibilityLiveRegion="polite">
        <Text style={[theme.typography.metadata, { color: c.text, flexShrink: 1 }]}>{label}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          hitSlop={6}
          style={({ pressed }) => [styles.hintAction, { backgroundColor: pressed ? c.subtle : 'transparent' }]}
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
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  rowIcon: { width: 24, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 },
  handle: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 6 },
  hintWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 20, zIndex: 12 },
  hintChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 22,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 4,
    maxWidth: 520,
  },
  hintAction: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 16 },
});
