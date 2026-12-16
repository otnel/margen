// Feedback háptico discreto. Ningún fallo de plataforma (web, simulador o
// módulo ausente) debe interrumpir la interfaz: todas las funciones son no-op seguro.

interface HapticsAdapter {
  selectionAsync?: () => Promise<void>;
  impactAsync?: (style: unknown) => Promise<void>;
  notificationAsync?: (type: unknown) => Promise<void>;
  ImpactFeedbackStyle?: { Light?: unknown; Medium?: unknown };
  NotificationFeedbackType?: { Success?: unknown; Warning?: unknown; Error?: unknown };
}

let enabled = true;
let cachedOS: string | null | undefined;

// require literal: Metro lo resuelve en bundle; en bun/test o entornos sin el
// módulo nativo falla dentro del try/catch y degrada a no-op.
function runtimeOS(): string | null {
  if (cachedOS !== undefined) return cachedOS;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as typeof import('react-native');
    cachedOS = typeof rn?.Platform?.OS === 'string' ? rn.Platform.OS : null;
  } catch {
    cachedOS = null;
  }
  return cachedOS;
}

function nativeHaptics(): HapticsAdapter | null {
  const os = runtimeOS();
  if (os !== 'ios' && os !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-haptics') as (HapticsAdapter & { default?: HapticsAdapter }) | null;
    return (mod?.default ?? mod) as HapticsAdapter | null;
  } catch {
    return null;
  }
}

function run(fire: (haptics: HapticsAdapter) => Promise<void> | void): void {
  if (!enabled) return;
  let pending: Promise<void> | void;
  try {
    const haptics = nativeHaptics();
    if (!haptics) return;
    pending = fire(haptics);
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

export function selection(): void {
  run((h) => h.selectionAsync?.());
}

export function impactLight(): void {
  run((h) => h.impactAsync?.(h.ImpactFeedbackStyle?.Light ?? 'light'));
}

export function impactMedium(): void {
  run((h) => h.impactAsync?.(h.ImpactFeedbackStyle?.Medium ?? 'medium'));
}

export function success(): void {
  run((h) => h.notificationAsync?.(h.NotificationFeedbackType?.Success ?? 'success'));
}

export function warning(): void {
  run((h) => h.notificationAsync?.(h.NotificationFeedbackType?.Warning ?? 'warning'));
}

export function error(): void {
  run((h) => h.notificationAsync?.(h.NotificationFeedbackType?.Error ?? 'error'));
}
