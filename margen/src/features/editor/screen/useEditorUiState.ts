import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { EditorSheetName } from './NoteMenuSheet';
import { SHEET_DISMISS_DELAY_MS } from './sheetTransition';

export interface EditorUiState {
  previewMode: boolean;
  sourceMode: boolean;
  formatOpen: boolean;
  inputFocused: boolean;
  tag: string | null;
  sheet: EditorSheetName;
  setPreviewMode: Dispatch<SetStateAction<boolean>>;
  setSourceMode: Dispatch<SetStateAction<boolean>>;
  setFormatOpen: Dispatch<SetStateAction<boolean>>;
  setInputFocused: Dispatch<SetStateAction<boolean>>;
  setTag: Dispatch<SetStateAction<string | null>>;
  setSheet: Dispatch<SetStateAction<EditorSheetName>>;
  closeSheets: () => void;
  closeFormat: () => void;
  /** Se invoca cuando una hoja termina su salida; abre la transición pendiente si la hay. */
  onSheetHidden: () => void;
}

/** Estado local de modos y superficies del editor (vista previa, fuente, hojas, etiquetas). */
export function useEditorUiState(): EditorUiState {
  const [previewMode, setPreviewMode] = useState(false);
  const [sourceMode, setSourceMode] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [sheet, setSheetState] = useState<EditorSheetName>(null);

  const sheetRef = useRef<EditorSheetName>(null);
  const pendingSheetRef = useRef<EditorSheetName>(null);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPending = useCallback(() => {
    pendingSheetRef.current = null;
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  const commitSheet = useCallback((next: EditorSheetName) => {
    sheetRef.current = next;
    setSheetState(next);
  }, []);

  const openPending = useCallback(() => {
    const pending = pendingSheetRef.current;
    if (!pending) return;
    pendingSheetRef.current = null;
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    // Si otra hoja ya se abrió mientras tanto, no la pisa.
    if (sheetRef.current !== null) return;
    commitSheet(pending);
  }, [commitSheet]);

  // Al desmontar no debe quedar una transición programada.
  useEffect(() => () => {
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  const setSheet = useCallback<Dispatch<SetStateAction<EditorSheetName>>>((action) => {
    const current = sheetRef.current;
    const next = typeof action === 'function' ? action(current) : action;
    if (next === null) {
      clearPending();
      commitSheet(null);
      return;
    }
    if (current !== null && current !== next) {
      // Hoja → hoja: cerrar la visible y esperar a que su Modal nativo termine
      // su animación de salida antes de montar la siguiente (evita dos Modales
      // superpuestos en iOS). `onHidden` confirma el cierre real; el temporizador
      // solo cubre el caso de que la hoja anterior no hubiera llegado a montarse.
      pendingSheetRef.current = next;
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = setTimeout(() => {
        pendingTimerRef.current = null;
        openPending();
      }, SHEET_DISMISS_DELAY_MS);
      commitSheet(null);
      return;
    }
    clearPending();
    commitSheet(next);
  }, [clearPending, commitSheet, openPending]);

  const closeSheets = useCallback(() => {
    clearPending();
    commitSheet(null);
  }, [clearPending, commitSheet]);

  const onSheetHidden = useCallback(() => {
    openPending();
  }, [openPending]);

  const closeFormat = useCallback(() => setFormatOpen(false), []);
  return {
    previewMode,
    sourceMode,
    formatOpen,
    inputFocused,
    tag,
    sheet,
    setPreviewMode,
    setSourceMode,
    setFormatOpen,
    setInputFocused,
    setTag,
    setSheet,
    closeSheets,
    closeFormat,
    onSheetHidden,
  };
}
