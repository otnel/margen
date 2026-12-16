import { useCallback, useEffect, useRef, useState } from 'react';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import type { RelationPopoverState } from '@/features/canvas/RelationPopover';
import type { LensId } from '@/features/lenses/lensPresentation';
import { LOCATED_HIGHLIGHT_MS } from './constants';
import type {
  ConnectDragState,
  ConnectModeState,
  ConnectState,
  ExportConfigState,
  NoteMenuState,
  SheetName,
  SuggestionFlowState,
} from './types';

/**
 * Estado transitorio del lienzo (selección, menús, conexión, hojas, etc.) y
 * refs compartidas síncronas. `resetTransient()` deja el lienzo limpio al
 * cambiar de espacio, al recargar o al desmontar la ruta.
 */
export function useCanvasState() {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const [suggestionFlow, setSuggestionFlow] = useState<SuggestionFlowState>(null);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [searchTag, setSearchTag] = useState<string | null>(null);
  const [statsNoteId, setStatsNoteId] = useState<string | null>(null);
  const [noteMenu, setNoteMenu] = useState<NoteMenuState | null>(null);
  const [locatedNoteId, setLocatedNoteId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState<ConnectModeState>(null);
  const [connectDrag, setConnectDrag] = useState<ConnectDragState>(null);
  const [relationPopover, setRelationPopover] = useState<RelationPopoverState | null>(null);
  const [connectionsNoteId, setConnectionsNoteId] = useState<string | null>(null);
  const [focusedEdgeId, setFocusedEdgeId] = useState<string | null>(null);
  const [connectState, setConnectState] = useState<ConnectState>(null);
  const [exportConfig, setExportConfig] = useState<ExportConfigState>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  // Lente de pensamiento activa: solo cambia el énfasis visual, nunca el contenido ni las posiciones.
  const [lens, setLensState] = useState<LensId>('explorar');
  const setLens = useCallback((next: LensId) => setLensState(next), []);

  const workspaceIdRef = useRef<string | null>(null);
  /** Espejo síncrono de `loading` para guards en callbacks. */
  const loadingRef = useRef(false);
  const notesRef = useRef<NoteWithPlacement[]>([]);
  const edgesRef = useRef<Edge[]>([]);
  const selectedRef = useRef<Set<string>>(new Set());
  const selectionModeRef = useRef(false);
  const movingNoteIdRef = useRef<string | null>(null);
  const suggestionFlowRef = useRef<SuggestionFlowState>(null);
  const menuPointRef = useRef<{ x: number; y: number } | null>(null);
  const locateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { selectedRef.current = selectedIds; }, [selectedIds]);
  useEffect(() => { selectionModeRef.current = selectionMode; }, [selectionMode]);
  useEffect(() => { movingNoteIdRef.current = movingNoteId; }, [movingNoteId]);
  useEffect(() => { suggestionFlowRef.current = suggestionFlow; }, [suggestionFlow]);

  const clearLocateTimer = useCallback(() => {
    if (locateTimer.current) clearTimeout(locateTimer.current);
    locateTimer.current = null;
  }, []);

  const clearLocatedNote = useCallback(() => {
    clearLocateTimer();
    setLocatedNoteId(null);
  }, [clearLocateTimer]);

  const markLocated = useCallback((noteId: string) => {
    clearLocateTimer();
    setLocatedNoteId(noteId);
    locateTimer.current = setTimeout(() => {
      locateTimer.current = null;
      setLocatedNoteId(null);
    }, LOCATED_HIGHLIGHT_MS);
  }, [clearLocateTimer]);

  const clearMenuPoint = useCallback(() => {
    menuPointRef.current = null;
  }, []);

  const resetTransient = useCallback(() => {
    clearLocateTimer();
    menuPointRef.current = null;
    selectedRef.current = new Set();
    selectionModeRef.current = false;
    movingNoteIdRef.current = null;
    suggestionFlowRef.current = null;
    setSelectedIds(new Set());
    setSelectionMode(false);
    setMovingNoteId(null);
    setDraggingNoteId(null);
    setSuggestionFlow(null);
    setSuggestBusy(false);
    setSheet(null);
    setSearchTag(null);
    setStatsNoteId(null);
    setNoteMenu(null);
    setLocatedNoteId(null);
    setConnectMode(null);
    setConnectDrag(null);
    setRelationPopover(null);
    setConnectionsNoteId(null);
    setFocusedEdgeId(null);
    setConnectState(null);
    setExportConfig(null);
    setBusyLabel(null);
    setLensState('explorar');
  }, [clearLocateTimer]);

  useEffect(() => () => {
    if (locateTimer.current) clearTimeout(locateTimer.current);
    locateTimer.current = null;
  }, []);

  return {
    selectedIds, setSelectedIds,
    selectionMode, setSelectionMode,
    movingNoteId, setMovingNoteId,
    draggingNoteId, setDraggingNoteId,
    suggestionFlow, setSuggestionFlow,
    suggestBusy, setSuggestBusy,
    sheet, setSheet,
    searchTag, setSearchTag,
    statsNoteId, setStatsNoteId,
    noteMenu, setNoteMenu,
    locatedNoteId, setLocatedNoteId,
    connectMode, setConnectMode,
    connectDrag, setConnectDrag,
    relationPopover, setRelationPopover,
    connectionsNoteId, setConnectionsNoteId,
    focusedEdgeId, setFocusedEdgeId,
    connectState, setConnectState,
    exportConfig, setExportConfig,
    busyLabel, setBusyLabel,
    lens, setLens,
    workspaceIdRef, loadingRef, notesRef, edgesRef,
    selectedRef, selectionModeRef, movingNoteIdRef, suggestionFlowRef, menuPointRef,
    clearLocatedNote, markLocated, clearMenuPoint, resetTransient,
  };
}

export type CanvasState = ReturnType<typeof useCanvasState>;
