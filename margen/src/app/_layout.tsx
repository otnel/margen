import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useTheme } from '@/design/theme';
import { ToastProvider } from '@/components/Toast';
import { initDatabase } from '@/infrastructure/db/database';
import { ensureDefaultWorkspace } from '@/infrastructure/db/repository';
import { ensureAppDirs } from '@/infrastructure/files/fileStore';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const c = theme.colors;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  const boot = useCallback(async () => {
    setError('');
    try {
      await initDatabase();
      ensureAppDirs();
      await ensureDefaultWorkspace();
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir el almacenamiento local.');
      setStatus('error');
    } finally {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await initDatabase();
        ensureAppDirs();
        await ensureDefaultWorkspace();
        if (active) setStatus('ready');
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : 'No se pudo abrir el almacenamiento local.');
          setStatus('error');
        }
      } finally {
        SplashScreen.hideAsync().catch(() => {});
      }
    })();
    return () => { active = false; };
  }, []);

  const retryBoot = useCallback(() => {
    setStatus('loading');
    void boot();
  }, [boot]);

  if (status === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: c.canvas }]}>
        <ActivityIndicator color={c.muted} />
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={[styles.center, { backgroundColor: c.canvas, padding: 24 }]}>
        <Text style={[theme.typography.noteHeading, { color: c.text, textAlign: 'center', marginBottom: 8 }]}>No se pudo abrir Margen</Text>
        <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: 20 }]}>{error}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={retryBoot}
          style={({ pressed }) => [styles.retry, { backgroundColor: pressed ? c.subtle : c.accent }]}
        >
          <Text style={[theme.typography.label, { color: c.onAccent }]}>Reintentar</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ToastProvider>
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
            {/* Use the explicit exit action until native swipe-back can await durable save. */}
            <Stack.Screen name="nota/[id]" options={{ animation: reduceMotion ? 'none' : 'fade', gestureEnabled: false }} />
            <Stack.Screen name="boceto/[id]" options={{ animation: reduceMotion ? 'none' : 'fade', gestureEnabled: false }} />
          </Stack>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  retry: { minHeight: 44, paddingHorizontal: 20, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
