import { useCallback, useRef, useState, type RefObject } from 'react';
import { usePreventRemove, useRouter } from 'expo-router';
import { useDialog } from '@/components/Dialog';
import { useHardwareBack } from '@/hooks/useHardwareBack';

export interface UseSketchBackGuardOptions {
  enabled: boolean;
  dirty: boolean;
  flush: () => Promise<boolean>;
  canSkipPersist: () => boolean;
  saveError: string | null;
}

export interface SketchBackGuardApi {
  handleBack: () => void;
  leavingRef: RefObject<boolean>;
}

/**
 * Guarda de salida para el editor de boceto: vacía la cola de guardado en
 * gesto nativo (usePreventRemove), botón físico (useHardwareBack) y cabecera.
 */
export function useSketchBackGuard({
  enabled,
  dirty,
  flush,
  canSkipPersist,
  saveError,
}: UseSketchBackGuardOptions): SketchBackGuardApi {
  const router = useRouter();
  const { confirm } = useDialog();
  const leavingRef = useRef(false);
  const allowLeaveRef = useRef(false);
  const disableRef = useRef<(() => void) | null>(null);
  const flushRef = useRef(flush);
  const canSkipRef = useRef(canSkipPersist);
  const saveErrorRef = useRef(saveError);
  flushRef.current = flush;
  canSkipRef.current = canSkipPersist;
  saveErrorRef.current = saveError;
  const [allowLeave, setAllowLeave] = useState(false);

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const leaveNow = useCallback((repeat?: () => void) => {
    allowLeaveRef.current = true;
    setAllowLeave(true);
    if (repeat) {
      repeat();
      return;
    }
    disableRef.current?.();
    leaveScreen();
  }, [leaveScreen]);

  const showDiscardDialog = useCallback((repeat?: () => void, detail?: string) => {
    const message = detail?.trim() ? detail : saveErrorRef.current ?? 'Revisa el espacio disponible e inténtalo de nuevo.';
    confirm({
      title: 'No se pudo guardar el boceto',
      message: `${message} Puedes salir sin guardar o seguir aquí.`,
      confirmLabel: 'Salir sin guardar',
      cancelLabel: 'Seguir aquí',
      destructive: true,
      onConfirm: () => {
        leavingRef.current = true;
        leaveNow(repeat);
      },
    });
  }, [confirm, leaveNow]);

  const attemptLeave = useCallback((repeat?: () => void) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    void (async () => {
      try {
        const ok = canSkipRef.current() ? true : await flushRef.current();
        if (ok) {
          leaveNow(repeat);
          return;
        }
        leavingRef.current = false;
        showDiscardDialog(repeat);
      } catch (e) {
        leavingRef.current = false;
        showDiscardDialog(repeat, e instanceof Error ? e.message : undefined);
      }
    })();
  }, [leaveNow, showDiscardDialog]);

  const preventRemove = enabled && dirty && !allowLeave;
  const disablePrevention = usePreventRemove(preventRemove, ({ repeat }) => {
    if (allowLeaveRef.current) {
      repeat();
      return;
    }
    attemptLeave(repeat);
  });
  disableRef.current = disablePrevention;

  const handleBack = useCallback(() => {
    attemptLeave();
  }, [attemptLeave]);

  useHardwareBack(useCallback(() => {
    handleBack();
    return true;
  }, [handleBack]), enabled);

  return { handleBack, leavingRef };
}
