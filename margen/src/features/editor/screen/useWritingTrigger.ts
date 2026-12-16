import { useMemo, useState } from 'react';
import { writingTrigger, type Trigger } from '@/features/editor/commands';
import type { TextSelection } from './useNoteDocument';

export interface DismissedTrigger {
  start: number;
  kind: Trigger['kind'];
  query: string;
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

  const raw = useMemo(
    () => (enabled && cursor ? writingTrigger(body, cursor) : null),
    [body, cursor, enabled],
  );

  if (
    dismissedTrigger &&
    (!raw ||
      raw.start !== dismissedTrigger.start ||
      raw.kind !== dismissedTrigger.kind ||
      raw.query !== dismissedTrigger.query)
  ) {
    setDismissedTrigger(null);
  }

  const dismissed = !!raw && !!dismissedTrigger &&
    raw.start === dismissedTrigger.start &&
    raw.kind === dismissedTrigger.kind &&
    raw.query === dismissedTrigger.query;
  const dismiss = () => {
    setDismissedTrigger(raw ? { start: raw.start, kind: raw.kind, query: raw.query } : null);
  };

  return { trigger: dismissed ? null : raw, dismiss };
}
