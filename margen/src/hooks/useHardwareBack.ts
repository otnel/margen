import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';

export type HardwareBackHandler = () => boolean;

/**
 * Intercepta el botón/gesto físico de atrás solo en Android y mientras la
 * pantalla está enfocada. El handler devuelve `true` si consumió el evento;
 * `false` deja que el sistema continúe (salir o volver).
 */
export function useHardwareBack(handler: HardwareBackHandler, enabled = true): void {
  const onBackPress = useCallback((): boolean => {
    if (!enabled || Platform.OS !== 'android') return false;
    try {
      return handler() === true;
    } catch {
      return false;
    }
  }, [enabled, handler]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled || Platform.OS !== 'android') return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => subscription.remove();
    }, [enabled, onBackPress]),
  );
}
