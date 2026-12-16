import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { usePreventRemove, useRouter } from 'expo-router';
import type { Note } from '@/domain/types';
import {
  deleteNote,
  getNoteWithPlacement,
  noteExists,
  saveNote,
} from '@/infrastructure/db/repository';
import { deleteRelativeFiles } from '@/infrastructure/files/fileStore';
import { DocumentOperationHistory, type DocumentSelection } from '@/domain/documentOperations';
import { referencedAttachmentIds } from '@/domain/mediaTokens';
import { shouldDiscardDraft } from '@/features/editor/draftPolicy';
import { caretAfterTextChange } from '@/features/editor/caretTracking';
import { useHardwareBack } from '@/hooks/useHardwareBack';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
export type TextSelection = DocumentSelection;

const SAVE_DEBOUNCE_MS = 260;
const SAVING_HINT_MS = 400;

export interface UseNoteDocumentOptions {
  noteId: string;
  workspaceIdParam: string;
  xParam?: string;
  yParam?: string;
  /**
   * Registra el back físico Android dentro del hook. La pantalla lo desactiva
   * cuando necesita una cadena de prioridades propia (cerrar paletas, medios o
   * modos antes de salir).
   */
  handleHardwareBack?: boolean;
}

export interface NoteDocumentApi {
  loaded: boolean;
  loadError: string | null;
  /** Reintenta la carga inicial tras un error recuperable. */
  retryLoad?: () => void;
  workspaceId: string;
  workspaceIdRef: React.RefObject<string>;
  existingNote: Note | null;
  body: string;
  bodyRef: React.RefObject<string>;
  saveState: SaveState;
  saveError: string | null;
  canUndo: boolean;
  canRedo: boolean;
  forcedSelection: TextSelection | null;
  cursor: TextSelection | null;
  handleSelection: (selection: TextSelection) => void;
  handleBlur: () => void;
  applyDocumentEdit: (nextText: string, nextSel: TextSelection) => void;
  handleChangeText: (text: string) => void;
  performUndo: () => void;
  performRedo: () => void;
  kickSave: () => Promise<boolean>;
  flushSave: () => Promise<boolean>;
  ensureNoteRow: () => Promise<boolean>;
  prepareForAttachment: () => Promise<boolean>;
  getInsertionOffset: () => number;
  /** Selección vigente (o cursor al final si aún no hubo interacción) para inserciones que sustituyen. */
  getInsertionSelection: () => TextSelection;
  getSelection: () => TextSelection;
  rememberMedia: (text: string) => void;
  getKnownMediaIds: () => ReadonlySet<string>;
  forgetMedia: (attachmentId: string) => void;
  clearHistory: () => void;
  setAttachmentsCount: (count: number) => void;
  getAttachmentsCount: () => number;
  markMediaMutation: (active: boolean) => void;
  isMediaMutation: () => boolean;
  isLeaving: () => boolean;
  getPlacement: () => { x: number; y: number } | null;
  leaveScreen: () => void;
  handleBack: () => Promise<void>;
  deleteCurrentNote: () => Promise<void>;
}

/**
 * Carga, borrador durable, historial y salida segura de una nota.
 * El debounce conserva su calendario; el indicador «Guardando…» se muestra al
 * iniciar la escritura real o tras una pausa breve, nunca en cada pulsación.
 *
 * `usePreventRemove` solo se activa cuando hay trabajo pendiente (texto distinto
 * del guardado, medios sin publicar, escritura en curso o error pendiente). Una
 * nota limpia deja que el swipe-back interactivo de iOS haga el pop nativo sin
 * rebotar; con cambios se intercepta para vaciar la cola de guardado y, si
 * falla, permanecer en la nota con el banner de reintento.
 */
export function useNoteDocument({
  noteId,
  workspaceIdParam,
  xParam,
  yParam,
  handleHardwareBack = true,
}: UseNoteDocumentOptions): NoteDocumentApi {
  const router = useRouter();

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [workspaceId, setWorkspaceId] = useState(workspaceIdParam);
  const [existingNote, setExistingNote] = useState<Note | null>(null);
  const [body, setBody] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [forcedSelection, setForcedSelection] = useState<TextSelection | null>(null);
  const [cursor, setCursor] = useState<TextSelection | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [allowLeave, setAllowLeave] = useState(false);

  const workspaceIdRef = useRef(workspaceIdParam);
  const bodyRef = useRef('');
  const savedBodyRef = useRef('');
  const desiredRef = useRef('');
  const desiredDirtyRef = useRef(false);
  const savedExistsRef = useRef(false);
  const attachmentsCountRef = useRef(0);
  const knownMediaRef = useRef(new Set<string>());
  const unpublishedMediaRef = useRef(new Set<string>());
  const placementRef = useRef<{ x: number; y: number } | null>(null);
  const workerRef = useRef<Promise<boolean> | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leavingRef = useRef(false);
  const mediaMutationRef = useRef(false);
  const deletedRef = useRef(false);
  const unmountedRef = useRef(false);
  const selRef = useRef<TextSelection>({ start: 0, end: 0 });
  const hasSelectionRef = useRef(false);
  const forcedPendingRef = useRef(false);
  const historyRef = useRef(new DocumentOperationHistory());
  const allowLeaveRef = useRef(false);
  const disablePreventionRef = useRef<(() => void) | null>(null);

  const clearIndicatorTimer = useCallback(() => {
    if (indicatorTimerRef.current) {
      clearTimeout(indicatorTimerRef.current);
      indicatorTimerRef.current = null;
    }
  }, []);

  // -------------------------------------------------------------------------
  // Carga inicial
  // -------------------------------------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const record = await getNoteWithPlacement(noteId);
        if (!alive) return;
        deletedRef.current = false;
        desiredDirtyRef.current = false;
        leavingRef.current = false;
        historyRef.current.clear();
        setCanUndo(false);
        setCanRedo(false);
        selRef.current = { start: 0, end: 0 };
        hasSelectionRef.current = false;
        forcedPendingRef.current = false;
        setForcedSelection(null);
        setCursor(null);
        setSaveError(null);
        if (record) {
          workspaceIdRef.current = record.note.workspaceId;
          setWorkspaceId(record.note.workspaceId);
          setExistingNote(record.note);
          knownMediaRef.current = referencedAttachmentIds(record.note.body);
          unpublishedMediaRef.current.clear();
          bodyRef.current = record.note.body;
          savedBodyRef.current = record.note.body;
          desiredRef.current = record.note.body;
          savedExistsRef.current = true;
          setBody(record.note.body);
          setSaveState('saved');
        } else {
          workspaceIdRef.current = workspaceIdParam;
          setWorkspaceId(workspaceIdParam);
          setExistingNote(null);
          const px = Number(xParam);
          const py = Number(yParam);
          placementRef.current = xParam !== undefined && yParam !== undefined && Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
          savedExistsRef.current = false;
          knownMediaRef.current.clear();
          unpublishedMediaRef.current.clear();
          bodyRef.current = '';
          savedBodyRef.current = '';
          desiredRef.current = '';
          setBody('');
          setSaveState('idle');
        }
        setLoaded(true);
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'No se pudo abrir la nota.');
      }
    })();
    return () => { alive = false; };
  }, [noteId, xParam, yParam, workspaceIdParam, loadAttempt]);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setLoaded(false);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  // -------------------------------------------------------------------------
  // Guardado durable con debounce, serialización y reintento
  // -------------------------------------------------------------------------
  const kickSave = useCallback((): Promise<boolean> => {
    if (workerRef.current) return workerRef.current;
    const run = async (): Promise<boolean> => {
      while (desiredDirtyRef.current && !deletedRef.current) {
        desiredDirtyRef.current = false;
        const textToSave = desiredRef.current;
        const wid = workspaceIdRef.current;
        if (!wid) {
          desiredDirtyRef.current = true;
          if (!unmountedRef.current) {
            setSaveError('No se encontró el espacio de la nota.');
            setSaveState('error');
          }
          return false;
        }
        if (!savedExistsRef.current && !textToSave.trim() && attachmentsCountRef.current === 0) {
          if (!unmountedRef.current) setSaveState('idle');
          continue;
        }
        clearIndicatorTimer();
        if (!unmountedRef.current) setSaveState('saving');
        try {
          const initialPlacement = !savedExistsRef.current && placementRef.current
            ? { x: placementRef.current.x, y: placementRef.current.y, width: 208, height: 104 }
            : undefined;
          const managedMediaIds = [...unpublishedMediaRef.current];
          await saveNote({ id: noteId, workspaceId: wid, body: textToSave, initialPlacement, managedMediaIds });
          for (const id of managedMediaIds) unpublishedMediaRef.current.delete(id);
          savedExistsRef.current = true;
          savedBodyRef.current = textToSave;
          if (!unmountedRef.current && desiredRef.current === textToSave) {
            setSaveError(null);
            setSaveState('saved');
          }
        } catch (e) {
          desiredDirtyRef.current = true;
          if (!unmountedRef.current) {
            setSaveError(e instanceof Error ? e.message : 'No se guardó la nota.');
            setSaveState('error');
          }
          return false;
        }
      }
      return true;
    };
    let p: Promise<boolean>;
    p = run().finally(() => { if (workerRef.current === p) workerRef.current = null; });
    workerRef.current = p;
    return p;
  }, [noteId, clearIndicatorTimer]);

  const scheduleSave = useCallback((text: string) => {
    desiredRef.current = text;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    clearIndicatorTimer();
    const equalsSaved = text === savedBodyRef.current;
    if (equalsSaved && !workerRef.current && unpublishedMediaRef.current.size === 0) {
      desiredDirtyRef.current = false;
      setSaveError(null);
      setSaveState(savedExistsRef.current ? 'saved' : 'idle');
      return;
    }
    desiredDirtyRef.current = true;
    indicatorTimerRef.current = setTimeout(() => {
      indicatorTimerRef.current = null;
      if (!deletedRef.current && desiredDirtyRef.current && !unmountedRef.current) setSaveState('saving');
    }, SAVING_HINT_MS);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      if (!deletedRef.current) void kickSave();
    }, SAVE_DEBOUNCE_MS);
  }, [kickSave, clearIndicatorTimer]);

  const flushSave = useCallback(async (): Promise<boolean> => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    clearIndicatorTimer();
    const current = bodyRef.current;
    desiredRef.current = current;
    if (shouldDiscardDraft(current, attachmentsCountRef.current, savedExistsRef.current)) {
      desiredDirtyRef.current = false;
      return true;
    }
    if (current !== savedBodyRef.current || !savedExistsRef.current || unpublishedMediaRef.current.size > 0) desiredDirtyRef.current = true;
    if (desiredDirtyRef.current || workerRef.current) return await kickSave();
    return true;
  }, [kickSave, clearIndicatorTimer]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') void flushSave();
    });
    return () => sub.remove();
  }, [flushSave]);

  useEffect(() => {
    unmountedRef.current = false;
    const unpublishedMedia = unpublishedMediaRef.current;
    return () => {
      unmountedRef.current = true;
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (indicatorTimerRef.current) {
        clearTimeout(indicatorTimerRef.current);
        indicatorTimerRef.current = null;
      }
      if (!deletedRef.current) {
        if (bodyRef.current !== savedBodyRef.current || unpublishedMedia.size > 0) {
          desiredRef.current = bodyRef.current;
          desiredDirtyRef.current = true;
        }
        if (desiredDirtyRef.current && !workerRef.current) void kickSave();
      }
    };
  }, [kickSave]);

  // -------------------------------------------------------------------------
  // Historial: deshacer / rehacer
  // -------------------------------------------------------------------------
  const updateHistoryFlags = useCallback(() => {
    setCanUndo(historyRef.current.canUndo);
    setCanRedo(historyRef.current.canRedo);
  }, []);

  const rememberMedia = useCallback((text: string) => {
    for (const id of referencedAttachmentIds(text)) {
      if (!knownMediaRef.current.has(id)) {
        knownMediaRef.current.add(id);
        unpublishedMediaRef.current.add(id);
      }
    }
  }, []);

  const commitExternalText = useCallback((nextText: string, nextSel: TextSelection) => {
    rememberMedia(nextText);
    bodyRef.current = nextText;
    selRef.current = nextSel;
    forcedPendingRef.current = true;
    setForcedSelection(nextSel);
    setCursor(nextSel);
    setBody(nextText);
    scheduleSave(nextText);
  }, [rememberMedia, scheduleSave]);

  const applyDocumentEdit = useCallback((nextText: string, nextSel: TextSelection) => {
    const prev = bodyRef.current;
    if (nextText === prev) return;
    historyRef.current.record(prev, nextText, selRef.current, nextSel, 'explicit', Date.now());
    updateHistoryFlags();
    commitExternalText(nextText, nextSel);
  }, [commitExternalText, updateHistoryFlags]);

  const handleChangeText = useCallback((text: string) => {
    if (mediaMutationRef.current) return;
    const prev = bodyRef.current;
    if (text === prev) return;
    historyRef.current.record(prev, text, selRef.current, undefined, 'typing', Date.now());
    updateHistoryFlags();
    rememberMedia(text);
    // El cursor debe seguir al texto aunque Android no emita onSelectionChange por
    // cada pulsación; si lo emite, su posición exacta reemplaza a esta estimación.
    const caret = caretAfterTextChange(prev, text);
    selRef.current = caret;
    setCursor(caret);
    bodyRef.current = text;
    setBody(text);
    scheduleSave(text);
  }, [rememberMedia, scheduleSave, updateHistoryFlags]);

  const performUndo = useCallback(() => {
    if (mediaMutationRef.current) return;
    const entry = historyRef.current.undo(bodyRef.current);
    updateHistoryFlags();
    if (entry) commitExternalText(entry.text, entry.selection);
  }, [commitExternalText, updateHistoryFlags]);

  const performRedo = useCallback(() => {
    if (mediaMutationRef.current) return;
    const entry = historyRef.current.redo(bodyRef.current);
    updateHistoryFlags();
    if (entry) commitExternalText(entry.text, entry.selection);
  }, [commitExternalText, updateHistoryFlags]);

  const clearHistory = useCallback(() => {
    historyRef.current.clear();
    updateHistoryFlags();
  }, [updateHistoryFlags]);

  const forgetMedia = useCallback((attachmentId: string) => {
    knownMediaRef.current.delete(attachmentId);
    unpublishedMediaRef.current.delete(attachmentId);
  }, []);

  const getKnownMediaIds = useCallback(() => knownMediaRef.current, []);

  // -------------------------------------------------------------------------
  // Nota persistente, ediciones externas y salida
  // -------------------------------------------------------------------------
  const setAttachmentsCount = useCallback((count: number) => {
    attachmentsCountRef.current = count;
  }, []);

  const getAttachmentsCount = useCallback(() => attachmentsCountRef.current, []);

  const markMediaMutation = useCallback((active: boolean) => {
    mediaMutationRef.current = active;
  }, []);

  const isMediaMutation = useCallback(() => mediaMutationRef.current, []);

  const isLeaving = useCallback(() => leavingRef.current, []);

  const getInsertionOffset = useCallback(() => (
    hasSelectionRef.current ? Math.min(selRef.current.end, bodyRef.current.length) : bodyRef.current.length
  ), []);

  const getInsertionSelection = useCallback((): TextSelection => {
    const length = bodyRef.current.length;
    if (!hasSelectionRef.current) return { start: length, end: length };
    const low = Math.max(0, Math.min(Math.min(selRef.current.start, selRef.current.end), length));
    const high = Math.max(low, Math.min(Math.max(selRef.current.start, selRef.current.end), length));
    return { start: low, end: high };
  }, []);

  const getSelection = useCallback(() => selRef.current, []);

  const getPlacement = useCallback(() => (
    placementRef.current ? { x: placementRef.current.x, y: placementRef.current.y } : null
  ), []);

  const ensureNoteRow = useCallback(async (): Promise<boolean> => {
    const wid = workspaceIdRef.current;
    if (!wid) return false;
    if (savedExistsRef.current) return true;
    if (await noteExists(noteId)) {
      savedExistsRef.current = true;
      return true;
    }
    const placement = placementRef.current ? { x: placementRef.current.x, y: placementRef.current.y, width: 208, height: 104 } : undefined;
    await saveNote({ id: noteId, workspaceId: wid, body: bodyRef.current, initialPlacement: placement });
    savedExistsRef.current = true;
    savedBodyRef.current = bodyRef.current;
    desiredRef.current = bodyRef.current;
    desiredDirtyRef.current = false;
    if (!unmountedRef.current) {
      setSaveState('saved');
      setSaveError(null);
    }
    return true;
  }, [noteId]);

  const prepareForAttachment = useCallback(async (): Promise<boolean> => {
    const ok = await flushSave();
    if (!ok) return false;
    return await ensureNoteRow();
  }, [flushSave, ensureNoteRow]);

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const runLeavePreparation = useCallback(async (): Promise<boolean> => {
    if (leavingRef.current || mediaMutationRef.current) return false;
    leavingRef.current = true;
    try {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      clearIndicatorTimer();
      if (workerRef.current) await workerRef.current.catch(() => false);
      if (!savedExistsRef.current && await noteExists(noteId)) savedExistsRef.current = true;
      const current = bodyRef.current;
      // A blank, never-persisted draft can be discarded. Existing notes may
      // have edges or attachments even when their text is empty.
      if (!savedExistsRef.current && !current.trim() && attachmentsCountRef.current === 0) {
        desiredDirtyRef.current = false;
        deletedRef.current = true; // Prevent unmount cleanup from recreating this draft.
        return true;
      }
      const ok = await flushSave();
      if (!ok) {
        leavingRef.current = false;
        return false;
      }
      return true;
    } catch (e) {
      leavingRef.current = false;
      if (!unmountedRef.current) {
        setSaveError(e instanceof Error ? e.message : 'No se guardó la nota.');
        setSaveState('error');
      }
      return false;
    }
  }, [flushSave, noteId, clearIndicatorTimer]);

  const handlePreventedRemove = useCallback(({ repeat }: { repeat: () => void }) => {
    void (async () => {
      if (allowLeaveRef.current) {
        repeat();
        return;
      }
      const ok = await runLeavePreparation();
      if (!ok) return;
      allowLeaveRef.current = true;
      setAllowLeave(true);
      repeat();
    })();
  }, [runLeavePreparation]);

  // Solo se bloquea la salida mientras queda trabajo por persistir. La nota
  // limpia conserva el gesto nativo de swipe-back de iOS.
  const hasPendingWork =
    body !== savedBodyRef.current ||
    desiredDirtyRef.current ||
    unpublishedMediaRef.current.size > 0 ||
    saveState === 'saving' ||
    saveState === 'error';
  const preventRemove = loaded && !allowLeave && hasPendingWork;
  const disablePrevention = usePreventRemove(preventRemove, handlePreventedRemove);
  disablePreventionRef.current = disablePrevention;

  const handleBack = useCallback(async () => {
    if (leavingRef.current || mediaMutationRef.current) return;
    const ok = await runLeavePreparation();
    if (!ok) return;
    allowLeaveRef.current = true;
    disablePreventionRef.current?.();
    setAllowLeave(true);
    leaveScreen();
  }, [runLeavePreparation, leaveScreen]);

  useHardwareBack(
    useCallback(() => {
      void handleBack();
      return true;
    }, [handleBack]),
    handleHardwareBack && loaded && !allowLeave,
  );

  const deleteCurrentNote = useCallback(async () => {
    const wid = workspaceIdRef.current;
    if (!wid) throw new Error('No se encontró el espacio de la nota.');
    deletedRef.current = true;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    clearIndicatorTimer();
    desiredDirtyRef.current = false;
    try {
      if (workerRef.current) await workerRef.current.catch(() => false);
      if (savedExistsRef.current || (await noteExists(noteId))) {
        const res = await deleteNote(noteId, wid);
        deleteRelativeFiles(res.localUris);
      }
      allowLeaveRef.current = true;
      disablePreventionRef.current?.();
      setAllowLeave(true);
      leaveScreen();
    } catch (e) {
      deletedRef.current = false;
      desiredDirtyRef.current = bodyRef.current !== savedBodyRef.current || unpublishedMediaRef.current.size > 0;
      if (desiredDirtyRef.current) void kickSave();
      throw e instanceof Error ? e : new Error('Intenta de nuevo.');
    }
  }, [noteId, leaveScreen, clearIndicatorTimer, kickSave]);

  const handleSelection = useCallback((selection: TextSelection) => {
    hasSelectionRef.current = true;
    selRef.current = selection;
    setCursor(selection);
    if (forcedPendingRef.current) {
      forcedPendingRef.current = false;
      setForcedSelection(null);
    }
  }, []);

  const handleBlur = useCallback(() => {
    historyRef.current.breakGroup();
    void flushSave();
  }, [flushSave]);

  return {
    loaded,
    loadError,
    retryLoad,
    workspaceId,
    workspaceIdRef,
    existingNote,
    body,
    bodyRef,
    saveState,
    saveError,
    canUndo,
    canRedo,
    forcedSelection,
    cursor,
    handleSelection,
    handleBlur,
    applyDocumentEdit,
    handleChangeText,
    performUndo,
    performRedo,
    kickSave,
    flushSave,
    ensureNoteRow,
    prepareForAttachment,
    getInsertionOffset,
    getInsertionSelection,
    getSelection,
    rememberMedia,
    getKnownMediaIds,
    forgetMedia,
    clearHistory,
    setAttachmentsCount,
    getAttachmentsCount,
    markMediaMutation,
    isMediaMutation,
    isLeaving,
    getPlacement,
    leaveScreen,
    handleBack,
    deleteCurrentNote,
  };
}

