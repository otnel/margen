import { useCallback, useEffect, useRef } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import type { ConfirmOptions } from '@/components/Dialog';
import type { ToastOptions } from '@/components/Toast';
import { EDGE_TYPE_INFO, isConnected } from '@/domain/graph';
import type { Edge, EdgeType } from '@/domain/types';
import * as haptics from '@/design/haptics';
import {
  addEdge,
  createSuggestionsForNote,
  removeEdge,
  setSuggestionStatus,
  updateEdge,
} from '@/infrastructure/db/repository';
import { rectForNote } from '@/features/canvas/layout';
import type { CanvasCamera } from './useCanvasCamera';
import type { CanvasScene } from './useCanvasScene';
import type { CanvasSession } from './useCanvasSession';
import type { CanvasState } from './useCanvasState';

interface UseCanvasConnectionsOptions {
  state: CanvasState;
  session: CanvasSession;
  camera: CanvasCamera;
  scene: CanvasScene;
  showToast: (message: string, options?: ToastOptions) => void;
  confirm: (options: ConfirmOptions) => void;
  openNote: (id: string) => void;
  openNoteActions: (id: string) => void;
}

/** Conexiones del lienzo: punto de conexión, arrastre, relación enfocada y flujo de sugerencias. */
export function useCanvasConnections({
  state, session, camera, scene, showToast, confirm, openNote, openNoteActions,
}: UseCanvasConnectionsOptions) {
  const {
    workspaceIdRef, loadingRef, notesRef, edgesRef, suggestionFlowRef,
    connectMode, relationPopover, suggestionFlow,
    setConnectMode, setConnectDrag, setNoteMenu, setRelationPopover, setFocusedEdgeId,
    setSelectedIds, setSelectionMode, setMovingNoteId, setConnectionsNoteId,
    setConnectState, setSheet, setSuggestionFlow, setSuggestBusy,
  } = state;
  const { setEdges, workspace } = session;
  const { ensureDetailView } = camera;
  const { findNoteAtWorld, hitContextRef, connectTargetRef } = scene;

  const connectionPendingRef = useRef<{ token: number; wid: string } | null>(null);
  const connectionSeqRef = useRef(0);
  const connectDragActiveRef = useRef(false);
  /** Identidad del flujo de sugerencias: cualquier cambio/descarte invalida decisiones en vuelo. */
  const suggestionDecisionSeqRef = useRef(0);
  const lastSuggestionFlowRef = useRef(suggestionFlow);
  /** Propietario actual del indicador `suggestBusy`; evita que una operación vieja lo apague. */
  const suggestBusyOwnerRef = useRef(0);
  // Shared preview point (world coordinates) written on the UI thread by
  // ConnectionHandle. EdgesLayer reads it directly; the JS state only holds
  // the source id and coarse target changes, so dragging does not re-render
  // the canvas every frame.
  const previewX = useSharedValue(0);
  const previewY = useSharedValue(0);
  const workspaceKey = workspace?.id ?? null;

  // Cambiar de espacio invalida cualquier conexión pendiente del espacio anterior.
  useEffect(() => {
    connectionSeqRef.current += 1;
    connectionPendingRef.current = null;
    connectDragActiveRef.current = false;
    connectTargetRef.current = null;
  }, [connectTargetRef, workspaceKey]);

  // Si el flujo se cierra o se reemplaza desde fuera (atrás físico, acciones),
  // invalida cualquier decisión que estuviera esperando a SQLite.
  useEffect(() => {
    if (lastSuggestionFlowRef.current === suggestionFlow) return;
    lastSuggestionFlowRef.current = suggestionFlow;
    suggestionDecisionSeqRef.current += 1;
    if (!suggestionFlow) suggestionFlowRef.current = null;
  }, [suggestionFlow, suggestionFlowRef]);

  const upsertEdge = useCallback((edge: Edge) => {
    const current = edgesRef.current;
    const next = current.some((e) => e.id === edge.id)
      ? current.map((e) => (e.id === edge.id ? edge : e))
      : [...current, edge];
    edgesRef.current = next;
    setEdges(next);
  }, [edgesRef, setEdges]);

  const finalizeConnection = useCallback(async (sourceId: string, targetId: string) => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current || sourceId === targetId || connectionPendingRef.current) return;
    if (!notesRef.current.some((note) => note.id === sourceId) || !notesRef.current.some((note) => note.id === targetId)) {
      showToast('Una de las notas ya no está disponible.');
      return;
    }
    const existing = edgesRef.current.find((edge) =>
      (edge.sourceId === sourceId && edge.targetId === targetId) ||
      (edge.sourceId === targetId && edge.targetId === sourceId));
    if (existing) {
      setConnectMode(null);
      setConnectDrag(null);
      setNoteMenu(null);
      setFocusedEdgeId(existing.id);
      setRelationPopover({ edgeId: existing.id, fromId: existing.sourceId, toId: existing.targetId });
      return;
    }
    const token = connectionSeqRef.current;
    connectionPendingRef.current = { token, wid };
    try {
      const edge = await addEdge({ workspaceId: wid, sourceId, targetId, type: 'relacionada', provenance: 'manual' });
      if (connectionSeqRef.current !== token || workspaceIdRef.current !== wid || loadingRef.current) return;
      upsertEdge(edge);
      setConnectMode(null);
      setConnectDrag(null);
      setNoteMenu(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
      setFocusedEdgeId(edge.id);
      setRelationPopover({ edgeId: edge.id, fromId: sourceId, toId: targetId, isNew: true });
      haptics.success();
    } catch (e) {
      if (connectionSeqRef.current === token && workspaceIdRef.current === wid) {
        setConnectDrag(null);
        showToast(e instanceof Error ? e.message : 'No se pudo guardar la conexión.');
      }
    } finally {
      if (connectionPendingRef.current?.token === token) connectionPendingRef.current = null;
    }
  }, [edgesRef, loadingRef, notesRef, setConnectDrag, setConnectMode, setFocusedEdgeId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode, showToast, upsertEdge, workspaceIdRef]);

  const cancelConnectMode = useCallback(() => {
    connectDragActiveRef.current = false;
    connectTargetRef.current = null;
    setConnectMode(null);
    setConnectDrag(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, [connectTargetRef, setConnectDrag, setConnectMode, setSelectedIds, setSelectionMode]);

  const activateConnectHandle = useCallback((id: string) => {
    ensureDetailView(id);
    setNoteMenu(null);
    setRelationPopover(null);
    setFocusedEdgeId(null);
    setSelectionMode(false);
    setSelectedIds(new Set([id]));
    setConnectMode({ sourceId: id });
  }, [ensureDetailView, setConnectMode, setFocusedEdgeId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode]);

  const handleConnectDragStart = useCallback((id: string) => {
    const note = notesRef.current.find((n) => n.id === id);
    if (!note) return;
    setNoteMenu(null);
    const r = rectForNote(note, hitContextRef.current.renderLevel);
    const ax = r.x + r.w;
    const ay = r.y + r.h / 2;
    connectDragActiveRef.current = true;
    // Mismo destino inicial que antes resolvía el memo de escena al arrancar.
    connectTargetRef.current = findNoteAtWorld(ax, ay, id)?.id ?? null;
    previewX.value = ax;
    previewY.value = ay;
    setConnectDrag({ sourceId: id, x: ax, y: ay });
    haptics.impactLight();
  }, [connectTargetRef, findNoteAtWorld, hitContextRef, notesRef, previewX, previewY, setConnectDrag, setNoteMenu]);

  // Coarse target tracking: run the JS hit test only to detect when the
  // hovered note changes, never to drive the preview position. The preview
  // line itself is rendered from previewX/previewY on the UI thread.
  const handleConnectDragMove = useCallback((id: string, worldX: number, worldY: number) => {
    if (!connectDragActiveRef.current) return;
    const targetId = findNoteAtWorld(worldX, worldY, id)?.id ?? null;
    if (targetId === connectTargetRef.current) return;
    connectTargetRef.current = targetId;
    setConnectDrag((prev) => (prev && prev.sourceId === id ? { ...prev, x: worldX, y: worldY } : { sourceId: id, x: worldX, y: worldY }));
  }, [connectTargetRef, findNoteAtWorld, setConnectDrag]);

  const handleConnectDragEnd = useCallback((sourceId: string, worldX: number, worldY: number) => {
    // A hardware-back cancellation clears the active flag before the gesture ends.
    if (!connectDragActiveRef.current) return;
    connectDragActiveRef.current = false;
    connectTargetRef.current = null;
    const target = findNoteAtWorld(worldX, worldY, sourceId);
    setConnectDrag(null);
    haptics.impactLight();
    if (target) {
      void finalizeConnection(sourceId, target.id);
    } else {
      // Keep the selected source and allow a tap-based retry instead of
      // silently discarding the connection gesture.
      setConnectMode({ sourceId });
      setSelectedIds(new Set([sourceId]));
      showToast('No se encontró una nota destino. Toca otra nota para conectarla.');
    }
  }, [connectTargetRef, finalizeConnection, findNoteAtWorld, setConnectDrag, setConnectMode, setSelectedIds, showToast]);

  const handleConnectDragCancel = useCallback(() => {
    connectDragActiveRef.current = false;
    connectTargetRef.current = null;
    setConnectDrag(null);
  }, [connectTargetRef, setConnectDrag]);

  const handleNoteOpen = useCallback((id: string) => {
    if (connectMode) {
      if (id !== connectMode.sourceId) void finalizeConnection(connectMode.sourceId, id);
      return;
    }
    openNote(id);
  }, [connectMode, finalizeConnection, openNote]);

  const handleNoteLongPress = useCallback((id: string) => {
    if (connectMode) {
      cancelConnectMode();
      return;
    }
    openNoteActions(id);
  }, [cancelConnectMode, connectMode, openNoteActions]);

  const closeRelationPopover = useCallback(() => {
    setRelationPopover(null);
    setFocusedEdgeId(null);
  }, [setFocusedEdgeId, setRelationPopover]);

  const changeRelationType = useCallback(async (type: EdgeType) => {
    if (!relationPopover) return;
    const wid = workspaceIdRef.current;
    if (!wid) return;
    try {
      const updated = await updateEdge(relationPopover.edgeId, wid, type, relationPopover.fromId, relationPopover.toId);
      if (workspaceIdRef.current !== wid) return;
      upsertEdge(updated);
    } catch (e) {
      if (workspaceIdRef.current === wid) showToast(e instanceof Error ? e.message : 'No se pudo actualizar la relación.');
    }
  }, [relationPopover, showToast, upsertEdge, workspaceIdRef]);

  const swapRelationDirection = useCallback(async () => {
    if (!relationPopover) return;
    const previous = relationPopover;
    const swapped = { ...previous, fromId: previous.toId, toId: previous.fromId };
    setRelationPopover(swapped);
    const current = edgesRef.current.find((e) => e.id === swapped.edgeId);
    const wid = workspaceIdRef.current;
    if (!current || !wid || !EDGE_TYPE_INFO[current.type]?.directed) return;
    try {
      const updated = await updateEdge(current.id, wid, current.type, swapped.fromId, swapped.toId);
      if (workspaceIdRef.current !== wid) return;
      upsertEdge(updated);
    } catch (e) {
      if (workspaceIdRef.current !== wid) return;
      setRelationPopover(previous);
      showToast(e instanceof Error ? e.message : 'No se pudo invertir la dirección.');
    }
  }, [edgesRef, relationPopover, setRelationPopover, showToast, upsertEdge, workspaceIdRef]);

  const removeRelation = useCallback(() => {
    if (!relationPopover) return;
    const edge = edgesRef.current.find((e) => e.id === relationPopover.edgeId);
    if (!edge) {
      setRelationPopover(null);
      return;
    }
    const typeLabel = EDGE_TYPE_INFO[edge.type]?.label ?? edge.type;
    confirm({
      title: 'Quitar conexión',
      message: `¿Quitar la conexión "${typeLabel}"? Las notas no se eliminan.`,
      confirmLabel: 'Quitar',
      cancelLabel: 'Cancelar',
      destructive: true,
      onConfirm: async () => {
        const wid = workspaceIdRef.current;
        if (!wid) return;
        await removeEdge(edge.id, wid);
        const next = edgesRef.current.filter((e) => e.id !== edge.id);
        edgesRef.current = next;
        setEdges(next);
        setRelationPopover(null);
        setFocusedEdgeId((cur) => (cur === edge.id ? null : cur));
      },
    });
  }, [confirm, edgesRef, relationPopover, setEdges, setFocusedEdgeId, setRelationPopover, workspaceIdRef]);

  const dismissSuggestion = useCallback(() => {
    suggestionDecisionSeqRef.current += 1;
    suggestionFlowRef.current = null;
    suggestBusyOwnerRef.current += 1;
    setSuggestBusy(false);
    setSuggestionFlow(null);
  }, [setSuggestBusy, setSuggestionFlow, suggestionFlowRef]);

  const runSuggestions = useCallback(async (sourceId: string) => {
    const wid = workspaceIdRef.current;
    if (!wid) return;
    const source = notesRef.current.find((n) => n.id === sourceId);
    if (!source) return;
    if (!source.body.trim()) {
      showToast('Escribe algo primero en la nota.');
      return;
    }
    const busyToken = ++suggestBusyOwnerRef.current;
    suggestionDecisionSeqRef.current += 1;
    suggestionFlowRef.current = null;
    ensureDetailView(sourceId);
    setSheet(null);
    setNoteMenu(null);
    setConnectMode(null);
    setConnectDrag(null);
    setRelationPopover(null);
    setFocusedEdgeId(null);
    setMovingNoteId(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setSuggestionFlow(null);
    setSuggestBusy(true);
    try {
      const items = await createSuggestionsForNote(wid, sourceId, 5);
      if (workspaceIdRef.current !== wid || loadingRef.current) return;
      if (!items.length) {
        showToast('No hay coincidencias suficientes por ahora.');
        return;
      }
      const flow = { sourceId, items };
      suggestionFlowRef.current = flow;
      setSuggestionFlow(flow);
    } catch (e) {
      if (workspaceIdRef.current === wid) showToast(e instanceof Error ? e.message : 'No se pudieron generar sugerencias.');
    } finally {
      if (suggestBusyOwnerRef.current === busyToken) setSuggestBusy(false);
    }
  }, [ensureDetailView, loadingRef, notesRef, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode, setSheet, setSuggestBusy, setSuggestionFlow, showToast, suggestionFlowRef, workspaceIdRef]);

  const handleSuggestionDecision = useCallback(async (accept: boolean) => {
    const flow = suggestionFlowRef.current;
    if (!flow) return;
    const wid = workspaceIdRef.current;
    if (!wid) return;
    const decisionSeq = suggestionDecisionSeqRef.current;
    const busyToken = ++suggestBusyOwnerRef.current;
    const edgesNow = edgesRef.current;
    const valid = flow.items.filter((s) => notesRef.current.some((n) => n.id === s.targetId) && !isConnected(edgesNow, flow.sourceId, s.targetId));
    const current = valid[0];
    if (!current) {
      suggestionFlowRef.current = null;
      setSuggestionFlow(null);
      if (suggestBusyOwnerRef.current === busyToken) setSuggestBusy(false);
      return;
    }
    setSuggestBusy(true);
    try {
      const result = await setSuggestionStatus(current.id, wid, accept ? 'accepted' : 'rejected');
      if (workspaceIdRef.current !== wid || loadingRef.current) return;
      if (result.edge) {
        upsertEdge(result.edge);
        showToast('Conexión guardada.');
        haptics.success();
      } else {
        showToast('Sugerencia descartada.');
      }
      // Si el usuario descartó el flujo o arrancó otro durante el await,
      // no reescribas el estado con las sugerencias restantes.
      if (
        suggestionDecisionSeqRef.current !== decisionSeq ||
        suggestionFlowRef.current !== flow
      ) return;
      const remaining = flow.items.filter((s) => s.id !== current.id);
      const nextFlow = remaining.length ? { sourceId: flow.sourceId, items: remaining } : null;
      suggestionFlowRef.current = nextFlow;
      setSuggestionFlow(nextFlow);
    } catch (e) {
      if (workspaceIdRef.current === wid) showToast(e instanceof Error ? e.message : 'No se pudo actualizar la sugerencia.');
      // Mantener la sugerencia para reintentar; un error no equivale a rechazo.
    } finally {
      if (suggestBusyOwnerRef.current === busyToken) setSuggestBusy(false);
    }
  }, [edgesRef, loadingRef, notesRef, setSuggestBusy, setSuggestionFlow, showToast, suggestionFlowRef, upsertEdge, workspaceIdRef]);

  const openConnectSheet = useCallback((sourceId: string, presetTargetId?: string | null) => {
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setConnectState({ sourceId, presetTargetId: presetTargetId ?? null });
    setSheet('connect');
  }, [setConnectDrag, setConnectMode, setConnectState, setNoteMenu, setRelationPopover, setSheet]);

  const openConnectionsSheet = useCallback((noteId: string) => {
    setNoteMenu(null);
    setConnectionsNoteId(noteId);
    setSheet('connections');
  }, [setConnectionsNoteId, setNoteMenu, setSheet]);

  const onConnectedFromSheet = useCallback((edge: Edge) => {
    upsertEdge(edge);
    setFocusedEdgeId(edge.id);
    setRelationPopover({ edgeId: edge.id, fromId: edge.sourceId, toId: edge.targetId });
    showToast('Conexión guardada.');
    haptics.success();
  }, [setFocusedEdgeId, setRelationPopover, showToast, upsertEdge]);

  return {
    previewX,
    previewY,
    finalizeConnection,
    cancelConnectMode,
    activateConnectHandle,
    handleConnectDragStart,
    handleConnectDragMove,
    handleConnectDragEnd,
    handleConnectDragCancel,
    handleNoteOpen,
    handleNoteLongPress,
    closeRelationPopover,
    changeRelationType,
    swapRelationDirection,
    removeRelation,
    runSuggestions,
    handleSuggestionDecision,
    dismissSuggestion,
    openConnectSheet,
    openConnectionsSheet,
    onConnectedFromSheet,
  };
}

export type CanvasConnections = ReturnType<typeof useCanvasConnections>;
