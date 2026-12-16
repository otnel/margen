import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { motionTiming, timingConfig, timingConfigFor } from '@/design/motion';
import { motion, motionCurves, motionDurations, radius, spacing, touchTarget } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import {
  createSurfaceId,
  registerSurface,
  unregisterSurface,
  useDialogHost,
  useIsTopSurface,
} from './dialogHost';

export type ModalVariant = 'sheet' | 'dialog';

const SUPPORTED_ORIENTATIONS: readonly (
  | 'portrait'
  | 'portrait-upside-down'
  | 'landscape'
  | 'landscape-left'
  | 'landscape-right'
)[] = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'];

export interface ModalSurfaceProps {
  visible: boolean;
  onClose: () => void;
  variant?: ModalVariant;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  testID?: string;
  /** Desactiva cierre por fondo, Escape y arrastre (p. ej. mientras hay una operación en curso). */
  dismissible?: boolean;
  showHandle?: boolean;
  maxWidth?: number;
  contentStyle?: StyleProp<ViewStyle>;
  footerStyle?: StyleProp<ViewStyle>;
  onAccessibilityEscape?: () => void;
  /** Se llama cuando termina la transición de salida y la superficie queda oculta. */
  onHidden?: () => void;
  /** Nombre accesible del diálogo; Sheet/CenteredModal/ConfirmDialog pasan su título. */
  accessibilityLabel?: string;
  /**
   * Renderiza la superficie dentro del árbol actual, sin `Modal` nativo, para
   * diálogos abiertos sobre una hoja/ModalSurface ya presentada.
   */
  embedded?: boolean;
  /** Control al que devolver el foco de accesibilidad al cerrar (opcional). */
  restoreFocusRef?: React.RefObject<React.ComponentRef<typeof View> | null>;
  /**
   * Registra esta superficie como anfitriona de diálogos anidados. El diálogo
   * raíz de DialogProvider lo desactiva para no anidarse en sí mismo.
   */
  hostsDialogs?: boolean;
}

/**
 * Superficie modal propia: fondo atenuado y panel animados con Reanimated.
 * Compartida por hojas inferiores y diálogos centrados; sin sombras pesadas.
 * Cuando otro diálogo se abre encima (p. ej. confirmación desde una hoja), se
 * renderiza dentro de esta superficie en vez de crear un segundo Modal nativo.
 */
export function ModalSurface({
  visible,
  onClose,
  variant = 'dialog',
  header,
  footer,
  children,
  scroll = true,
  testID,
  dismissible = true,
  showHandle,
  maxWidth,
  contentStyle,
  footerStyle,
  onAccessibilityEscape,
  onHidden,
  accessibilityLabel,
  embedded = false,
  restoreFocusRef,
  hostsDialogs = true,
}: ModalSurfaceProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const isSheet = variant === 'sheet';
  const withHandle = showHandle ?? isSheet;
  const panelMaxWidth = maxWidth ?? theme.layout.sheetMaxWidth;
  const fallbackHeight = Math.max(320, Math.round(height * 0.5));

  const [surfaceId] = useState(createSurfaceId);
  const isTop = useIsTopSurface(surfaceId);
  const host = useDialogHost();
  const onHostBack = host.onBack;
  const canHostDialogs = !embedded && hostsDialogs;
  const hostsDialog = canHostDialogs && isTop && host.node != null;
  const hostNode = hostsDialog ? host.node : null;

  const [mounted, setMounted] = useState(visible);
  const hasShown = useRef(visible);
  const hiddenNotified = useRef(false);
  const panelRef = useRef<React.ComponentRef<typeof Animated.View>>(null);
  const webFocusRef = useRef<{ focus?: () => void } | null>(null);
  const visibleRef = useRef(visible);
  const dragResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progress = useSharedValue(visible && reduceMotion ? 1 : 0);
  const dragY = useSharedValue(0);
  const panelHeight = useSharedValue(0);

  useLayoutEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  // Layout effect: la superficie queda registrada antes de pintar, de modo que
  // un diálogo abierto en el mismo tick ya encuentre anfitrión. Solo se registra
  // mientras está visible: durante la animación de salida (120 ms) sigue montada,
  // pero un diálogo nuevo no debe incrustarse en una hoja que se está cerrando.
  useLayoutEffect(() => {
    if (!canHostDialogs || !mounted || !visible) return;
    registerSurface(surfaceId);
    return () => unregisterSurface(surfaceId);
  }, [canHostDialogs, mounted, visible, surfaceId]);

  useEffect(() => () => {
    if (dragResetTimer.current) clearTimeout(dragResetTimer.current);
  }, []);

  useEffect(() => {
    if (visible) {
      if (dragResetTimer.current) {
        clearTimeout(dragResetTimer.current);
        dragResetTimer.current = null;
      }
      if (!mounted) {
        if (reduceMotion) progress.value = 1;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- keep the modal mounted while its enter animation runs
        setMounted(true);
        return;
      }
      dragY.value = 0;
      if (reduceMotion) {
        progress.value = 1;
      } else {
        progress.value = withTiming(1, timingConfig('transition'));
      }
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(
      0,
      timingConfigFor(motionDurations.feedback, motionCurves.standardAccelerate),
      (finished) => {
        'worklet';
        if (finished) runOnJS(setMounted)(false);
      },
    );
  }, [visible, mounted, reduceMotion, dragY, progress]);

  // Guarda (web) el control que tenía el foco al abrir para devolvérselo al cerrar.
  useEffect(() => {
    if (!visible) return;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const active = document.activeElement;
      webFocusRef.current = active && typeof (active as { focus?: unknown }).focus === 'function'
        ? (active as { focus?: () => void })
        : null;
    }
  }, [visible]);

  // Foco inicial de accesibilidad en el panel (lector de pantalla) al abrir.
  useEffect(() => {
    if (!visible || !mounted) return;
    const delay = reduceMotion ? 60 : motion.transition + 60;
    const timer = setTimeout(() => {
      const node = panelRef.current;
      if (!node) return;
      try {
        const tag = findNodeHandle(node);
        if (tag != null) AccessibilityInfo.setAccessibilityFocus(tag);
      } catch {
        // Algunas plataformas no exponen foco programático de accesibilidad.
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [visible, mounted, reduceMotion]);

  // Al cerrarse un diálogo anidado, devuelve el foco de lector de pantalla a la superficie anfitriona.
  const hadHostDialog = useRef(false);
  useEffect(() => {
    const wasHosting = hadHostDialog.current;
    hadHostDialog.current = hostsDialog;
    if (!wasHosting || hostsDialog || !visible || !mounted) return;
    const timer = setTimeout(() => {
      const node = panelRef.current;
      if (!node) return;
      try {
        const tag = findNodeHandle(node);
        if (tag != null) AccessibilityInfo.setAccessibilityFocus(tag);
      } catch {
        // Foco programático no disponible en esta plataforma.
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [hostsDialog, visible, mounted]);

  const restoreFocus = useCallback(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const target = webFocusRef.current;
      webFocusRef.current = null;
      try {
        target?.focus?.();
      } catch {
        // Ignora si el control ya no existe.
      }
      return;
    }
    const target = restoreFocusRef?.current;
    if (!target) return;
    try {
      const tag = findNodeHandle(target);
      if (tag != null) AccessibilityInfo.setAccessibilityFocus(tag);
    } catch {
      // La restauración de foco es best-effort.
    }
  }, [restoreFocusRef]);

  useEffect(() => {
    if (visible) {
      hasShown.current = true;
      hiddenNotified.current = false;
    } else if (!mounted && hasShown.current && !hiddenNotified.current) {
      hiddenNotified.current = true;
      restoreFocus();
      onHidden?.();
    }
  }, [mounted, visible, onHidden, restoreFocus]);

  const handleClose = useCallback(() => {
    if (dismissible) onClose();
  }, [dismissible, onClose]);

  const handleModalRequestClose = useCallback(() => {
    if (hostsDialog && onHostBack) {
      onHostBack();
      return;
    }
    handleClose();
  }, [hostsDialog, onHostBack, handleClose]);

  const handleEscape = useCallback(() => {
    if (hostsDialog) {
      onHostBack?.();
      return;
    }
    if (!dismissible) return;
    (onAccessibilityEscape ?? onClose)();
  }, [hostsDialog, onHostBack, dismissible, onAccessibilityEscape, onClose]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    panelHeight.value = e.nativeEvent.layout.height;
  }, [panelHeight]);

  // Si el gesto de arrastre pide cerrar pero el padre no oculta la superficie
  // (por ejemplo, `onClose` es un no-op porque hay una operación en curso),
  // devuelve `dragY` a 0 con animación para que la hoja no quede fuera de pantalla.
  const handleDragDismiss = useCallback(() => {
    onClose();
    if (dragResetTimer.current) clearTimeout(dragResetTimer.current);
    dragResetTimer.current = setTimeout(() => {
      dragResetTimer.current = null;
      if (!visibleRef.current) return;
      dragY.value = motionTiming(0, {
        duration: motionDurations.feedback,
        curve: motionCurves.standard,
        reduceMotion,
      });
    }, 0);
  }, [onClose, dragY, reduceMotion]);

  const panGesture = useMemo(
    () => Gesture.Pan()
      .enabled(isSheet && withHandle && dismissible)
      .minDistance(6)
      .onUpdate((e) => {
        'worklet';
        dragY.value = Math.max(0, e.translationY);
      })
      .onEnd((e, success) => {
        'worklet';
        if (!success) return;
        if (dismissible && (e.translationY > 96 || e.velocityY > 900)) {
          runOnJS(handleDragDismiss)();
          return;
        }
        dragY.value = motionTiming(0, {
          duration: motionDurations.feedback,
          curve: motionCurves.standard,
          reduceMotion,
        });
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success) {
          dragY.value = motionTiming(0, {
            duration: motionDurations.feedback,
            curve: motionCurves.standard,
            reduceMotion,
          });
        }
      }),
    [isSheet, withHandle, dismissible, dragY, handleDragDismiss, reduceMotion],
  );

  const backdropStyle = useAnimatedStyle(() => {
    const h = panelHeight.value > 0 ? panelHeight.value : fallbackHeight;
    const dragFade = isSheet ? Math.max(0.25, 1 - dragY.value / Math.max(240, h)) : 1;
    return { opacity: progress.value * dragFade };
  });

  const sheetStyle = useAnimatedStyle(() => {
    const h = panelHeight.value > 0 ? panelHeight.value : fallbackHeight;
    return { transform: [{ translateY: (1 - progress.value) * h + dragY.value }] };
  });

  const dialogStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * spacing.lg }, { scale: 0.97 + p * 0.03 }],
    };
  });

  const headerNode = header ? (
    <View style={[styles.header, { borderBottomColor: c.divider }]}>{header}</View>
  ) : null;

  const body = (
    <>
      {headerNode}
      {scroll ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, styles.content, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { borderTopColor: c.divider }, footerStyle]}>{footer}</View>
      ) : null}
    </>
  );

  const darkBoundary = theme.scheme === 'dark';
  // Mientras un diálogo se pinta encima, el panel anfitrión cede la elevación
  // para que el scrim y el diálogo queden por delante en Android.
  const androidElevation = Platform.OS === 'android' && !hostsDialog
    ? { elevation: darkBoundary ? 8 : 4 }
    : null;
  const panelAccessibility = {
    role: 'dialog' as const,
    accessibilityViewIsModal: true,
    accessibilityLabel,
    onAccessibilityEscape: handleEscape,
    // Oculta la superficie anfitriona del árbol accesible mientras un diálogo se pinta encima.
    accessibilityElementsHidden: hostsDialog,
    importantForAccessibility: hostsDialog ? ('no-hide-descendants' as const) : ('auto' as const),
  };

  // En tema claro, una hoja usa scrimSoft (velo claro) y necesita iconos oscuros;
  // el diálogo (scrimStrong) y el tema oscuro mantienen iconos claros.
  const statusBarStyle = variant === 'dialog' || theme.scheme === 'dark' ? 'light' : 'dark';

  const layer = (
    <>
      {mounted ? <StatusBar style={statusBarStyle} /> : null}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: isSheet ? c.scrimSoft : c.scrimStrong },
          backdropStyle,
        ]}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={dismissible ? onClose : undefined}
        accessible={false}
        focusable={false}
        importantForAccessibility="no"
      />
      {isSheet ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.sheetRoot,
            { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
          ]}
        >
          <Animated.View
            ref={panelRef}
            testID={testID}
            onLayout={handleLayout}
            {...panelAccessibility}
            style={[
              styles.sheetPanel,
              sheetStyle,
              androidElevation,
              {
                backgroundColor: c.surface,
                borderTopColor: darkBoundary ? c.controlBorder : c.divider,
                paddingBottom: Math.max(insets.bottom, spacing.md),
                maxWidth: panelMaxWidth,
              },
            ]}
          >
            {withHandle ? (
              <GestureDetector gesture={panGesture}>
                <View
                  style={styles.handleArea}
                  accessible={false}
                  importantForAccessibility="no"
                >
                  <View style={[styles.handle, { backgroundColor: c.controlBorder }]} />
                </View>
              </GestureDetector>
            ) : null}
            {body}
          </Animated.View>
        </View>
      ) : (
        <View
          pointerEvents="box-none"
          style={[
            styles.dialogRoot,
            {
              paddingTop: insets.top + spacing.xl,
              paddingBottom: insets.bottom + spacing.xl,
              paddingLeft: Math.max(spacing.xl, insets.left),
              paddingRight: Math.max(spacing.xl, insets.right),
            },
          ]}
        >
          <Animated.View
            ref={panelRef}
            testID={testID}
            {...panelAccessibility}
            style={[
              styles.dialogPanel,
              dialogStyle,
              androidElevation,
              {
                backgroundColor: c.surface,
                borderColor: darkBoundary ? c.controlBorder : c.divider,
                maxWidth: panelMaxWidth,
              },
            ]}
          >
            {body}
          </Animated.View>
        </View>
      )}
      {hostNode}
    </>
  );

  // En Android, el teclado dentro de un Modal nativo ya lo compensa la ventana
  // (adjustResize / edge-to-edge); no aplicar `height` aquí evita el doble ajuste.
  const keyboardAvoidBehavior = Platform.OS === 'ios' ? 'padding' : undefined;

  if (embedded) {
    if (!mounted) return null;
    return (
      <View style={styles.embeddedRoot}>
        <KeyboardAvoidingView style={styles.fill} behavior={keyboardAvoidBehavior}>
          <View style={styles.fill}>{layer}</View>
        </KeyboardAvoidingView>
      </View>
    );
  }

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={handleModalRequestClose}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={SUPPORTED_ORIENTATIONS}
    >
      <GestureHandlerRootView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={keyboardAvoidBehavior}>
          <View style={styles.fill}>{layer}</View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  embeddedRoot: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheetPanel: {
    width: '100%',
    maxHeight: '88%',
    minHeight: 180,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  handleArea: { alignItems: 'center', justifyContent: 'center', minHeight: touchTarget },
  handle: { width: 40, height: spacing.xs, borderRadius: radius.full, opacity: 0.35 },
  dialogRoot: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  dialogPanel: {
    width: '100%',
    maxHeight: '100%',
    borderRadius: radius.sheet,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingLeft: spacing.xl,
    paddingRight: spacing.sm,
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
