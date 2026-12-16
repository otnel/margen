import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { controlPressedOpacity } from '@/design/tokens';
import { useTheme } from '@/design/theme';

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
}

interface ToastContextValue {
  showToast: (message: string, options?: ToastOptions) => void;
}

interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

const DEFAULT_DURATION = 3600;
const FADE_IN = 140;
const FADE_OUT = 140;

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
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
    Animated.timing(opacity, { toValue: 0, duration: FADE_OUT, useNativeDriver: true }).start(({ finished }) => {
      if (finished && activeId.current === id) {
        setToast((current) => (current && current.id === id ? null : current));
      }
    });
  }, [clearTimer, opacity]);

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
    setToast({ id, message, actionLabel: options?.actionLabel, onAction: options?.onAction });
    AccessibilityInfo.announceForAccessibility(
      options?.actionLabel ? `${message}. ${options.actionLabel}` : message,
    );
    opacity.stopAnimation();
    Animated.timing(opacity, { toValue: 1, duration: FADE_IN, useNativeDriver: true }).start();
    schedule(Math.max(800, options?.duration ?? DEFAULT_DURATION));
  }, [clearTimer, opacity, schedule]);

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
          style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 78 }]}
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
                onPress={runAction}
                onPressIn={pauseTimer}
                onPressOut={resumeTimer}
                testID="toast-action"
                style={({ pressed }) => [styles.action, pressed && { opacity: controlPressedOpacity }]}
              >
                <Text
                  numberOfLines={1}
                  style={[theme.typography.label, { color: theme.colors.canvas, fontWeight: '700' }]}
                >
                  {toast.actionLabel}
                </Text>
              </Pressable>
            ) : null}
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  toast: {
    borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, maxWidth: 420,
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  toastWithAction: { paddingVertical: 0, paddingLeft: 16, paddingRight: 6, minHeight: 48 },
  action: {
    minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
});
