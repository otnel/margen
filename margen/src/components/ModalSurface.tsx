import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions,
  type LayoutChangeEvent, type StyleProp, type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';

export type ModalVariant = 'sheet' | 'dialog';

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
}

/**
 * Superficie modal propia: fondo atenuado y panel animados con Reanimated.
 * Compartida por hojas inferiores y diálogos centrados; sin sombras pesadas.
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
}: ModalSurfaceProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const isSheet = variant === 'sheet';
  const withHandle = showHandle ?? isSheet;
  const panelMaxWidth = maxWidth ?? (isSheet ? 560 : 400);
  const fallbackHeight = Math.max(320, Math.round(height * 0.5));

  const [mounted, setMounted] = useState(visible);
  const hasShown = useRef(visible);
  const hiddenNotified = useRef(false);
  const progress = useSharedValue(visible && reduceMotion ? 1 : 0);
  const dragY = useSharedValue(0);
  const panelHeight = useSharedValue(0);

  useEffect(() => {
    if (visible) {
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
        progress.value = withTiming(1, { duration: motion.transition, easing: Easing.out(Easing.cubic) });
      }
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(0, { duration: 160, easing: Easing.in(Easing.cubic) }, (finished) => {
      'worklet';
      if (finished) runOnJS(setMounted)(false);
    });
  }, [visible, mounted, reduceMotion, dragY, progress]);

  useEffect(() => {
    if (visible) {
      hasShown.current = true;
      hiddenNotified.current = false;
    } else if (!mounted && hasShown.current && !hiddenNotified.current) {
      hiddenNotified.current = true;
      onHidden?.();
    }
  }, [mounted, visible, onHidden]);

  const handleClose = useCallback(() => {
    if (dismissible) onClose();
  }, [dismissible, onClose]);

  const handleEscape = useCallback(() => {
    if (!dismissible) return;
    (onAccessibilityEscape ?? onClose)();
  }, [dismissible, onAccessibilityEscape, onClose]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    panelHeight.value = e.nativeEvent.layout.height;
  }, [panelHeight]);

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
        if (e.translationY > 96 || e.velocityY > 900) {
          runOnJS(onClose)();
        } else {
          dragY.value = withTiming(0, { duration: reduceMotion ? 0 : 160, easing: Easing.out(Easing.cubic) });
        }
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success) {
          dragY.value = withTiming(0, { duration: reduceMotion ? 0 : 160, easing: Easing.out(Easing.cubic) });
        }
      }),
    [isSheet, withHandle, dismissible, dragY, onClose, reduceMotion],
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
      transform: [{ translateY: (1 - p) * 14 }, { scale: 0.97 + p * 0.03 }],
    };
  });

  const headerNode = header ? (
    <View
      style={[
        styles.header,
        { borderBottomColor: c.divider, paddingTop: isSheet && withHandle ? 6 : 12 },
      ]}
    >
      {header}
    </View>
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

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.fill}>
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: c.backdrop }, backdropStyle]}
            />
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={dismissible ? onClose : undefined}
              accessible={false}
              importantForAccessibility="no"
            />
            {isSheet ? (
              <View
                pointerEvents="box-none"
                style={[styles.sheetRoot, { paddingLeft: insets.left, paddingRight: insets.right }]}
              >
                <Animated.View
                  testID={testID}
                  onLayout={handleLayout}
                  accessibilityRole="dialog"
                  role="dialog"
                  accessibilityViewIsModal
                  onAccessibilityEscape={handleEscape}
                  style={[
                    styles.sheetPanel,
                    sheetStyle,
                    {
                      backgroundColor: c.surface,
                      borderTopColor: c.divider,
                      paddingBottom: Math.max(insets.bottom, 12),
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
                    paddingTop: insets.top + 24,
                    paddingBottom: insets.bottom + 24,
                    paddingLeft: Math.max(20, insets.left),
                    paddingRight: Math.max(20, insets.right),
                  },
                ]}
              >
                <Animated.View
                  testID={testID}
                  accessibilityRole="dialog"
                  role="dialog"
                  accessibilityViewIsModal
                  onAccessibilityEscape={handleEscape}
                  style={[
                    styles.dialogPanel,
                    dialogStyle,
                    { backgroundColor: c.surface, borderColor: c.divider, maxWidth: panelMaxWidth },
                  ]}
                >
                  {body}
                </Animated.View>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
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
  handleArea: { alignItems: 'center', paddingTop: 10, paddingBottom: 6, minHeight: 32 },
  handle: { width: 36, height: 4, borderRadius: radius.full, opacity: 0.35 },
  dialogRoot: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  dialogPanel: {
    width: '100%',
    maxHeight: '100%',
    borderRadius: radius.sheet,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 20,
    paddingRight: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 12 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
