import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  motionCurves,
  motionDurations,
  radius,
  reducedMotionDuration,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { focusRingStyle, useFocusRing, withAlpha } from './interaction';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
  /** Distancia sobre el borde inferior seguro (por defecto 78). */
  offset?: number;
}

interface ToastContextValue {
  showToast: (message: string, options?: ToastOptions) => void;
}

interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  offset?: number;
}

const DEFAULT_DURATION = 3600;
/** Con acción (p. ej. «Deshacer») el aviso permanece al menos 10 s (WCAG 2.2.1). */
const ACTION_DURATION = 10000;
const DEFAULT_OFFSET = 78;

const FADE_DURATION = motionDurations.feedback;
const FADE_CURVE = motionCurves.feedback;
const FADE_EASING = Easing.bezier(FADE_CURVE[0], FADE_CURVE[1], FADE_CURVE[2], FADE_CURVE[3]);

/** Fundido del toast con la curva/duración M3 de feedback; Reduce Motion usa 1 ms. */
function fadeTiming(toValue: number, reduceMotion: boolean) {
  return {
    toValue,
    duration: reduceMotion ? reducedMotionDuration : FADE_DURATION,
    easing: FADE_EASING,
    useNativeDriver: true,
  };
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

interface ToastActionProps {
  label: string;
  onPress: () => void;
  onPressIn: () => void;
  onPressOut: () => void;
}

function ToastAction({ label, onPress, onPressIn, onPressOut }: ToastActionProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { focused, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onFocus={onFocus}
      onBlur={onBlur}
      testID="toast-action"
      android_ripple={{ color: withAlpha(theme.colors.canvas, 0.16) }}
      style={({ pressed }) => [
        styles.action,
        pressed ? { backgroundColor: withAlpha(theme.colors.canvas, 0.14) } : null,
        pressed && !reduceMotion ? { transform: [{ scale: 0.96 }] } : null,
        focusRingStyle(theme.colors.accent, focused, 0),
      ]}
    >
      <Text
        numberOfLines={2}
        style={[theme.typography.label, { color: theme.colors.canvas, fontWeight: '700' }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(0);
  const remaining = useRef(0);
  const paused = useRef(false);
  const activeId = useRef(0);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    const id = activeId.current;
    Animated.timing(opacity, fadeTiming(0, reduceMotion)).start(({ finished }) => {
      if (finished && activeId.current === id) {
        setToast((current) => (current && current.id === id ? null : current));
      }
    });
  }, [clearTimer, opacity, reduceMotion]);

  const schedule = useCallback((delay: number) => {
    clearTimer();
    remaining.current = delay;
    startedAt.current = Date.now();
    paused.current = false;
    timer.current = setTimeout(() => {
      timer.current = null;
      dismiss();
    }, delay);
  }, [clearTimer, dismiss]);

  const showToast = useCallback((message: string, options?: ToastOptions) => {
    const id = ++activeId.current;
    clearTimer();
    setToast({
      id,
      message,
      actionLabel: options?.actionLabel,
      onAction: options?.onAction,
      offset: options?.offset,
    });
    AccessibilityInfo.announceForAccessibility(
      options?.actionLabel ? `${message}. ${options.actionLabel}` : message,
    );
    opacity.stopAnimation();
    Animated.timing(opacity, fadeTiming(1, reduceMotion)).start();
    const defaultDuration = options?.actionLabel ? ACTION_DURATION : DEFAULT_DURATION;
    schedule(Math.max(800, options?.duration ?? defaultDuration));
  }, [clearTimer, opacity, reduceMotion, schedule]);

  const pauseTimer = useCallback(() => {
    if (paused.current) return;
    paused.current = true;
    clearTimer();
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
  }, [clearTimer]);

  const resumeTimer = useCallback(() => {
    if (!paused.current) return;
    paused.current = false;
    if (remaining.current <= 0) {
      dismiss();
      return;
    }
    startedAt.current = Date.now();
    clearTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      dismiss();
    }, remaining.current);
  }, [clearTimer, dismiss]);

  const runAction = useCallback(() => {
    const action = toast?.onAction;
    paused.current = false;
    dismiss();
    action?.();
  }, [toast, dismiss]);

  useEffect(() => () => {
    clearTimer();
  }, [clearTimer]);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <View
          pointerEvents="box-none"
          style={[styles.wrap, { bottom: Math.max(insets.bottom, spacing.md) + (toast.offset ?? DEFAULT_OFFSET) }]}
        >
          <Animated.View
            pointerEvents="box-none"
            style={[
              styles.toast,
              toast.actionLabel ? styles.toastWithAction : null,
              { backgroundColor: theme.colors.text, opacity },
            ]}
          >
            <Text
              accessibilityLiveRegion="polite"
              style={[
                theme.typography.label,
                {
                  color: theme.colors.canvas,
                  flexShrink: 1,
                  textAlign: toast.actionLabel ? 'left' : 'center',
                },
              ]}
            >
              {toast.message}
            </Text>
            {toast.actionLabel ? (
              <ToastAction
                label={toast.actionLabel}
                onPress={runAction}
                onPressIn={pauseTimer}
                onPressOut={resumeTimer}
              />
            ) : null}
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center' },
  toast: {
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  toastWithAction: {
    paddingVertical: 0,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    minHeight: minimumTarget,
  },
  action: {
    minHeight: minimumTarget,
    minWidth: minimumTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
