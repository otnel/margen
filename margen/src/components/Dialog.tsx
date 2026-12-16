import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { DialogHostContext, useHasActiveSurface, type DialogHostValue } from './dialogHost';

export { ConfirmDialog } from './ConfirmDialog';
export type { ConfirmDialogProps } from './ConfirmDialog';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

export interface NoticeOptions {
  title: string;
  message?: string;
  closeLabel?: string;
}

export interface DialogContextValue {
  confirm: (options: ConfirmOptions) => void;
  notice: (options: NoticeOptions) => void;
}

const noop = () => {};
const DialogContext = createContext<DialogContextValue>({ confirm: noop, notice: noop });

/** Acceso al sistema de confirmaciones y avisos propios; no-op si falta DialogProvider. */
export function useDialog(): DialogContextValue {
  return useContext(DialogContext);
}

type DialogEntry =
  | { kind: 'confirm'; options: ConfirmOptions }
  | { kind: 'notice'; options: NoticeOptions };

const DEFAULT_ERROR = 'No se pudo completar la acción.';

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [entry, setEntry] = useState<DialogEntry | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const busyRef = useRef(false);
  const hasSurface = useHasActiveSurface();

  const confirm = useCallback((options: ConfirmOptions) => {
    requestId.current += 1;
    busyRef.current = false;
    setBusy(false);
    setError(null);
    setEntry({ kind: 'confirm', options });
    setVisible(true);
  }, []);

  const notice = useCallback((options: NoticeOptions) => {
    requestId.current += 1;
    busyRef.current = false;
    setBusy(false);
    setError(null);
    setEntry({ kind: 'notice', options });
    setVisible(true);
  }, []);

  const close = useCallback(() => {
    if (busyRef.current) return;
    requestId.current += 1;
    setError(null);
    setVisible(false);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!entry || entry.kind !== 'confirm' || busyRef.current) return;
    busyRef.current = true;
    const id = requestId.current;
    setBusy(true);
    setError(null);
    try {
      await entry.options.onConfirm();
      if (requestId.current !== id) return;
      busyRef.current = false;
      setBusy(false);
      setVisible(false);
    } catch (e) {
      if (requestId.current !== id) return;
      busyRef.current = false;
      setBusy(false);
      setError(e instanceof Error && e.message.trim() ? e.message : DEFAULT_ERROR);
    }
  }, [entry]);

  // La entrada se conserva durante la animación de salida y se limpia al ocultarse.
  const clearEntry = useCallback(() => {
    setEntry(null);
    setBusy(false);
    setError(null);
  }, []);

  const value = useMemo(() => ({ confirm, notice }), [confirm, notice]);

  const renderEntry = useCallback(
    (embedded: boolean, hostsDialogs = !embedded) => {
      if (!entry) return null;
      if (entry.kind === 'confirm') {
        return (
          <ConfirmDialog
            embedded={embedded}
            hostsDialogs={hostsDialogs}
            visible={visible}
            title={entry.options.title}
            message={entry.options.message}
            confirmLabel={entry.options.confirmLabel}
            cancelLabel={entry.options.cancelLabel}
            destructive={entry.options.destructive}
            busy={busy}
            error={error}
            onConfirm={handleConfirm}
            onCancel={close}
            onHidden={clearEntry}
            testID="app-confirm-dialog"
          />
        );
      }
      return (
        <ConfirmDialog
          embedded={embedded}
          hostsDialogs={hostsDialogs}
          visible={visible}
          title={entry.options.title}
          message={entry.options.message}
          confirmLabel={entry.options.closeLabel ?? 'Entendido'}
          cancelLabel={null}
          busy={false}
          error={null}
          onConfirm={close}
          onCancel={close}
          onHidden={clearEntry}
          testID="app-notice-dialog"
        />
      );
    },
    [entry, visible, busy, error, handleConfirm, close, clearEntry],
  );

  // Con una hoja/ModalSurface activa, el diálogo se pinta dentro de esa
  // superficie (sin segundo Modal nativo). Sin superficie, cae al Modal raíz.
  const hostValue = useMemo<DialogHostValue>(
    () => ({
      node: hasSurface && entry ? renderEntry(true) : null,
      onBack: entry ? close : undefined,
    }),
    [hasSurface, entry, renderEntry, close],
  );

  return (
    <DialogContext.Provider value={value}>
      <DialogHostContext.Provider value={hostValue}>
        {children}
      </DialogHostContext.Provider>
      {!hasSurface && entry ? renderEntry(false, false) : null}
    </DialogContext.Provider>
  );
}
