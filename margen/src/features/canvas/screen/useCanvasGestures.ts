import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { cancelAnimation, runOnJS } from 'react-native-reanimated';
import type { ToastOptions } from '@/components/Toast';
import * as haptics from '@/design/haptics';
import { updatePlacement } from '@/infrastructure/db/repository';
import { findFreeSpot, MAX_ZOOM, MIN_ZOOM, rectForNote } from '@/features/canvas/layout';
import { EDGE_HIT_TOLERANCE_SCREEN, hitCanvasRoutes, queryNotes, referenceTarget } from '@/features/canvas/spatial';
import { DEFAULT_NOTE_WIDTH } from './constants';
import type { CanvasActions } from './useCanvasActions';
import type { CanvasCamera } from './useCanvasCamera';
import type { CanvasConnections } from './useCanvasConnections';
import type { CanvasScene } from './useCanvasScene';
import type { CanvasSession } from './useCanvasSession';
import type { CanvasState } from './useCanvasState';

interface UseCanvasGesturesOptions {
  state: CanvasState;
  session: CanvasSession;
  camera: CanvasCamera;
  scene: CanvasScene;
  actions: CanvasActions;
  connections: CanvasConnections;
  showToast: (message: string, options?: ToastOptions) => void;
}

/** Gestos del lienzo (pan, pinch, tap en vacío, long press), arrastre de notas y altura medida. */
export function useCanvasGestures({
  state, session, camera, scene, actions, connections, showToast,
}: UseCanvasGesturesOptions) {
  const {
    workspaceIdRef, loadingRef, notesRef, selectedRef, selectionModeRef,
    movingNoteIdRef, suggestionFlowRef, noteMenu, connectMode, focusedEdgeId,
    setSelectedIds, setSelectionMode, setSuggestionFlow, setFocusedEdgeId,
    setRelationPopover, setNoteMenu, setDraggingNoteId,
  } = state;
  const { notes, setNotes, refreshGraph } = session;
  const {
    camX, camY, camZ, pinching, panActive, panInterrupted,
    panStartX, panStartY, pinchStart, dragId, dragX, dragY, dragPending,
    persistCameraFromShared, resetDrag,
  } = camera;
  const { hitContextRef } = scene;
  const { openNote, openNewNoteAt, openCanvasMenuAt } = actions;
  const { cancelConnectMode } = connections;

  const heightTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingHeights = useRef<Map<string, number>>(new Map());
  const heightFrame = useRef<number | null>(null);

  const clearHeightFrame = useCallback(() => {
    if (heightFrame.current == null) return;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(heightFrame.current);
    else clearTimeout(heightFrame.current as unknown as ReturnType<typeof setTimeout>);
    heightFrame.current = null;
  }, []);

  const persistHeight = useCallback((id: string) => {
    const wid = workspaceIdRef.current;
    if (!wid) return;
    const existing = heightTimers.current.get(id);
    if (existing) clearTimeout(existing);
    heightTimers.current.set(id, setTimeout(() => {
      heightTimers.current.delete(id);
      if (workspaceIdRef.current !== wid) return;
      const latest = notesRef.current.find((n) => n.id === id);
      if (latest) updatePlacement(id, wid, { height: latest.placement.height }).catch(() => {});
    }, 700));
  }, [notesRef, workspaceIdRef]);

  const flushPendingHeights = useCallback(() => {
    clearHeightFrame();
    const pending = pendingHeights.current;
    if (!pending.size) return;
    const updates = new Map(pending);
    pending.clear();
    const changed: string[] = [];
    const next = notesRef.current.map((n) => {
      const height = updates.get(n.id);
      if (height == null || Math.abs(n.placement.height - height) < 2.5) return n;
      changed.push(n.id);
      return { ...n, placement: { ...n.placement, height } };
    });
    if (!changed.length) return;
    notesRef.current = next;
    setNotes(next);
    for (const id of changed) persistHeight(id);
  }, [clearHeightFrame, notesRef, persistHeight, setNotes]);

  const scheduleHeightFlush = useCallback(() => {
    if (heightFrame.current != null) return;
    if (typeof requestAnimationFrame === 'function') {
      heightFrame.current = requestAnimationFrame(() => {
        heightFrame.current = null;
        flushPendingHeights();
      });
    } else {
      heightFrame.current = setTimeout(() => {
        heightFrame.current = null;
        flushPendingHeights();
      }, 0) as unknown as number;
    }
  }, [flushPendingHeights]);

  useEffect(() => {
    const timers = heightTimers.current;
    const pending = pendingHeights.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      pending.clear();
      if (heightFrame.current != null) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(heightFrame.current);
        else clearTimeout(heightFrame.current as unknown as ReturnType<typeof setTimeout>);
        heightFrame.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!dragPending.value) return;
    const placed = notes.find((n) => n.id === dragId.value);
    if (!placed || (placed.placement.x === dragX.value && placed.placement.y === dragY.value)) {
      dragPending.value = false;
      dragId.value = '';
    }
  }, [notes, dragId, dragPending, dragX, dragY]);

  const handleNodeDragStart = useCallback((id: string) => {
    setDraggingNoteId(id);
    haptics.impactLight();
  }, [setDraggingNoteId]);

  const handleNodeDragCancel = useCallback(() => {
    setDraggingNoteId(null);
    resetDrag();
  }, [resetDrag, setDraggingNoteId]);

  const handleDragEnd = useCallback((id: string, x: number, y: number) => {
    setDraggingNoteId(null);
    haptics.impactLight();
    const wid = workspaceIdRef.current;
    if (!wid) {
      resetDrag();
      return;
    }
    const previous = notesRef.current.find((n) => n.id === id)?.placement;
    const nx = Math.round(x * 10) / 10;
    const ny = Math.round(y * 10) / 10;
    const next = notesRef.current.map((n) => (n.id === id ? { ...n, placement: { ...n.placement, x: nx, y: ny } } : n));
    notesRef.current = next;
    setNotes(next);
    updatePlacement(id, wid, { x: nx, y: ny }).catch((error) => {
      if (workspaceIdRef.current !== wid) return;
      showToast(error instanceof Error ? error.message : 'No se pudo guardar la posición.');
      // Release the UI-thread drag state and restore the confirmed placement
      // so the note never stays visually parked at an unsaved position.
      resetDrag();
      if (previous) {
        const reverted = notesRef.current.map((n) => (n.id === id ? { ...n, placement: { ...n.placement, x: previous.x, y: previous.y } } : n));
        notesRef.current = reverted;
        setNotes(reverted);
      }
      void refreshGraph();
    });
  }, [notesRef, refreshGraph, resetDrag, setDraggingNoteId, setNotes, showToast, workspaceIdRef]);

  const handleNodeHeight = useCallback((id: string, height: number) => {
    const rounded = Math.round(height);
    if (!Number.isFinite(rounded)) return;
    const target = notesRef.current.find((n) => n.id === id);
    if (!target || Math.abs(target.placement.height - rounded) < 2.5) return;
    pendingHeights.current.set(id, rounded);
    // Selected or moving notes must resize immediately (handles/anchors depend on it).
    if (selectedRef.current.has(id) || movingNoteIdRef.current === id) {
      flushPendingHeights();
      return;
    }
    scheduleHeightFlush();
  }, [flushPendingHeights, movingNoteIdRef, notesRef, scheduleHeightFlush, selectedRef]);

  const handleBlankTap = useCallback((worldX: number, worldY: number) => {
    if (loadingRef.current || movingNoteIdRef.current) return;
    if (noteMenu) { setNoteMenu(null); return; }
    if (connectMode) { cancelConnectMode(); return; }
    const { spatialIndex, routes, renderLevel, detail: level } = hitContextRef.current;
    const insideNode = queryNotes(spatialIndex, { x: worldX - 4, y: worldY - 4, w: 8, h: 8 }).some((n) => {
      const r = rectForNote(n, renderLevel);
      return worldX >= r.x - 4 && worldX <= r.x + r.w + 4 && worldY >= r.y - 4 && worldY <= r.y + r.h + 4;
    });
    if (insideNode) return;
    if (selectionModeRef.current) {
      setSelectionMode(false);
      setSelectedIds(new Set());
      return;
    }
    if (selectedRef.current.size > 0) {
      setSelectedIds(new Set());
      return;
    }
    if (suggestionFlowRef.current) {
      suggestionFlowRef.current = null;
      setSuggestionFlow(null);
      return;
    }
    if (level === 'overview') {
      if (focusedEdgeId) setFocusedEdgeId(null);
      return;
    }
    const edge = hitCanvasRoutes(routes, worldX, worldY, EDGE_HIT_TOLERANCE_SCREEN / camZ.value);
    if (edge) {
      if (edge.reference) {
        openNote(referenceTarget(edge, routes, worldX, worldY));
        return;
      }
      setFocusedEdgeId(edge.id);
      setNoteMenu(null);
      setRelationPopover({ edgeId: edge.id, fromId: edge.sourceId, toId: edge.targetId });
      return;
    }
    if (focusedEdgeId) {
      setFocusedEdgeId(null);
      return;
    }
    const spot = findFreeSpot(
      notesRef.current,
      worldX - DEFAULT_NOTE_WIDTH / 2,
      worldY - 44,
      undefined,
      undefined,
      hitContextRef.current.spatialIndex,
    );
    openNewNoteAt(spot.x, spot.y);
  }, [camZ, cancelConnectMode, connectMode, focusedEdgeId, hitContextRef, loadingRef, movingNoteIdRef, noteMenu, notesRef, openNewNoteAt, openNote, selectedRef, selectionModeRef, setFocusedEdgeId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode, setSuggestionFlow, suggestionFlowRef]);

  const canvasGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .maxPointers(1)
      .minDistance(8)
      .onStart(() => {
        'worklet';
        cancelAnimation(camX); cancelAnimation(camY); cancelAnimation(camZ);
        panActive.value = true;
        panInterrupted.value = pinching.value;
        panStartX.value = camX.value;
        panStartY.value = camY.value;
      })
      .onUpdate((e) => {
        'worklet';
        if (pinching.value || e.numberOfPointers > 1) { panInterrupted.value = true; return; }
        if (panInterrupted.value) return;
        camX.value = panStartX.value + e.translationX;
        camY.value = panStartY.value + e.translationY;
      })
      .onFinalize(() => {
        'worklet';
        if (panActive.value && !pinching.value) runOnJS(persistCameraFromShared)();
        panActive.value = false;
      });
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        'worklet';
        cancelAnimation(camX); cancelAnimation(camY); cancelAnimation(camZ);
        pinching.value = true;
        panInterrupted.value = true;
        pinchStart.value = { fx: e.focalX, fy: e.focalY, x: camX.value, y: camY.value, z: camZ.value };
      })
      .onUpdate((e) => {
        'worklet';
        const s = pinchStart.value;
        const nextZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s.z * e.scale));
        const k = nextZ / s.z;
        camZ.value = nextZ;
        camX.value = e.focalX - (s.fx - s.x) * k;
        camY.value = e.focalY - (s.fy - s.y) * k;
      })
      .onFinalize(() => {
        'worklet';
        if (pinching.value) {
          pinching.value = false;
          runOnJS(persistCameraFromShared)();
        }
      });
    const tap = Gesture.Tap()
      .maxDuration(280)
      .maxDistance(10)
      .onEnd((e, success) => {
        'worklet';
        if (!success) return;
        const z = camZ.value;
        const wx = (e.x - camX.value) / z;
        const wy = (e.y - camY.value) / z;
        runOnJS(handleBlankTap)(wx, wy);
      });
    const longPress = Gesture.LongPress()
      .minDuration(450)
      .maxDistance(10)
      .onStart((e) => {
        'worklet';
        runOnJS(openCanvasMenuAt)((e.x - camX.value) / camZ.value, (e.y - camY.value) / camZ.value);
      });
    return Gesture.Race(tap, longPress, Gesture.Simultaneous(pan, pinch));
  }, [handleBlankTap, openCanvasMenuAt, persistCameraFromShared, camX, camY, camZ, panStartX, panStartY, pinchStart, pinching, panInterrupted, panActive]);

  return {
    canvasGesture,
    handleBlankTap,
    handleNodeDragStart,
    handleNodeDragEnd: handleDragEnd,
    handleNodeDragCancel,
    handleNodeHeight,
  };
}

export type CanvasGestures = ReturnType<typeof useCanvasGestures>;
