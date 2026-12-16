import { describe, expect, test } from 'bun:test';
import {
  controlPressedOpacity,
  darkColors,
  iconSizes,
  iconStroke,
  layout,
  lightColors,
  motion,
  nodeMetrics,
  radius,
  touchTarget,
  touchTargetAndroid,
  typography,
  type ColorTokens,
} from '../../src/design/tokens';

type Rgba = { rgb: number[]; alpha: number };

function parse(color: string): Rgba {
  if (color.startsWith('#')) {
    return { rgb: [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), alpha: 1 };
  }
  const match = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
  if (!match) throw new Error(`Color no reconocido: ${color}`);
  return {
    rgb: [Number(match[1]), Number(match[2]), Number(match[3])],
    alpha: match[4] === undefined ? 1 : Number(match[4]),
  };
}

function rgb(hex: string): number[] {
  return parse(hex).rgb;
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

function blend(fg: number[], bg: number[], alpha: number): number[] {
  return fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
}

function over(foreground: Rgba, background: Rgba): number[] {
  return foreground.rgb.map((v, i) => v * foreground.alpha + background.rgb[i] * (1 - foreground.alpha));
}

const palettes: [string, ColorTokens][] = [
  ['light', lightColors],
  ['dark', darkColors],
];

const surfaces: (keyof ColorTokens)[] = ['canvas', 'surface', 'subtle'];

describe('design tokens', () => {
  for (const [name, c] of palettes) {
    test(name + ': normal text and actionable boundaries', () => {
      expect(ratio(rgb(c.text), rgb(c.canvas))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(c.muted), rgb(c.canvas))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(c.controlBorder), rgb(c.surface))).toBeGreaterThanOrEqual(3);
      expect(ratio(rgb(c.onAccent), rgb(c.accent))).toBeGreaterThanOrEqual(4.5);
    });

    test(name + ': connectors and control borders remain visible on every surface', () => {
      for (const surface of surfaces) {
        expect(ratio(rgb(c.connector), rgb(c[surface]))).toBeGreaterThanOrEqual(3);
        expect(ratio(rgb(c.controlBorder), rgb(c[surface]))).toBeGreaterThanOrEqual(3);
      }
    });

    test(name + ': text and muted copy stay legible on every surface', () => {
      for (const surface of surfaces) {
        expect(ratio(rgb(c.text), rgb(c[surface]))).toBeGreaterThanOrEqual(4.5);
        expect(ratio(rgb(c.muted), rgb(c[surface]))).toBeGreaterThanOrEqual(4.5);
      }
    });

    test(name + ': accent, danger and success carry text on canvas and surface', () => {
      for (const surface of ['canvas', 'surface'] as const) {
        expect(ratio(rgb(c.accent), rgb(c[surface]))).toBeGreaterThanOrEqual(4.5);
        expect(ratio(rgb(c.danger), rgb(c[surface]))).toBeGreaterThanOrEqual(4.5);
        expect(ratio(rgb(c.success), rgb(c[surface]))).toBeGreaterThanOrEqual(4.5);
      }
    });

    test(name + ': note surface keeps text contrast', () => {
      expect(ratio(rgb(c.text), rgb(c.noteSurface))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(c.muted), rgb(c.noteSurface))).toBeGreaterThanOrEqual(4.5);
    });

    test(name + ': pressed primary text on canvas and surface', () => {
      for (const background of [c.canvas, c.surface, c.subtle]) {
        expect(ratio(blend(rgb(c.onAccent), rgb(background), controlPressedOpacity), blend(rgb(c.accent), rgb(background), controlPressedOpacity))).toBeGreaterThanOrEqual(4.5);
      }
    });

    test(name + ': disabled text meets WCAG AA on canvas, surface and subtle', () => {
      for (const surface of surfaces) {
        expect(ratio(rgb(c.disabledText), rgb(c[surface]))).toBeGreaterThanOrEqual(4.5);
      }
    });

    test(name + ': disabled icons meet WCAG AA non-text contrast on every surface', () => {
      for (const surface of surfaces) {
        expect(ratio(rgb(c.disabledIcon), rgb(c[surface]))).toBeGreaterThanOrEqual(3);
      }
    });

    test(name + ': media text stays legible over the media backdrop', () => {
      const backdrop = parse(c.mediaBackdrop);
      expect(backdrop.alpha).toBeGreaterThan(0.85);
      for (const surface of surfaces) {
        const composited = over(backdrop, { rgb: rgb(c[surface]), alpha: 1 });
        expect(ratio(rgb(c.onMedia), composited)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  test('light and dark palettes expose identical keys with non-empty values', () => {
    const lightKeys = Object.keys(lightColors).sort();
    const darkKeys = Object.keys(darkColors).sort();
    expect(darkKeys).toEqual(lightKeys);
    for (const [name, c] of palettes) {
      for (const key of lightKeys) {
        const value = (c as unknown as Record<string, string>)[key];
        expect(typeof value, `${name}.${key}`).toBe('string');
        expect(value.length, `${name}.${key}`).toBeGreaterThan(0);
        expect(() => parse(value), `${name}.${key}`).not.toThrow();
      }
    }
  });

  test('overlay scrims are translucent layers', () => {
    for (const [, c] of palettes) {
      for (const token of [c.backdrop, c.scrim, c.scrimSoft, c.scrimStrong]) {
        const { alpha } = parse(token);
        expect(alpha).toBeGreaterThan(0);
        expect(alpha).toBeLessThan(1);
      }
    }
  });

  test('note hairline is decorative, parses in both themes and stays distinct from the sheet', () => {
    for (const [name, c] of palettes) {
      let hairline: Rgba | undefined;
      expect(() => { hairline = parse(c.noteHairline); }, `${name}.noteHairline`).not.toThrow();
      expect(hairline?.alpha, `${name}.noteHairline`).toBe(1);
      expect(c.noteHairline, `${name}.noteHairline`).not.toBe(c.noteSurface);
      expect(parse(c.noteSurface).alpha, `${name}.noteSurface`).toBe(1);
    }
  });

  test('Design Excellence foundation palette', () => {
    expect(lightColors).toMatchObject({
      canvas: '#FCFCFC',
      surface: '#FFFFFF',
      subtle: '#F4F4F4',
      text: '#171717',
      muted: '#666666',
      divider: '#E6E6E6',
      controlBorder: '#767676',
      connector: '#767676',
      accent: '#0066CC',
      accentSoft: '#EAF3FF',
      highlight: '#FFF0A8',
      onAccent: '#FFFFFF',
      danger: '#B42318',
      success: '#146C43',
      noteSurface: '#FFFFFF',
      noteHairline: '#E2E2E2',
      disabledText: '#6B6B6B',
      disabledIcon: '#858585',
    });
    expect(darkColors).toMatchObject({
      canvas: '#101010',
      surface: '#171717',
      subtle: '#242424',
      text: '#F5F5F5',
      muted: '#B0B0B0',
      divider: '#333333',
      controlBorder: '#929292',
      connector: '#929292',
      accent: '#80BFFF',
      accentSoft: '#182C42',
      noteSurface: '#1A1A1A',
      noteHairline: '#2E2E2E',
      disabledText: '#909090',
      disabledIcon: '#7A7A7A',
    });
  });

  test('typography roles include sheets, rows, search, input and canvas hint', () => {
    expect(typography.sheetTitle).toEqual({ fontSize: 20, lineHeight: 26, fontWeight: '600' });
    expect(typography.rowLabel).toEqual({ fontSize: 15, lineHeight: 20, fontWeight: '500' });
    expect(typography.searchTitle).toEqual({ fontSize: 17, lineHeight: 24, fontWeight: '600' });
    expect(typography.inputBody).toEqual({ fontSize: 17, lineHeight: 26, fontWeight: '400' });
    expect(typography.canvasHint).toEqual({ fontSize: 16, lineHeight: 24, fontWeight: '400' });
    // Roles editoriales de la fundación Design Excellence.
    expect(typography.noteBody).toEqual({ fontSize: 17, lineHeight: 26, fontWeight: '400' });
    expect(typography.noteHeading).toEqual({ fontSize: 28, lineHeight: 36, fontWeight: '600' });
    expect(typography.nodeTitle).toEqual({ fontSize: 19, lineHeight: 26, fontWeight: '600' });
    expect(typography.noteTitleCompact).toEqual({ fontSize: 17, lineHeight: 24, fontWeight: '600' });
    expect(typography.nodeText).toEqual({ fontSize: 16, lineHeight: 23, fontWeight: '400' });
    expect(typography.nodeExcerpt).toEqual({ fontSize: 15, lineHeight: 22, fontWeight: '400' });
    expect(typography.label).toEqual({ fontSize: 14, lineHeight: 20, fontWeight: '500' });
    expect(typography.metadata).toEqual({ fontSize: 13, lineHeight: 19, fontWeight: '400' });
    expect(typography.caption).toEqual({ fontSize: 12, lineHeight: 16, fontWeight: '400' });
    expect(typography.code).toEqual({ fontSize: 14, lineHeight: 21, fontWeight: '400', fontFamily: 'monospace' });
  });

  test('icon, motion, radius and layout scales', () => {
    expect(iconSizes).toEqual({ sm: 16, md: 18, lg: 20, xl: 22, xxl: 24 });
    expect(iconStroke).toBe(1.7);
    expect(motion.feedback).toBe(120);
    expect(motion.transition).toBe(200);
    expect(motion.slow).toBe(280);
    expect(radius.none).toBe(0);
    expect(radius.sm).toBe(6);
    expect(radius.control).toBe(8);
    expect(radius.md).toBe(8);
    expect(radius.card).toBe(12);
    expect(radius.lg).toBe(12);
    expect(radius.note).toBe(14);
    expect(radius.pill).toBe(999);
    expect(radius.full).toBe(999);
    expect(radius.sheet).toBe(20);
    expect(layout).toEqual({ maxReadingColumn: 720, editorPadding: 24, sheetMaxWidth: 520 });
  });

  test('node metrics follow the white-sheet editorial card', () => {
    expect(nodeMetrics).toEqual({
      width: 260,
      padding: 16,
      gap: 8,
      minHeight: 88,
      maxTitleLines: 3,
      maxExcerptLines: 4,
      thumbnailHeight: 96,
    });
  });

  test('platform touch targets', () => {
    expect(touchTarget).toBeGreaterThanOrEqual(44);
    expect(touchTargetAndroid).toBeGreaterThanOrEqual(48);
  });
});
