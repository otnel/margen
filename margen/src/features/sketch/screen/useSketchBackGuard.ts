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
  /** Guardado en curso: también impide el pop nativo mientras se escribe. */
  saving?: boolean;
  /** Exportación PNG en curso: esperar a que termine antes de salir. */
  exporting?: boolean;
  /** Espera opcional a trabajo en curso (p. ej. exportación) antes de vaciar. */
  waitForIdle?: () => Promise<void>;
  /**
   * Prioridades de UI para el atrás físico Android. Devuelve true si consumió
   * el evento (cerró un panel, salió de una guía, cambió a lápiz, etc.).
   */
  onHardwareBack?: () => boolean;
  /** Se invoca cuando el usuario confirma «Salir sin guardar». */
  onDiscard?: () => void;
}

export interface SketchBackGuardApi {
  handleBack: () => void;
  leavingRef: RefObject<boolean>;
}

/**
 * Guarda de salida para el editor de boceto:
 * - Limpio: deja el pop nativo (swipe-back iOS) y el atrás físico sin capturar.
 * - Con cambios o escritura/exportación en curso: vacía la cola de guardado y
 *   repite la navegación; si falla, confirma el descarte con `useDialog`.
 * - Android: primero despacha prioridades de UI y nunca consume el evento si
 *   no hay nada abierto ni pendiente.
 */
export function useSketchBackGuard({
  enabled,
  dirty,
  flush,
  canSkipPersist,
  saveError,
  saving = false,
  exporting = false,
  waitForIdle,
  onHardwareBack,
  onDiscard,
}: UseSketchBackGuardOptions): SketchBackGuardApi {
  const router = useRouter();
  const { confirm } = useDialog();
  const leavingRef = useRef(false);
  const allowLeaveRef = useRef(false);
  const disableRef = useRef<(() => void) | null>(null);
  const flushRef = useRef(flush);
  const canSkipRef = useRef(canSkipPersist);
  const saveErrorRef = useRef(saveError);
  const waitForIdleRef = useRef(waitForIdle);
  const onHardwareBackRef = useRef(onHardwareBack);
  const onDiscardRef = useRef(onDiscard);
  const enabledRef = useRef(enabled);
  const dirtyRef = useRef(dirty);
  const savingRef = useRef(saving);
  const exportingRef = useRef(exporting);
  flushRef.current = flush;
  canSkipRef.current = canSkipPersist;
  saveErrorRef.current = saveError;
  waitForIdleRef.current = waitForIdle;
  onHardwareBackRef.current = onHardwareBack;
  onDiscardRef.current = onDiscard;
  enabledRef.current = enabled;
  dirtyRef.current = dirty;
  savingRef.current = saving;
  exportingRef.current = exporting;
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
        onDiscardRef.current?.();
        leaveNow(repeat);
      },
    });
  }, [confirm, leaveNow]);

  const attemptLeave = useCallback((repeat?: () => void) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    void (async () => {
      try {
        const wait = waitForIdleRef.current;
        if (wait) {
          try {
            await wait();
          } catch {
            // La tarea en curso pudo fallar; el vaciado decide si se puede salir.
          }
        }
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

  const pendingWork = enabled && (dirty || saving || exporting || !!saveError);
  const preventRemove = pendingWork && !allowLeave;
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
    if (!enabledRef.current) return false;
    if (onHardwareBackRef.current?.()) return true;
    if (allowLeaveRef.current) return false;
    if (leavingRef.current) return true;
    const hasPending =
      dirtyRef.current ||
      savingRef.current ||
      exportingRef.current ||
      !!saveErrorRef.current;
    if (!hasPending) return false;
    attemptLeave();
    return true;
  }, [attemptLeave]), enabled);

  return { handleBack, leavingRef };
}
