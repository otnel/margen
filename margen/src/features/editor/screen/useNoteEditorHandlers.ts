import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, TextInput } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { ImperativeRouter } from 'expo-router';
import type { DialogContextValue } from '@/components/Dialog';
import type { ToastOptions } from '@/components/Toast';
import * as haptics from '@/design/haptics';
import { motion } from '@/design/tokens';
import { newId } from '@/domain/ids';
import { applyMarkdownFormat, type FormatResult, type MarkdownFormatAction } from '@/domain/markdown';
import { referencedAttachmentIds } from '@/domain/mediaTokens';
import { insertTemplate } from '@/domain/templates';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { deleteNote, getNote, getNoteWithPlacement, loadWorkspaceGraph, saveNote } from '@/infrastructure/db/repository';
import { DEFAULT_NOTE_WIDTH } from '@/features/canvas/screen/constants';
import { buildDetachedThought, detachedPlacement } from '@/features/editor/detachThought';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { formatSpanishDate } from './noteTools';
import type { NoteDocumentApi } from './useNoteDocument';
import type { NoteMediaApi } from './useNoteMedia';
import type { EditorUiState } from './useEditorUiState';
import { selectedFragment } from './DetachActionBar';
import { afterSheetClose } from './sheetTransition';

/** Espera a que la hoja termine su salida antes de devolver el foco al editor. */
const FOCUS_RESTORE_DELAY_MS = motion.feedback + 60;
/** Desplazamiento de una nota duplicada respecto a la original. */
const DUPLICATE_OFFSET = 32;

export interface UseNoteEditorHandlersOptions {
  noteId: string;
  doc: NoteDocumentApi;
  media: NoteMediaApi;
  ui: EditorUiState;
  editorRef: RefObject<InlineEditorHandle | null>;
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  router: ImperativeRouter;
  dialog: DialogContextValue;
  showToast: (message: string, options?: ToastOptions) => void;
  /** Indica si hay una hoja o búsqueda abierta para esperar su salida antes de navegar. */
  sheetOpen?: boolean;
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
  openTemplates: () => void;
  openNoteInfo: () => void;
  openOutline: () => void;
  applyTemplate: (templateId: string) => void;
  insertTodayDate: () => void;
  copyMarkdown: () => Promise<void>;
  duplicateNote: () => Promise<void>;
  /** Verdadero mientras se crea la nota desprendida (evita dobles envíos). */
  detaching: boolean;
  detachSelection: () => Promise<void>;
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
  sheetOpen = false,
}: UseNoteEditorHandlersOptions): NoteEditorHandlers {
  const sheetOpenRef = useRef(sheetOpen);
  sheetOpenRef.current = sheetOpen;
  const aliveRef = useRef(true);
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
    getInsertionOffset,
    getInsertionSelection,
    getPlacement,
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
  const [detaching, setDetaching] = useState(false);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duplicatingRef = useRef(false);
  const detachingRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, []);

  const scheduleFocusRestore = useCallback(() => {
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      focusTimerRef.current = null;
      if (isLeaving()) return;
      if (sourceMode) inputRef.current?.focus();
      else editorRef.current?.focus();
    }, FOCUS_RESTORE_DELAY_MS);
  }, [isLeaving, sourceMode, inputRef, editorRef]);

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

  const openTemplates = useCallback(() => setSheet('templates'), [setSheet]);
  const openNoteInfo = useCallback(() => setSheet('note-info'), [setSheet]);
  const openOutline = useCallback(() => setSheet('outline'), [setSheet]);

  const applyTemplate = useCallback((templateId: string) => {
    if (isMediaMutation() || isLeaving()) return;
    const current = bodyRef.current;
    const result = insertTemplate(current, getInsertionSelection(), templateId);
    if (!result) {
      showToast('La plantilla no está disponible.');
      return;
    }
    if (result.text !== current) {
      // En edición por bloques, activa el editor antes de editar para conservar la selección devuelta.
      if (!sourceMode) editorRef.current?.focus();
      applyDocumentEdit(result.text, result.selection);
      haptics.selection();
    }
    closeSheets();
    scheduleFocusRestore();
  }, [
    isMediaMutation, isLeaving, bodyRef, getInsertionSelection, showToast, sourceMode,
    editorRef, applyDocumentEdit, closeSheets, scheduleFocusRestore,
  ]);

  const insertTodayDate = useCallback(() => {
    if (isMediaMutation() || isLeaving()) return;
    const current = bodyRef.current;
    const dateLabel = formatSpanishDate(new Date());
    if (!dateLabel) return;
    const at = Math.max(0, Math.min(getInsertionOffset(), current.length));
    const next = current.slice(0, at) + dateLabel + current.slice(at);
    const caret = at + dateLabel.length;
    if (!sourceMode) editorRef.current?.focus();
    applyDocumentEdit(next, { start: caret, end: caret });
    haptics.selection();
    closeSheets();
    scheduleFocusRestore();
  }, [
    isMediaMutation, isLeaving, bodyRef, getInsertionOffset, sourceMode,
    editorRef, applyDocumentEdit, closeSheets, scheduleFocusRestore,
  ]);

  const copyMarkdown = useCallback(async () => {
    try {
      const copied = await Clipboard.setStringAsync(bodyRef.current);
      if (copied === false) throw new Error('No se pudo copiar.');
      closeSheets();
      showToast('Markdown copiado al portapapeles.');
    } catch {
      showToast('No se pudo copiar el Markdown.');
    }
  }, [bodyRef, closeSheets, showToast]);

  const duplicateNote = useCallback(async () => {
    if (isMediaMutation() || isLeaving() || duplicatingRef.current) return;
    const hadSheet = sheetOpenRef.current;
    const current = bodyRef.current;
    const wid = workspaceIdRef.current;
    if (!wid) {
      showToast('No se encontró el espacio de la nota.');
      return;
    }
    if (referencedAttachmentIds(current).size > 0) {
      showToast('Las notas con medios adjuntos todavía no se pueden duplicar.');
      return;
    }
    if (!current.trim()) {
      showToast('Escribe algo primero en la nota.');
      return;
    }
    duplicatingRef.current = true;
    try {
      if (!(await flushSave())) {
        showToast('No se guardó la nota antes de duplicarla.');
        return;
      }
      const record = await getNoteWithPlacement(noteId);
      const fallback = getPlacement();
      const base = record?.placement ?? (fallback ? { x: fallback.x, y: fallback.y, width: 208, height: 104 } : null);
      const copyId = newId('note');
      const initialPlacement = base
        ? { x: base.x + DUPLICATE_OFFSET, y: base.y + DUPLICATE_OFFSET, width: base.width, height: base.height }
        : undefined;
      await saveNote({ id: copyId, workspaceId: wid, body: current, initialPlacement });
      closeSheets();
      await afterSheetClose(hadSheet);
      if (!aliveRef.current) return;
      showToast('Nota duplicada.');
      router.push({ pathname: '/nota/[id]', params: { id: copyId, workspaceId: wid, origen: 'nota' } });
    } catch (e) {
      showToast(e instanceof Error && e.message.trim() ? e.message : 'No se pudo duplicar la nota.');
    } finally {
      duplicatingRef.current = false;
    }
  }, [
    isMediaMutation, isLeaving, bodyRef, workspaceIdRef, showToast, flushSave, noteId,
    getPlacement, closeSheets, router,
  ]);

  const detachSelection = useCallback(async () => {
    if (isMediaMutation() || isLeaving() || detachingRef.current) return;
    const currentBody = bodyRef.current;
    // Se captura la selección antes de cualquier espera: los offsets pertenecen
    // al texto vigente y la nota fuente no se modifica en ningún caso.
    const selectedText = selectedFragment(currentBody, getSelection());
    if (!selectedText) return;
    const wid = workspaceIdRef.current;
    if (!wid) {
      showToast('No se encontró el espacio de la nota.');
      return;
    }
    const thought = buildDetachedThought(selectedText, { id: noteId, body: currentBody });
    if (!thought) {
      showToast('No hay texto suficiente para desprender.');
      return;
    }
    const hadSheet = sheetOpenRef.current;
    if (hadSheet) closeSheets();
    detachingRef.current = true;
    setDetaching(true);
    try {
      // La fuente se persiste primero: el enlace `nota://` queda respaldado por
      // una fila real aunque el usuario abandone justo después.
      if (!(await flushSave()) || !(await ensureNoteRow())) {
        if (aliveRef.current) showToast('No se guardó la nota antes de desprender.');
        return;
      }
      let sourcePlacement: { x: number; y: number; width?: number; height?: number } = { x: 0, y: 0 };
      const fallback = getPlacement();
      if (fallback) sourcePlacement = { x: fallback.x, y: fallback.y };
      try {
        const record = await getNoteWithPlacement(noteId);
        if (record) {
          sourcePlacement = {
            x: record.placement.x,
            y: record.placement.y,
            width: record.placement.width,
            height: record.placement.height,
          };
        }
      } catch {
        // La colocación es opcional: sin registro se conserva la posición local o el origen.
      }
      const spot = detachedPlacement(sourcePlacement);
      const detachedId = newId('note');
      await saveNote({
        id: detachedId,
        workspaceId: wid,
        body: thought.body,
        initialPlacement: { x: spot.x, y: spot.y, width: DEFAULT_NOTE_WIDTH, height: 104 },
      });
      if (hadSheet) await afterSheetClose(hadSheet);
      if (!aliveRef.current) return;
      haptics.success();
      showToast('Pensamiento desprendido.', {
        actionLabel: 'Deshacer',
        onAction: () => {
          void (async () => {
            try {
              await deleteNote(detachedId, wid);
              showToast('Pensamiento descartado.');
            } catch {
              showToast('No se pudo deshacer. Elimina la nota desde el lienzo.');
            }
          })();
        },
      });
    } catch (e) {
      if (aliveRef.current) {
        showToast(e instanceof Error && e.message.trim() ? e.message : 'No se pudo desprender el pensamiento.');
      }
    } finally {
      detachingRef.current = false;
      if (aliveRef.current) setDetaching(false);
    }
  }, [
    isMediaMutation, isLeaving, bodyRef, getSelection, workspaceIdRef, noteId, showToast,
    closeSheets, flushSave, ensureNoteRow, getPlacement,
  ]);

  const openLink = useCallback(async (kind: 'tag' | 'note', value: string) => {
    if (isMediaMutation() || isLeaving()) return;
    const hadSheet = sheetOpenRef.current;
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
      if (!aliveRef.current) return;
      if (!dest || dest.workspaceId !== workspaceId) {
        showToast('Esta referencia ya no está disponible en el espacio.');
        return;
      }
      await afterSheetClose(hadSheet);
      if (!aliveRef.current) return;
      router.push({ pathname: '/nota/[id]', params: { id: dest.id, workspaceId, origen: 'nota' } });
    } catch {
      showToast('No se pudo abrir la referencia.');
    }
  }, [isMediaMutation, isLeaving, setTag, flushSave, noteId, workspaceId, showToast, router]);

  const openConnect = useCallback(async () => {
    const hadSheet = sheetOpenRef.current;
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
      if (!aliveRef.current) return;
      await afterSheetClose(hadSheet);
      if (!aliveRef.current) return;
      setConnectData({ notes: graph.notes, edges: graph.edges });
      setConnectState({ sourceId: noteId });
      setSheet('connect');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo abrir las conexiones.');
    }
  }, [closeSheets, clearActionError, bodyRef, getAttachmentsCount, showToast, flushSave, ensureNoteRow, workspaceIdRef, noteId, setSheet]);

  const requestDeleteNote = useCallback(() => {
    const hadSheet = sheetOpenRef.current;
    closeSheets();
    const openConfirm = () => {
      if (!aliveRef.current) return;
      dialog.confirm({
        title: 'Eliminar nota',
        message: '¿Eliminar esta nota? Se quitarán sus conexiones y adjuntos. Esta acción no se puede deshacer.',
        confirmLabel: 'Eliminar',
        cancelLabel: 'Cancelar',
        destructive: true,
        onConfirm: async () => {
          await deleteCurrentNote();
        },
      });
    };
    if (hadSheet) void afterSheetClose(true).then(openConfirm);
    else openConfirm();
  }, [dialog, deleteCurrentNote, closeSheets]);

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
    openTemplates,
    openNoteInfo,
    openOutline,
    applyTemplate,
    insertTodayDate,
    copyMarkdown,
    duplicateNote,
    detaching,
    detachSelection,
  };
}
