import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Attachment, SketchDocument } from '@/domain/types';
import {
  cloneSketch,
  createEmptySketch,
  sketchIsEmpty,
} from '@/domain/sketch';
import { createSketchForNote, loadSketchForEdit, persistSketch } from '@/application/attachments';
import { noteExists, saveNote } from '@/infrastructure/db/repository';
import * as haptics from '@/design/haptics';
import { MAX_HISTORY, type SaveState } from './sketchScreenTypes';

export interface UseSketchDocumentOptions {
  routeId: string;
  isNew: boolean;
  workspaceId?: string;
  noteId?: string;
  x?: string;
  y?: string;
}

export interface SketchDocumentApi {
  loaded: boolean;
  loadError: string | null;
  doc: SketchDocument;
  docRef: RefObject<SketchDocument>;
  saveState: SaveState;
  saveError: string | null;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** Aplica una operación confirmada: historial + persistencia. */
  commitDoc: (next: SketchDocument) => void;
  /** Cambios transitorios (borrador/arrastre): sin historial ni guardado aún. */
  applyLiveDoc: (next: SketchDocument) => void;
  /** Cierra una edición transitoria: un único paso de historial + guardado. */
  commitLiveEdit: (before: SketchDocument) => void;
  /**
   * Vacía trazos y figuras conservando el tamaño de la hoja. Guarda un único
   * paso de historial para poder deshacerlo; si ya está vacío no hace nada.
   */
  clearSketch: () => boolean;
  performUndo: () => void;
  performRedo: () => void;
  schedulePersist: (target: SketchDocument) => void;
  retryPersist: () => Promise<boolean>;
  kickPersist: () => Promise<boolean>;
  flush: () => Promise<boolean>;
  canSkipPersist: () => boolean;
  /** Descarta cambios pendientes (salir sin guardar): cancela debounce y evita el vaciado al desmontar. */
  discardPending: () => void;
}

/** Ventana de agrupación de escrituras: cubre trazos consecutivos sin acumular latencia. */
const PERSIST_DEBOUNCE_MS = 350;

/** Carga, historial y persistencia serializada del documento de boceto. */
export function useSketchDocument({
  routeId,
  isNew,
  workspaceId,
  noteId,
  x,
  y,
}: UseSketchDocumentOptions): SketchDocumentApi {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [doc, setDoc] = useState<SketchDocument>(() => createEmptySketch());
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const docRef = useRef<SketchDocument>(doc);
  const persistedDocRef = useRef<SketchDocument>(doc);
  const workspaceIdRef = useRef('');
  const noteIdRef = useRef('');
  const placementRef = useRef<{ x: number; y: number } | null>(null);
  const attachmentRef = useRef<Attachment | null>(null);
  const undoStackRef = useRef<SketchDocument[]>([]);
  const redoStackRef = useRef<SketchDocument[]>([]);
  const persistDesiredRef = useRef<SketchDocument | null>(null);
  const persistWorkerRef = useRef<Promise<boolean> | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kickPersistRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));
  const hadErrorRef = useRef(false);
  const discardedRef = useRef(false);
  const unmountedRef = useRef(false);

  const syncDirty = useCallback(() => {
    const next = docRef.current !== persistedDocRef.current;
    if (!unmountedRef.current) setDirty((prev) => (prev === next ? prev : next));
  }, []);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearDebounce();
      if (discardedRef.current) {
        persistDesiredRef.current = null;
        return;
      }
      const current = docRef.current;
      const pending =
        current !== persistedDocRef.current ||
        persistDesiredRef.current !== null ||
        persistWorkerRef.current !== null;
      if (!pending) return;
      if (!attachmentRef.current && sketchIsEmpty(current) && !persistWorkerRef.current) {
        persistedDocRef.current = current;
        persistDesiredRef.current = null;
        return;
      }
      // Vaciar al desmontar para no perder trazos aún dentro del debounce.
      persistDesiredRef.current = current;
      void kickPersistRef.current();
    };
  }, [clearDebounce]);

  // -------------------------------------------------------------------------
  // Carga inicial
  // -------------------------------------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (isNew) {
          workspaceIdRef.current = workspaceId ?? '';
          noteIdRef.current = noteId ?? '';
          const hasX = x !== undefined && x !== '';
          const hasY = y !== undefined && y !== '';
          const px = hasX ? Number(x) : Number.NaN;
          const py = hasY ? Number(y) : Number.NaN;
          placementRef.current = Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
          const empty = createEmptySketch();
          docRef.current = empty;
          persistedDocRef.current = empty;
          if (alive) {
            setDoc(empty);
            setSaveState('idle');
            setDirty(false);
            setLoaded(true);
          }
        } else {
          const record = await loadSketchForEdit(routeId);
          if (!alive) return;
          if (!record) {
            setLoadError('El boceto ya no existe o fue eliminado.');
            return;
          }
          workspaceIdRef.current = record.attachment.workspaceId;
          noteIdRef.current = record.attachment.noteId;
          attachmentRef.current = record.attachment;
          docRef.current = record.doc;
          persistedDocRef.current = record.doc;
          setDoc(record.doc);
          setSaveState('saved');
          setDirty(false);
          setLoaded(true);
        }
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el boceto.');
      }
    })();
    return () => { alive = false; };
  }, [routeId, isNew, workspaceId, noteId, x, y]);

  // -------------------------------------------------------------------------
  // Persistencia serializada
  // -------------------------------------------------------------------------
  const kickPersist = useCallback((): Promise<boolean> => {
    /**
     * Si ya hay un trabajador, se encadena a él. Al terminar, si llegó un
     * objetivo nuevo justo después de que el bucle saliera, se drena otra vez
     * para no devolver `true` con cambios aún sin escribir.
     */
    const drain = (): Promise<boolean> => {
      const active = persistWorkerRef.current;
      if (active) {
        return active.then((ok) => {
          if (!ok) return false;
          return persistDesiredRef.current ? drain() : true;
        });
      }
      const run = async (): Promise<boolean> => {
        while (persistDesiredRef.current) {
          const target = persistDesiredRef.current;
          persistDesiredRef.current = null;
          if (target === persistedDocRef.current) continue;
          if (!attachmentRef.current && sketchIsEmpty(target)) {
            persistedDocRef.current = target;
            syncDirty();
            if (!unmountedRef.current) {
              setSaveError(null);
              setSaveState('saved');
            }
            continue;
          }
          if (!unmountedRef.current) {
            setSaveState('saving');
            setSaveError(null);
          }
          try {
            let att = attachmentRef.current;
            if (!att) {
              const wid = workspaceIdRef.current;
              const nid = noteIdRef.current;
              if (!wid || !nid) throw new Error('Falta la nota de origen del boceto.');
              if (!(await noteExists(nid))) {
                const placement = placementRef.current
                  ? { x: placementRef.current.x, y: placementRef.current.y, width: 208, height: 104 }
                  : undefined;
                await saveNote({ id: nid, workspaceId: wid, body: '', initialPlacement: placement });
              }
              const created = await createSketchForNote(wid, nid, target);
              att = created.attachment;
              attachmentRef.current = att;
            } else {
              attachmentRef.current = await persistSketch(att, target);
            }
            persistedDocRef.current = target;
            syncDirty();
            if (!unmountedRef.current && !persistDesiredRef.current) {
              setSaveError(null);
              setSaveState('saved');
              if (hadErrorRef.current) {
                hadErrorRef.current = false;
                haptics.success();
              }
            }
          } catch (e) {
            persistDesiredRef.current = persistDesiredRef.current ?? target;
            hadErrorRef.current = true;
            if (!unmountedRef.current) {
              setSaveError(e instanceof Error && e.message ? e.message : 'No se pudo guardar el boceto.');
              setSaveState('error');
            }
            return false;
          }
        }
        return true;
      };
      let p: Promise<boolean>;
      p = run()
        .catch(() => false)
        .finally(() => {
          if (persistWorkerRef.current === p) persistWorkerRef.current = null;
        });
      persistWorkerRef.current = p;
      return p;
    };
    return drain();
  }, [syncDirty]);
  kickPersistRef.current = kickPersist;

  const schedulePersist = useCallback((target: SketchDocument) => {
    discardedRef.current = false;
    persistDesiredRef.current = target;
    clearDebounce();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void kickPersist();
    }, PERSIST_DEBOUNCE_MS);
  }, [clearDebounce, kickPersist]);

  const updateHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const pushUndoSnapshot = useCallback((snapshot: SketchDocument) => {
    undoStackRef.current.push(cloneSketch(snapshot));
    if (undoStackRef.current.length > MAX_HISTORY) undoStackRef.current.shift();
  }, []);

  const commitDoc = useCallback((next: SketchDocument) => {
    const prev = docRef.current;
    if (next === prev) return;
    pushUndoSnapshot(prev);
    redoStackRef.current = [];
    updateHistoryFlags();
    docRef.current = next;
    setDoc(next);
    syncDirty();
    schedulePersist(next);
  }, [pushUndoSnapshot, schedulePersist, syncDirty, updateHistoryFlags]);

  const applyLiveDoc = useCallback((next: SketchDocument) => {
    if (next === docRef.current) return;
    docRef.current = next;
    setDoc(next);
    syncDirty();
  }, [syncDirty]);

  const commitLiveEdit = useCallback((before: SketchDocument) => {
    pushUndoSnapshot(before);
    redoStackRef.current = [];
    updateHistoryFlags();
    syncDirty();
    schedulePersist(docRef.current);
  }, [pushUndoSnapshot, schedulePersist, syncDirty, updateHistoryFlags]);

  const clearSketch = useCallback((): boolean => {
    const current = docRef.current;
    if (sketchIsEmpty(current)) return false;
    const empty: SketchDocument = { ...createEmptySketch(), width: current.width, height: current.height };
    // commitDoc apila la instantánea previa, limpia rehacer y programa el guardado.
    commitDoc(empty);
    return true;
  }, [commitDoc]);

  const performUndo = useCallback(() => {
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    redoStackRef.current.push(cloneSketch(docRef.current));
    updateHistoryFlags();
    docRef.current = entry;
    setDoc(entry);
    syncDirty();
    schedulePersist(entry);
  }, [schedulePersist, syncDirty, updateHistoryFlags]);

  const performRedo = useCallback(() => {
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    undoStackRef.current.push(cloneSketch(docRef.current));
    updateHistoryFlags();
    docRef.current = entry;
    setDoc(entry);
    syncDirty();
    schedulePersist(entry);
  }, [schedulePersist, syncDirty, updateHistoryFlags]);

  const retryPersist = useCallback((): Promise<boolean> => {
    clearDebounce();
    discardedRef.current = false;
    persistDesiredRef.current = docRef.current;
    return kickPersist();
  }, [clearDebounce, kickPersist]);

  const flush = useCallback((): Promise<boolean> => {
    clearDebounce();
    discardedRef.current = false;
    const current = docRef.current;
    if (!attachmentRef.current && sketchIsEmpty(current) && !persistWorkerRef.current) {
      persistedDocRef.current = current;
      persistDesiredRef.current = null;
      syncDirty();
      return Promise.resolve(true);
    }
    if (current !== persistedDocRef.current || persistDesiredRef.current || persistWorkerRef.current) {
      // El objetivo final es siempre el documento vigente: si hay una
      // escritura anterior en curso, el bucle la sustituirá después.
      persistDesiredRef.current = current;
      return kickPersist();
    }
    return Promise.resolve(true);
  }, [clearDebounce, kickPersist, syncDirty]);

  const canSkipPersist = useCallback((): boolean => {
    return !attachmentRef.current && sketchIsEmpty(docRef.current);
  }, []);

  const discardPending = useCallback(() => {
    clearDebounce();
    persistDesiredRef.current = null;
    discardedRef.current = true;
  }, [clearDebounce]);

  return {
    loaded,
    loadError,
    doc,
    docRef,
    saveState,
    saveError,
    dirty,
    canUndo,
    canRedo,
    commitDoc,
    applyLiveDoc,
    commitLiveEdit,
    clearSketch,
    performUndo,
    performRedo,
    schedulePersist,
    retryPersist,
    kickPersist,
    flush,
    canSkipPersist,
    discardPending,
  };
}
