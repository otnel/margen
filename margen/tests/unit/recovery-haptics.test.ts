import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import * as haptics from '../../src/design/haptics';

let platformOS: string | null = null;
let androidSupported = true;
const calls: string[] = [];

const androidConstants = {
  Confirm: 'confirm',
  Reject: 'reject',
  Segment_Tick: 'segment-tick',
  Context_Click: 'context-click',
  Clock_Tick: 'clock-tick',
};

const hapticsModule = {
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  AndroidHaptics: androidConstants,
  selectionAsync: () => {
    calls.push('selectionAsync');
    return Promise.resolve();
  },
  impactAsync: (style: unknown) => {
    calls.push(`impactAsync:${String(style)}`);
    return Promise.resolve();
  },
  notificationAsync: (type: unknown) => {
    calls.push(`notificationAsync:${String(type)}`);
    return Promise.resolve();
  },
  performAndroidHapticsAsync: (type: unknown) => {
    calls.push(`android:${String(type)}`);
    return androidSupported ? Promise.resolve() : Promise.reject(new Error('no soportado'));
  },
};

mock.module('react-native', () => ({
  Platform: {
    get OS() {
      return platformOS;
    },
  },
}));

mock.module('expo-haptics', () => hapticsModule);

const fireAll = () => {
  haptics.selection();
  haptics.impactLight();
  haptics.impactMedium();
  haptics.success();
  haptics.warning();
  haptics.error();
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  platformOS = null;
  androidSupported = true;
  calls.length = 0;
  haptics.setHapticsEnabled(true);
});

afterEach(() => {
  haptics.setHapticsEnabled(true);
});

describe('haptics seguras', () => {
  test('expone la API discreta esperada', () => {
    for (const name of [
      'selection',
      'impactLight',
      'impactMedium',
      'success',
      'warning',
      'error',
      'setHapticsEnabled',
      'hapticsEnabled',
    ]) {
      expect(typeof (haptics as Record<string, unknown>)[name]).toBe('function');
    }
  });

  test('no lanza en entornos sin plataforma nativa', () => {
    platformOS = 'web';
    expect(haptics.hapticsEnabled()).toBe(true);
    expect(() => fireAll()).not.toThrow();
    expect(calls).toEqual([]);
  });

  test('en Android usa performAndroidHapticsAsync con las constantes del sistema', () => {
    platformOS = 'android';
    fireAll();
    expect(calls).toEqual([
      'android:segment-tick',
      'android:clock-tick',
      'android:context-click',
      'android:confirm',
      'android:reject',
      'android:reject',
    ]);
  });

  test('en iOS mantiene los generadores nativos', () => {
    platformOS = 'ios';
    fireAll();
    expect(calls).toEqual([
      'selectionAsync',
      'impactAsync:light',
      'impactAsync:medium',
      'notificationAsync:success',
      'notificationAsync:warning',
      'notificationAsync:error',
    ]);
  });

  test('en Android cae al generador clásico si la constante no está soportada', async () => {
    platformOS = 'android';
    androidSupported = false;
    haptics.selection();
    await flush();
    expect(calls).toEqual(['android:segment-tick', 'selectionAsync']);
  });

  test('setHapticsEnabled silencia y restaura sin lanzar', () => {
    platformOS = 'android';
    haptics.setHapticsEnabled(false);
    expect(haptics.hapticsEnabled()).toBe(false);
    expect(() => fireAll()).not.toThrow();
    expect(calls).toEqual([]);
    haptics.setHapticsEnabled(true);
    expect(haptics.hapticsEnabled()).toBe(true);
    haptics.selection();
    expect(calls).toEqual(['android:segment-tick']);
  });
});
