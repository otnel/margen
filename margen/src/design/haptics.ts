// Feedback háptico discreto. Ningún fallo de plataforma (web, simulador o
// módulo ausente) debe interrumpir la interfaz: todas las funciones son no-op seguro.
//
// En iOS se usan los generadores de UIKit de expo-haptics (selectionAsync,
// impactAsync, notificationAsync). En Android se prefiere
// performAndroidHapticsAsync con AndroidHaptics: pasa por
// View.performHapticFeedback y respeta el ajuste del sistema de háptica/
// comentarios táctiles, mientras que los generadores clásicos vibran con
// Vibrator directo y lo ignoran. Si la API o la constante no están disponibles
// en la versión de Android, se cae al generador clásico.

interface AndroidHapticConstants {
  Confirm?: unknown;
  Reject?: unknown;
  Segment_Tick?: unknown;
  Context_Click?: unknown;
  Clock_Tick?: unknown;
}

interface HapticsAdapter {
  selectionAsync?: () => Promise<void>;
  impactAsync?: (style: unknown) => Promise<void>;
  notificationAsync?: (type: unknown) => Promise<void>;
  performAndroidHapticsAsync?: (type: unknown) => Promise<void>;
  ImpactFeedbackStyle?: { Light?: unknown; Medium?: unknown };
  NotificationFeedbackType?: { Success?: unknown; Warning?: unknown; Error?: unknown };
  AndroidHaptics?: AndroidHapticConstants;
}

type HapticEffect = 'selection' | 'impactLight' | 'impactMedium' | 'success' | 'warning' | 'error';
type NativeOS = 'ios' | 'android';

let enabled = true;

// require literal: Metro lo resuelve en bundle; en bun/test o entornos sin el
// módulo nativo falla dentro del try/catch y degrada a no-op. No se cachea la
// plataforma: así las pruebas pueden simular Android/iOS y no se retienen módulos.
function runtimeOS(): NativeOS | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as typeof import('react-native');
    const os = rn?.Platform?.OS;
    return os === 'ios' || os === 'android' ? os : null;
  } catch {
    return null;
  }
}

function nativeHaptics(): HapticsAdapter | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-haptics') as (HapticsAdapter & { default?: HapticsAdapter }) | null;
    return (mod?.default ?? mod) as HapticsAdapter | null;
  } catch {
    return null;
  }
}

// Mapeo semántico a AndroidHaptics. Android no tiene un equivalente exacto de
// "warning": se usa Reject (la señal negativa más cercana), igual que en error.
const ANDROID_HAPTIC: Record<HapticEffect, keyof AndroidHapticConstants> = {
  selection: 'Segment_Tick',
  impactLight: 'Clock_Tick',
  impactMedium: 'Context_Click',
  success: 'Confirm',
  warning: 'Reject',
  error: 'Reject',
};

function legacyFeedback(haptics: HapticsAdapter, effect: HapticEffect): Promise<void> | void {
  switch (effect) {
    case 'selection':
      return haptics.selectionAsync?.();
    case 'impactLight':
      return haptics.impactAsync?.(haptics.ImpactFeedbackStyle?.Light ?? 'light');
    case 'impactMedium':
      return haptics.impactAsync?.(haptics.ImpactFeedbackStyle?.Medium ?? 'medium');
    case 'success':
      return haptics.notificationAsync?.(haptics.NotificationFeedbackType?.Success ?? 'success');
    case 'warning':
      return haptics.notificationAsync?.(haptics.NotificationFeedbackType?.Warning ?? 'warning');
    case 'error':
      return haptics.notificationAsync?.(haptics.NotificationFeedbackType?.Error ?? 'error');
  }
}

async function androidFeedback(haptics: HapticsAdapter, effect: HapticEffect): Promise<void> {
  const perform = haptics.performAndroidHapticsAsync;
  const constant = haptics.AndroidHaptics?.[ANDROID_HAPTIC[effect]];
  if (typeof perform === 'function' && constant !== undefined) {
    try {
      await perform.call(haptics, constant);
      return;
    } catch {
      // Constante no soportada por esta versión de Android (p. ej. Segment_Tick
      // requiere Android 14): degradar al generador clásico sin romper la UI.
    }
  }
  await legacyFeedback(haptics, effect);
}

function dispatch(
  haptics: HapticsAdapter,
  os: NativeOS,
  effect: HapticEffect,
): Promise<void> | void {
  return os === 'android' ? androidFeedback(haptics, effect) : legacyFeedback(haptics, effect);
}

function run(fire: (haptics: HapticsAdapter, os: NativeOS) => Promise<void> | void): void {
  if (!enabled) return;
  let pending: Promise<void> | void;
  try {
    const os = runtimeOS();
    if (!os) return;
    const haptics = nativeHaptics();
    if (!haptics) return;
    pending = fire(haptics, os);
  } catch {
    return;
  }
  if (pending && typeof pending.catch === 'function') {
    pending.catch(() => {});
  }
}

/** Permite silenciar las vibraciones (p. ej. desde ajustes o durante tareas masivas). */
export function setHapticsEnabled(next: boolean): void {
  enabled = Boolean(next);
}

export function hapticsEnabled(): boolean {
  return enabled;
}

function emit(effect: HapticEffect): void {
  run((haptics, os) => dispatch(haptics, os, effect));
}

export function selection(): void {
  emit('selection');
}

export function impactLight(): void {
  emit('impactLight');
}

export function impactMedium(): void {
  emit('impactMedium');
}

export function success(): void {
  emit('success');
}

export function warning(): void {
  emit('warning');
}

export function error(): void {
  emit('error');
}
