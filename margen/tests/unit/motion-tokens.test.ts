import { describe, expect, test } from 'bun:test';
// Solo tokens.ts: datos planos, sin importar react-native ni reanimated.
import {
  motion,
  motionCurves,
  motionDurations,
  reducedMotionDuration,
  springs,
} from '../../src/design/tokens';

const CURVE_NAMES = [
  'standard',
  'standardDecelerate',
  'standardAccelerate',
  'emphasizedDecelerate',
  'emphasizedAccelerate',
  'feedback',
  'transition',
  'slow',
  'spatialFast',
  'spatialDefault',
  'spatialSlow',
] as const;

const TIMING_NAMES = [
  'feedback',
  'transition',
  'slow',
  'spatialFast',
  'spatialDefault',
  'spatialSlow',
] as const;

const SPRING_SIZES = ['fast', 'default', 'slow'] as const;

function zeta(spring: { stiffness: number; damping: number; mass: number }): number {
  return spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass));
}

describe('tokens de movimiento M3', () => {
  test('conserva la escala de duración existente de motion', () => {
    expect(motion).toEqual({ feedback: 120, transition: 200, slow: 280 });
    expect(Object.keys(motion).sort()).toEqual(['feedback', 'slow', 'transition']);
  });

  test('motionDurations amplía la escala existente sin cambiar sus valores', () => {
    expect(motionDurations.feedback).toBe(motion.feedback);
    expect(motionDurations.transition).toBe(motion.transition);
    expect(motionDurations.slow).toBe(motion.slow);
    expect(motionDurations).toEqual({
      feedback: 120,
      transition: 200,
      slow: 280,
      spatialFast: 350,
      spatialDefault: 500,
      spatialSlow: 750,
    });
    expect(reducedMotionDuration).toBe(1);
  });

  test('las duraciones están ordenadas por escala (feedback < transition < slow < espaciales)', () => {
    expect(motionDurations.feedback).toBeLessThan(motionDurations.transition);
    expect(motionDurations.transition).toBeLessThan(motionDurations.slow);
    expect(motionDurations.slow).toBeLessThan(motionDurations.spatialFast);
    expect(motionDurations.spatialFast).toBeLessThan(motionDurations.spatialDefault);
    expect(motionDurations.spatialDefault).toBeLessThan(motionDurations.spatialSlow);
    for (const value of Object.values(motionDurations)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });

  test('motionCurves define todas las curvas M3 esperadas con 4 puntos finitos', () => {
    expect(Object.keys(motionCurves).sort()).toEqual([...CURVE_NAMES].sort());
    for (const name of CURVE_NAMES) {
      const curve = motionCurves[name];
      expect(curve).toHaveLength(4);
      for (const value of curve) expect(Number.isFinite(value)).toBe(true);
      // x1 y x2 son el progreso temporal: siempre en [0, 1].
      expect(curve[0]).toBeGreaterThanOrEqual(0);
      expect(curve[0]).toBeLessThanOrEqual(1);
      expect(curve[2]).toBeGreaterThanOrEqual(0);
      expect(curve[2]).toBeLessThanOrEqual(1);
    }
  });

  test('cada duración con nombre tiene curva y solo las espaciales pueden sobrepasar 1.0', () => {
    for (const name of TIMING_NAMES) {
      expect(motionCurves[name]).toBeDefined();
      expect(motionDurations[name]).toBeGreaterThan(0);
    }
    for (const name of CURVE_NAMES) {
      const curve = motionCurves[name];
      // Las curvas espaciales M3 Standard tienen overshoot de 1.06 en y1;
      // efectos y curvas legacy permanecen dentro de [0, 1].
      const overshoot = name.startsWith('spatial') ? 1.06 : 1;
      expect(curve[1]).toBeGreaterThanOrEqual(0);
      expect(curve[1]).toBeLessThanOrEqual(overshoot + 1e-9);
      expect(curve[2]).toBeGreaterThanOrEqual(0);
      expect(curve[3]).toBeGreaterThanOrEqual(0);
      expect(curve[3]).toBeLessThanOrEqual(overshoot + 1e-9);
    }
  });

  test('valores concretos de curvas legacy y de efectos', () => {
    expect(motionCurves.standard).toEqual([0.2, 0, 0, 1]);
    expect(motionCurves.standardDecelerate).toEqual([0, 0, 0, 1]);
    expect(motionCurves.standardAccelerate).toEqual([0.3, 0, 1, 1]);
    expect(motionCurves.emphasizedDecelerate).toEqual([0.05, 0.7, 0.1, 1]);
    expect(motionCurves.emphasizedAccelerate).toEqual([0.3, 0, 0.8, 0.15]);
    expect(motionCurves.feedback).toEqual([0.31, 0.94, 0.34, 1]);
    expect(motionCurves.transition).toEqual([0.34, 0.8, 0.34, 1]);
    expect(motionCurves.slow).toEqual([0.34, 0.88, 0.34, 1]);
    expect(motionCurves.spatialFast).toEqual([0.27, 1.06, 0.18, 1]);
    expect(motionCurves.spatialDefault).toEqual(motionCurves.spatialFast);
    expect(motionCurves.spatialSlow).toEqual(motionCurves.spatialFast);
  });

  test('springs: mass 1 explícito en los seis muelles', () => {
    expect(Object.keys(springs).sort()).toEqual(['effects', 'spatial']);
    for (const kind of ['spatial', 'effects'] as const) {
      expect(Object.keys(springs[kind]).sort()).toEqual(['default', 'fast', 'slow']);
      for (const size of SPRING_SIZES) {
        const spring = springs[kind][size];
        expect(Object.keys(spring).sort()).toEqual(['damping', 'mass', 'stiffness']);
        expect(spring.mass).toBe(1);
        expect(spring.stiffness).toBeGreaterThan(0);
        expect(spring.damping).toBeGreaterThan(0);
      }
    }
  });

  test('springs: rigidez y amortiguación decrecen de fast a slow', () => {
    for (const kind of ['spatial', 'effects'] as const) {
      expect(springs[kind].fast.stiffness).toBeGreaterThan(springs[kind].default.stiffness);
      expect(springs[kind].default.stiffness).toBeGreaterThan(springs[kind].slow.stiffness);
      expect(springs[kind].fast.damping).toBeGreaterThan(springs[kind].default.damping);
      expect(springs[kind].default.damping).toBeGreaterThan(springs[kind].slow.damping);
    }
  });

  test('springs: ζ≈0.9 espaciales (rebote ligero) y ζ≈1.0 de efectos (sin overshoot)', () => {
    for (const size of SPRING_SIZES) {
      const spatialZeta = zeta(springs.spatial[size]);
      const effectsZeta = zeta(springs.effects[size]);
      expect(spatialZeta).toBeGreaterThan(0.88);
      expect(spatialZeta).toBeLessThan(0.92);
      expect(effectsZeta).toBeGreaterThan(0.98);
      expect(effectsZeta).toBeLessThan(1.02);
      // Espaciales subamortiguados; efectos críticamente amortiguados o por encima.
      expect(spatialZeta).toBeLessThan(1);
      expect(effectsZeta).toBeGreaterThanOrEqual(1);
    }
  });

  test('springs: valores concretos de la especificación M3', () => {
    expect(springs.spatial.fast).toEqual({ stiffness: 1400, damping: 67.3, mass: 1 });
    expect(springs.spatial.default).toEqual({ stiffness: 700, damping: 47.6, mass: 1 });
    expect(springs.spatial.slow).toEqual({ stiffness: 300, damping: 31.2, mass: 1 });
    expect(springs.effects.fast).toEqual({ stiffness: 3800, damping: 123.3, mass: 1 });
    expect(springs.effects.default).toEqual({ stiffness: 1600, damping: 80, mass: 1 });
    expect(springs.effects.slow).toEqual({ stiffness: 800, damping: 56.6, mass: 1 });
  });
});
