import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, type ErrorBoundaryProps as RouterErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useTheme } from '@/design/theme';
import { ToastProvider } from '@/components/Toast';
import { DialogProvider } from '@/components/Dialog';
import { ErrorRecoverySurface } from '@/components/ErrorBoundary';
import { initDatabase } from '@/infrastructure/db/database';
import { ensureDefaultWorkspace } from '@/infrastructure/db/repository';
import { ensureAppDirs } from '@/infrastructure/files/fileStore';

SplashScreen.preventAutoHideAsync().catch(() => {});

type BootStatus = 'loading' | 'ready' | 'error';

export default function RootLayout() {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const c = theme.colors;
  const [status, setStatus] = useState<BootStatus>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const mountedRef = useRef(true);
  const bootingRef = useRef(false);
  const bootAttemptRef = useRef(0);

  // Único intento de arranque, idempotente. `attempt` es el contador de
  // reintentos; un intento en curso ignora reintentos y los resultados
  // obsoletos no tocan el estado.
  useEffect(() => {
    mountedRef.current = true;
    if (bootingRef.current) {
      return () => {
        mountedRef.current = false;
      };
    }
    bootingRef.current = true;
    const current = bootAttemptRef.current + 1;
    bootAttemptRef.current = current;
    void (async () => {
      try {
        await initDatabase();
        ensureAppDirs();
        await ensureDefaultWorkspace();
        if (mountedRef.current && bootAttemptRef.current === current) {
          setError('');
          setStatus('ready');
        }
      } catch (e) {
        if (mountedRef.current && bootAttemptRef.current === current) {
          setError(e instanceof Error ? e.message : 'No se pudo abrir el almacenamiento local.');
          setStatus('error');
        }
      } finally {
        if (bootAttemptRef.current === current) bootingRef.current = false;
        SplashScreen.hideAsync().catch(() => {});
      }
    })();
    return () => {
      mountedRef.current = false;
    };
  }, [attempt]);

  const retryBoot = useCallback(() => {
    if (bootingRef.current) return;
    setError('');
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  if (status === 'loading') {
    return (
      <View
        style={[styles.center, { backgroundColor: c.canvas }]}
        accessibilityRole="progressbar"
        accessibilityLabel="Abriendo Margen"
      >
        <ActivityIndicator color={c.muted} />
      </View>
    );
  }

  if (status === 'error') {
    return (
      <ErrorRecoverySurface
        title="No se pudo abrir Margen"
        message="No se pudo abrir el almacenamiento local. Tus notas no se modificaron."
        detail={error || undefined}
        onRetry={retryBoot}
      />
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ToastProvider>
          <DialogProvider>
            <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: c.canvas },
                animation: reduceMotion ? 'none' : 'fade',
                animationDuration: 180,
              }}
            >
              <Stack.Screen name="index" options={{ animation: reduceMotion ? 'none' : 'fade' }} />
              {/* Swipe-back nativo habilitado; nota y boceto ya usan usePreventRemove solo con cambios pendientes. */}
              <Stack.Screen name="nota/[id]" options={{ animation: reduceMotion ? 'none' : 'fade' }} />
              <Stack.Screen name="boceto/[id]" options={{ animation: reduceMotion ? 'none' : 'fade' }} />
            </Stack>
          </DialogProvider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Convención de Expo Router: recuperación mínima sin destruir datos locales. */
export function ErrorBoundary({ error, retry }: RouterErrorBoundaryProps) {
  return <ErrorRecoverySurface detail={error?.message} onRetry={retry} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
