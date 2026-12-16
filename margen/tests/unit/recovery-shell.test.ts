import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '../..');
const read = (relative: string) => readFileSync(resolve(root, relative), 'utf8');

describe('shell y recuperación', () => {
  test('el layout tiene un único arranque idempotente y oculta el splash en finally', () => {
    const layout = read('src/app/_layout.tsx');
    expect(layout.match(/initDatabase\(\)/g)?.length).toBe(1);
    expect(layout.match(/ensureDefaultWorkspace\(\)/g)?.length).toBe(1);
    expect(layout.match(/ensureAppDirs\(\)/g)?.length).toBe(1);
    expect(layout).toMatch(/finally\s*\{[\s\S]*?SplashScreen\.hideAsync\(\)/);
    expect(layout).toContain('mountedRef');
    expect(layout).toContain('bootAttemptRef');
    expect(layout).toContain('bootingRef');
  });

  test('exporta ErrorBoundary, documenta usePreventRemove vigente y deja el swipe-back nativo habilitado', () => {
    const layout = read('src/app/_layout.tsx');
    expect(layout).toMatch(/export function ErrorBoundary\b/);
    expect(layout).not.toContain('gestureEnabled');
    expect(layout).toContain('animationDuration: 180');
    expect(layout).toContain('reduceMotion');
    expect(layout).toContain('usePreventRemove');
    expect(layout).not.toContain('usarán usePreventRemove');
  });

  test('ErrorBoundary genérico muestra recuperación mínima sin tocar almacenamiento', () => {
    const source = read('src/components/ErrorBoundary.tsx');
    expect(source).toContain('getDerivedStateFromError');
    expect(source).toContain('Algo salió mal');
    expect(source).toContain('Tus notas siguen guardadas');
    expect(source).toContain('Reintentar');
    expect(source).not.toContain('@/infrastructure');
    expect(source).not.toMatch(/\b(DELETE|DROP|unlink|rmSync)\b/);
  });

  test('useHardwareBack es solo Android, consciente del foco y respeta enabled', () => {
    const source = read('src/hooks/useHardwareBack.ts');
    expect(source).toMatch(/export function useHardwareBack\(/);
    expect(source).toContain('useFocusEffect');
    expect(source).toContain("Platform.OS !== 'android'");
    expect(source).toContain('BackHandler.addEventListener');
    expect(source).toContain('enabled = true');
  });
});
