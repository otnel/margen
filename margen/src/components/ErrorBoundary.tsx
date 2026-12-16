import React, { Component, useCallback, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  controlPressedOpacity,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { focusRingStyle, useFocusRing, withAlpha } from './interaction';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export interface ErrorRecoverySurfaceProps {
  title?: string;
  message?: string;
  detail?: string | null;
  /** Reintento seguro: nunca debe borrar datos locales. */
  onRetry: () => void | Promise<void>;
}

/**
 * Superficie mínima de recuperación. No depende de safe-area ni de
 * proveedores del layout raíz para poder renderizar si el shell falla.
 */
export function ErrorRecoverySurface({
  title = 'Algo salió mal',
  message = 'Tus notas siguen guardadas en este dispositivo.',
  detail,
  onRetry,
}: ErrorRecoverySurfaceProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const [retrying, setRetrying] = useState(false);
  const busyRef = useRef(false);

  const handleRetry = useCallback(() => {
    if (busyRef.current) return;
    busyRef.current = true;
    setRetrying(true);
    void (async () => {
      try {
        await onRetry();
      } catch {
        // El error ya se muestra en esta superficie; permitir otro intento.
      } finally {
        busyRef.current = false;
        setRetrying(false);
      }
    })();
  }, [onRetry]);

  return (
    <View style={[styles.screen, { backgroundColor: c.canvas }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.column} accessibilityLiveRegion="polite">
          <View style={[styles.rule, { backgroundColor: c.accent }]} />
          <Text
            accessibilityRole="header"
            style={[theme.typography.noteHeading, { color: c.text, textAlign: 'center' }]}
          >
            {title}
          </Text>
          <Text
            style={[
              theme.typography.noteBody,
              { color: c.muted, textAlign: 'center', marginTop: spacing.sm },
            ]}
          >
            {message}
          </Text>
          {detail ? (
            <Text
              numberOfLines={4}
              selectable
              style={[
                theme.typography.metadata,
                { color: c.muted, textAlign: 'center', marginTop: spacing.md },
              ]}
            >
              {detail}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reintentar"
            accessibilityState={{ disabled: retrying, busy: retrying }}
            disabled={retrying}
            onPress={handleRetry}
            onFocus={onFocus}
            onBlur={onBlur}
            android_ripple={{
              color: withAlpha(c.onAccent, theme.scheme === 'dark' ? 0.16 : 0.28),
            }}
            style={({ pressed }) => [
              styles.retry,
              { minHeight: minimumTarget, backgroundColor: c.accent },
              pressed && !retrying ? { opacity: controlPressedOpacity, transform: [{ scale: 0.98 }] } : null,
              focusRingStyle(c.accent, focused),
            ]}
          >
            {retrying ? (
              <ActivityIndicator size="small" color={c.onAccent} />
            ) : null}
            <Text style={[theme.typography.label, { color: c.onAccent }]}>
              {retrying ? 'Reintentando…' : 'Reintentar'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

export interface ErrorBoundaryFallbackProps {
  error: Error;
  reset: () => void;
}

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** Se ejecuta antes de limpiar el error; no debe borrar almacenamiento. */
  onReset?: () => void | Promise<void>;
  fallback?: (props: ErrorBoundaryFallbackProps) => ReactNode;
  title?: string;
  message?: string;
  showDetail?: boolean;
}

interface ErrorBoundaryState {
  error: Error | null;
  resetKey: number;
}

/** Barrera genérica: captura errores de render y reintenta sin tocar datos locales. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, resetKey: 0 };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Margen: error de render capturado.', error, info.componentStack);
  }

  reset = (): void => {
    this.setState((prev) => ({ error: null, resetKey: prev.resetKey + 1 }));
  };

  handleRetry = async (): Promise<void> => {
    try {
      await this.props.onReset?.();
    } catch {
      // Reintentar nunca debe dejar la pantalla bloqueada ni modificar datos.
    }
    this.reset();
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) {
      // La key fuerza un árbol nuevo tras un fallo de render.
      return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
    }
    if (this.props.fallback) {
      return this.props.fallback({
        error,
        reset: () => {
          void this.handleRetry();
        },
      });
    }
    return (
      <ErrorRecoverySurface
        title={this.props.title}
        message={this.props.message}
        detail={this.props.showDetail === false ? undefined : error.message}
        onRetry={this.handleRetry}
      />
    );
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.section,
  },
  column: { alignItems: 'center', width: '100%', maxWidth: 360 },
  rule: { width: spacing.xl, height: 2, borderRadius: radius.full, marginBottom: spacing.lg },
  retry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.control,
    marginTop: spacing.xl,
    overflow: 'hidden',
  },
});
