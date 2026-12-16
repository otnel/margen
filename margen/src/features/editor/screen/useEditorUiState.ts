import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import type { EditorSheetName } from './NoteMenuSheet';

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
}

/** Estado local de modos y superficies del editor (vista previa, fuente, hojas, etiquetas). */
export function useEditorUiState(): EditorUiState {
  const [previewMode, setPreviewMode] = useState(false);
  const [sourceMode, setSourceMode] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [sheet, setSheet] = useState<EditorSheetName>(null);
  const closeSheets = useCallback(() => setSheet(null), []);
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
  };
}
