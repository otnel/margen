// Helpers de movimiento M3 sobre Reanimated 4 (worklet-safe).
// Los tokens viven en ./tokens.ts como datos planos importables desde bun sin
// Reanimated; este módulo solo construye configs y animaciones compatibles con
// `withTiming` / `withSpring`. Con Reduce Motion todo cae a 1 ms lineal.
import {
  Easing,
  withSpring,
  withTiming,
  type WithSpringConfig,
  type WithTimingConfig,
} from 'react-native-reanimated';
import {
  motionCurves,
  motionDurations,
  reducedMotionDuration,
  springs,
  type MotionCurve,
  type MotionTimingKind,
  type SpringKind,
  type SpringSize,
} from './tokens';

export type { MotionCurve, MotionTimingKind, SpringKind, SpringSize };

export interface MotionTimingOptions {
  /** Duración en ms (normalmente `motionDurations.*`). */
  duration: number;
  /** Curva cúbica M3 [x1, y1, x2, y2] (normalmente `motionCurves.*`). */
  curve: MotionCurve;
  /** Reduce Motion: sustituye la animación por 1 ms lineal (nunca 0). */
  reduceMotion?: boolean;
}

export interface MotionSpringOptions {
  kind: SpringKind;
  size: SpringSize;
  /** Reduce Motion: sustituye el muelle por un cambio instantáneo sin rebote. */
  reduceMotion?: boolean;
}

/** Config de `withTiming` para un par duración+curva M3 con nombre. */
export function timingConfig(kind: MotionTimingKind, reduceMotion = false): WithTimingConfig {
  'worklet';
  if (reduceMotion) {
    return { duration: reducedMotionDuration, easing: Easing.linear };
  }
  const curve = motionCurves[kind];
  return {
    duration: motionDurations[kind],
    easing: Easing.bezier(curve[0], curve[1], curve[2], curve[3]),
  };
}

/** Config de `withTiming` con duración y curva explícitas (p. ej. salidas accelerate). */
export function timingConfigFor(
  duration: number,
  curve: MotionCurve,
  reduceMotion = false,
): WithTimingConfig {
  'worklet';
  if (reduceMotion) {
    return { duration: reducedMotionDuration, easing: Easing.linear };
  }
  return {
    duration,
    easing: Easing.bezier(curve[0], curve[1], curve[2], curve[3]),
  };
}

/**
 * Config de `withSpring` desde los muelles M3 (siempre `mass: 1`).
 * Con Reduce Motion devuelve un muelle crítico de 1 ms; `motionSpring` además
 * prefiere `withTiming` para no depender del cálculo del muelle.
 */
export function springConfig(
  kind: SpringKind,
  size: SpringSize,
  reduceMotion = false,
): WithSpringConfig {
  'worklet';
  if (reduceMotion) {
    return { duration: reducedMotionDuration, dampingRatio: 1 };
  }
  const { stiffness, damping, mass } = springs[kind][size];
  return { stiffness, damping, mass };
}

/** `withTiming` con duración+curva explícitas; con Reduce Motion, 1 ms lineal. */
export function motionTiming(to: number, opts: MotionTimingOptions): number {
  'worklet';
  if (opts.reduceMotion) {
    return withTiming(to, { duration: reducedMotionDuration, easing: Easing.linear });
  }
  const curve = opts.curve;
  return withTiming(to, {
    duration: opts.duration,
    easing: Easing.bezier(curve[0], curve[1], curve[2], curve[3]),
  });
}

/** `withSpring` espacial/effects; con Reduce Motion, cambio instantáneo sin rebote. */
export function motionSpring(to: number, opts: MotionSpringOptions): number {
  'worklet';
  if (opts.reduceMotion) {
    return withTiming(to, { duration: reducedMotionDuration, easing: Easing.linear });
  }
  const { stiffness, damping, mass } = springs[opts.kind][opts.size];
  return withSpring(to, { stiffness, damping, mass });
}
