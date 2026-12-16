import { useCallback, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, TextInput } from 'react-native';
import type { ImperativeRouter } from 'expo-router';
import type { DialogContextValue } from '@/components/Dialog';
import * as haptics from '@/design/haptics';
import { applyMarkdownFormat, type FormatResult, type MarkdownFormatAction } from '@/domain/markdown';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { getNote, loadWorkspaceGraph } from '@/infrastructure/db/repository';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import type { NoteDocumentApi } from './useNoteDocument';
import type { NoteMediaApi } from './useNoteMedia';
import type { EditorUiState } from './useEditorUiState';

export interface UseNoteEditorHandlersOptions {
  noteId: string;
  doc: NoteDocumentApi;
  media: NoteMediaApi;
  ui: EditorUiState;
  editorRef: RefObject<InlineEditorHandle | null>;
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  router: ImperativeRouter;
  dialog: DialogContextValue;
  showToast: (message: string) => void;
}

export interface NoteEditorHandlers {
  connectState: { sourceId: string } | null;
  connectData: { notes: NoteWithPlacement[]; edges: Edge[] };
  applyFormat: (action: MarkdownFormatAction) => void;
  toggleTask: (offset: number) => void;
  openLink: (kind: 'tag' | 'note', value: string) => Promise<void>;
  openConnect: () => Promise<void>;
  requestDeleteNote: () => void;
  togglePreview: () => void;
  openFormat: () => void;
  toggleSource: () => void;
  finishBlock: () => void;
  applyWritingEdit: (edit: FormatResult) => void;
  handleEditorFocus: () => void;
  handleEditorBlur: () => void;
  toggleFormat: () => void;
  handleToolbarDone: () => void;
}

/** Acciones del editor: formato, tareas, referencias, conexiones, modos y borrado. */
export function useNoteEditorHandlers({
  noteId,
  doc,
  media,
  ui,
  editorRef,
  inputRef,
  router,
  dialog,
  showToast,
}: UseNoteEditorHandlersOptions): NoteEditorHandlers {
  const {
    body,
    bodyRef,
    workspaceId,
    workspaceIdRef,
    applyDocumentEdit,
    handleBlur,
    flushSave,
    ensureNoteRow,
    deleteCurrentNote,
    getSelection,
    getAttachmentsCount,
    isMediaMutation,
    isLeaving,
  } = doc;
  const {
    sourceMode,
    closeSheets,
    closeFormat,
    setPreviewMode,
    setSourceMode,
    setFormatOpen,
    setInputFocused,
    setTag,
    setSheet,
  } = ui;
  const { clearSelected, clearActionError, selectedMedia } = media;

  const [connectState, setConnectState] = useState<{ sourceId: string } | null>(null);
  const [connectData, setConnectData] = useState<{ notes: NoteWithPlacement[]; edges: Edge[] }>({ notes: [], edges: [] });

  const applyFormat = useCallback((action: MarkdownFormatAction) => {
    if (isMediaMutation()) return;
    const sel = getSelection();
    const current = bodyRef.current;
    const result = applyMarkdownFormat(action, current, sel.start, sel.end);
    if (result.text === current) return;
    applyDocumentEdit(result.text, result.selection);
    if (sourceMode) inputRef.current?.focus();
    else editorRef.current?.focus();
  }, [isMediaMutation, getSelection, bodyRef, applyDocumentEdit, sourceMode, inputRef, editorRef]);

  const toggleTask = useCallback((offset: number) => {
    if (body !== bodyRef.current || isMediaMutation()) return;
    haptics.selection();
    const changed = body.slice(0, offset) + (body[offset] === ' ' ? 'x' : ' ') + body.slice(offset + 1);
    editorRef.current?.finish();
    applyDocumentEdit(changed, { start: offset + 2, end: offset + 2 });
  }, [body, bodyRef, isMediaMutation, editorRef, applyDocumentEdit]);

  const applyWritingEdit = useCallback((edit: FormatResult) => {
    if (bodyRef.current !== body || isMediaMutation()) return;
    closeFormat();
    applyDocumentEdit(edit.text, edit.selection);
  }, [bodyRef, body, isMediaMutation, closeFormat, applyDocumentEdit]);

  const handleEditorFocus = useCallback(() => {
    setInputFocused(true);
    clearSelected();
  }, [setInputFocused, clearSelected]);

  const handleEditorBlur = useCallback(() => {
    handleBlur();
    setInputFocused(false);
    closeFormat();
  }, [handleBlur, setInputFocused, closeFormat]);

  const toggleFormat = useCallback(() => setFormatOpen(v => !v), [setFormatOpen]);

  const togglePreview = useCallback(() => {
    Keyboard.dismiss();
    clearSelected();
    closeFormat();
    setPreviewMode(v => !v);
    closeSheets();
  }, [clearSelected, closeFormat, setPreviewMode, closeSheets]);

  const openFormat = useCallback(() => {
    closeSheets();
    if (!sourceMode) editorRef.current?.focus();
    setFormatOpen(true);
  }, [closeSheets, sourceMode, editorRef, setFormatOpen]);

  const toggleSource = useCallback(() => {
    Keyboard.dismiss();
    setInputFocused(false);
    clearSelected();
    closeFormat();
    setSourceMode(v => !v);
    closeSheets();
  }, [setInputFocused, clearSelected, closeFormat, setSourceMode, closeSheets]);

  const finishBlock = useCallback(() => {
    editorRef.current?.finish();
    closeSheets();
  }, [editorRef, closeSheets]);

  const handleToolbarDone = useCallback(() => {
    if (selectedMedia) clearSelected();
    else {
      editorRef.current?.finish();
      inputRef.current?.blur();
      Keyboard.dismiss();
    }
    closeFormat();
  }, [selectedMedia, clearSelected, editorRef, inputRef, closeFormat]);

  const openLink = useCallback(async (kind: 'tag' | 'note', value: string) => {
    if (isMediaMutation() || isLeaving()) return;
    Keyboard.dismiss();
    setTag(null);
    if (!(await flushSave())) return;
    if (kind === 'tag') {
      setTag(value);
      return;
    }
    if (value === noteId) return;
    try {
      const dest = await getNote(value);
      if (!dest || dest.workspaceId !== workspaceId) {
        showToast('Esta referencia ya no está disponible en el espacio.');
        return;
      }
      router.push({ pathname: '/nota/[id]', params: { id: dest.id, workspaceId, origen: 'nota' } });
    } catch {
      showToast('No se pudo abrir la referencia.');
    }
  }, [isMediaMutation, isLeaving, setTag, flushSave, noteId, workspaceId, showToast, router]);

  const openConnect = useCallback(async () => {
    closeSheets();
    clearActionError();
    try {
      if (!bodyRef.current.trim() && getAttachmentsCount() === 0) {
        showToast('Escribe algo primero en la nota.');
        return;
      }
      if (!(await flushSave())) return;
      if (!(await ensureNoteRow())) return;
      const wid = workspaceIdRef.current;
      if (!wid) return;
      const graph = await loadWorkspaceGraph(wid);
      setConnectData({ notes: graph.notes, edges: graph.edges });
      setConnectState({ sourceId: noteId });
      setSheet('connect');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo abrir las conexiones.');
    }
  }, [closeSheets, clearActionError, bodyRef, getAttachmentsCount, showToast, flushSave, ensureNoteRow, workspaceIdRef, noteId, setSheet]);

  const requestDeleteNote = useCallback(() => {
    dialog.confirm({
      title: 'Eliminar nota',
      message: '¿Eliminar esta nota? Se quitarán sus conexiones y adjuntos. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
      onConfirm: async () => {
        haptics.warning();
        await deleteCurrentNote();
      },
    });
  }, [dialog, deleteCurrentNote]);

  return {
    connectState,
    connectData,
    applyFormat,
    toggleTask,
    openLink,
    openConnect,
    requestDeleteNote,
    togglePreview,
    openFormat,
    toggleSource,
    finishBlock,
    applyWritingEdit,
    handleEditorFocus,
    handleEditorBlur,
    toggleFormat,
    handleToolbarDone,
  };
}
