import { describe, expect, test } from 'bun:test';
import { controlPressedOpacity, darkColors, lightColors, touchTarget, touchTargetAndroid } from '../../src/design/tokens';

function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function luminance(values: number[]): number {
  const linear = values.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function ratio(a: number[], b: number[]): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function blend(fg: number[], bg: number[]): number[] {
  return fg.map((v, i) => v * controlPressedOpacity + bg[i] * (1 - controlPressedOpacity));
}

describe('design tokens', () => {
  for (const [name, c] of [['light', lightColors], ['dark', darkColors]] as const) {
    test(name + ': normal text and actionable boundaries', () => {
      expect(ratio(rgb(c.text), rgb(c.canvas))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(c.muted), rgb(c.canvas))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(c.controlBorder), rgb(c.surface))).toBeGreaterThanOrEqual(3);
      expect(ratio(rgb(c.onAccent), rgb(c.accent))).toBeGreaterThanOrEqual(4.5);
    });
    test(name + ': pressed primary text on canvas and surface', () => {
      for (const background of [c.canvas, c.surface, c.subtle]) {
        expect(ratio(blend(rgb(c.onAccent), rgb(background)), blend(rgb(c.accent), rgb(background)))).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
  test('platform touch targets', () => {
    expect(touchTarget).toBeGreaterThanOrEqual(44);
    expect(touchTargetAndroid).toBeGreaterThanOrEqual(48);
  });
});
