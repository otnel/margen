import { useCallback, useMemo, useRef, useState } from 'react';
import { writingTrigger, type Trigger } from '@/features/editor/commands';
import type { TextSelection } from './useNoteDocument';

export interface DismissedTrigger {
  start: number;
  kind: Trigger['kind'];
  query: string;
}

export interface WritingTriggerView {
  trigger: Trigger | null;
  dismissed: DismissedTrigger | null;
}

/** Clave estable de la barra: no depende de la consulta, así teclear no la remonta. */
export function writingBarKey(noteId: string, trigger: Pick<Trigger, 'kind' | 'start'>): string {
  return `${noteId}:${trigger.kind}:${trigger.start}`;
}

/** Copia mínima para recordar un cierre: posición, tipo y consulta. */
export function dismissedSnapshot(trigger: Pick<Trigger, 'start' | 'kind' | 'query'>): DismissedTrigger {
  return { start: trigger.start, kind: trigger.kind, query: trigger.query };
}

/** Un cierre solo sigue vigente si el disparador conserva posición, tipo y consulta. */
export function isSameTrigger(
  trigger: Pick<Trigger, 'start' | 'kind' | 'query'> | null,
  dismissed: Pick<Trigger, 'start' | 'kind' | 'query'> | null,
): boolean {
  return !!trigger && !!dismissed &&
    trigger.start === dismissed.start &&
    trigger.kind === dismissed.kind &&
    trigger.query === dismissed.query;
}

/**
 * Resuelve el disparador visible y el cierre persistente.
 * Desactivar el editor (hoja, vista previa, desenfoque) no descarta el cierre:
 * al volver se conserva si el cursor y la consulta siguen iguales. Cualquier
 * cambio del disparador (incluida su desaparición) limpia el cierre anterior.
 */
export function resolveWritingTrigger(
  raw: Trigger | null,
  dismissed: DismissedTrigger | null,
  active: boolean,
): WritingTriggerView {
  if (!active) return { trigger: null, dismissed };
  if (!isSameTrigger(raw, dismissed)) return { trigger: raw, dismissed: null };
  return { trigger: null, dismissed };
}

/**
 * Disparador de la barra de escritura con cierre persistente: cerrar la barra
 * permanece hasta que cambian el cursor o la consulta.
 */
export function useWritingTrigger(options: {
  body: string;
  cursor: TextSelection | null;
  enabled: boolean;
}): { trigger: Trigger | null; dismiss: () => void } {
  const { body, cursor, enabled } = options;
  const [dismissedTrigger, setDismissedTrigger] = useState<DismissedTrigger | null>(null);
  const cursorStart = cursor?.start ?? -1;
  const cursorEnd = cursor?.end ?? -1;
  const hasCaret = cursor !== null && cursorStart === cursorEnd;
  // El escaneo depende solo de las coordenadas del cursor (no de la identidad
  // del objeto selección) y se omite sin cursor, con rango o sin foco.
  const raw = useMemo(
    () => (enabled && hasCaret ? writingTrigger(body, { start: cursorStart, end: cursorEnd }) : null),
    [body, enabled, hasCaret, cursorStart, cursorEnd],
  );

  const resolved = resolveWritingTrigger(raw, dismissedTrigger, enabled);
  // Ajuste de estado derivado en el render: si el disparador cambió mientras
  // estaba cerrado, el cierre anterior deja de aplicar de inmediato.
  if (resolved.dismissed !== dismissedTrigger) setDismissedTrigger(resolved.dismissed);

  // El cierre usa siempre el disparador vigente aunque el callback se haya
  // creado en un render anterior (p. ej. desde el botón atrás físico).
  const latest = useRef({ raw, enabled });
  latest.current = { raw, enabled };
  const dismiss = useCallback(() => {
    const current = latest.current;
    setDismissedTrigger(current.enabled && current.raw ? dismissedSnapshot(current.raw) : null);
  }, []);

  return { trigger: resolved.trigger, dismiss };
}
