import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '../..');

type PluginConfig = Record<string, unknown>;
type PluginEntry = string | [string, PluginConfig];

interface AppConfig {
  expo: {
    android: {
      predictiveBackGestureEnabled?: boolean;
      allowBackup?: boolean;
      softwareKeyboardLayoutMode?: string;
      blockedPermissions?: string[];
    };
    plugins: PluginEntry[];
  };
}

const config = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8')) as AppConfig;

function plugin(name: string): [string, PluginConfig] | undefined {
  return config.expo.plugins.find(
    (entry): entry is [string, PluginConfig] => Array.isArray(entry) && entry[0] === name,
  );
}

describe('configuración Expo (app.json)', () => {
  test('es JSON válido con configuración expo', () => {
    expect(config.expo).toBeDefined();
    expect(Array.isArray(config.expo.plugins)).toBe(true);
  });

  test('splash-screen usa objeto de configuración claro/oscuro con asset existente', () => {
    const entry = plugin('expo-splash-screen');
    expect(entry).toBeDefined();
    expect(entry?.[1]).toEqual({
      image: './assets/splash-icon.png',
      imageWidth: 160,
      resizeMode: 'contain',
      backgroundColor: '#FFFFFF',
      dark: {
        image: './assets/splash-icon-dark.png',
        backgroundColor: '#101010',
      },
    });
    expect(existsSync(resolve(root, 'assets/splash-icon.png'))).toBe(true);
    expect(existsSync(resolve(root, 'assets/splash-icon-dark.png'))).toBe(true);
  });

  test('Android activa predictive back, resize de teclado y desactiva backup', () => {
    const android = config.expo.android;
    expect(android.predictiveBackGestureEnabled).toBe(true);
    expect(android.allowBackup).toBe(false);
    expect(android.softwareKeyboardLayoutMode).toBe('resize');
  });

  test('Android bloquea permisos no usados', () => {
    expect(config.expo.android.blockedPermissions).toEqual([
      'android.permission.RECORD_AUDIO',
      'android.permission.CAMERA',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ]);
  });

  test('image-picker conserva permiso de fotos y bloquea cámara y micrófono', () => {
    const entry = plugin('expo-image-picker');
    expect(entry).toBeDefined();
    const options = entry?.[1];
    expect(typeof options?.photosPermission).toBe('string');
    expect((options?.photosPermission as string).length).toBeGreaterThan(0);
    expect(options?.cameraPermission).toBe(false);
    expect(options?.microphonePermission).toBe(false);
  });
});
