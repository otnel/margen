import { afterEach, describe, expect, test } from 'bun:test';
import * as haptics from '../../src/design/haptics';

afterEach(() => {
  haptics.setHapticsEnabled(true);
});

describe('haptics seguras', () => {
  test('expone la API discreta esperada', () => {
    for (const name of ['selection', 'impactLight', 'impactMedium', 'success', 'warning', 'error', 'setHapticsEnabled']) {
      expect(typeof (haptics as Record<string, unknown>)[name]).toBe('function');
    }
  });

  test('no lanza en entornos sin módulo nativo', () => {
    expect(haptics.hapticsEnabled()).toBe(true);
    expect(() => {
      haptics.selection();
      haptics.impactLight();
      haptics.impactMedium();
      haptics.success();
      haptics.warning();
      haptics.error();
    }).not.toThrow();
  });

  test('setHapticsEnabled silencia y restaura sin lanzar', () => {
    haptics.setHapticsEnabled(false);
    expect(haptics.hapticsEnabled()).toBe(false);
    expect(() => {
      haptics.selection();
      haptics.impactLight();
      haptics.impactMedium();
      haptics.success();
      haptics.warning();
      haptics.error();
    }).not.toThrow();
    haptics.setHapticsEnabled(true);
    expect(haptics.hapticsEnabled()).toBe(true);
  });
});
