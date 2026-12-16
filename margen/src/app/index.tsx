import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { useIsFocused, useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { G as SvgG, Path as SvgPath } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { Button, IconButton, RowAction } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { newId } from '@/domain/ids';
import { canvasEdges, type CanvasEdge } from '@/domain/knowledge';
import { EDGE_TYPE_INFO, connectionCounts, isConnected } from '@/domain/graph';
import { deriveSummary, truncate } from '@/domain/text';
import type { CameraState, Edge, EdgeType, NoteWithPlacement, Suggestion, Workspace } from '@/domain/types';
import type { PackScope } from '@/domain/contextPack';
import {
  addEdge,
  createSuggestionsForNote,
  deleteNote,
  getCamera,
  getSetting,
  listWorkspaces,
  loadWorkspaceGraph,
  removeEdge,
  saveCamera,
  setSetting,
  setSuggestionStatus,
  updateEdge,
  updatePlacement,
} from '@/infrastructure/db/repository';
import { deleteRelativeFiles, relativeToUri } from '@/infrastructure/files/fileStore';
import { importContextPack } from '@/infrastructure/export/packService';
import { NoteNode } from '@/features/canvas/NoteNode';
import { allocateConnectorPorts, buildCanvasRoutes, detailLevel, stableDetailLevel, groupConnections, groupNotes, hitCanvasRoutes, indexNotes, intersects, queryNotes, referenceTarget, visibleWorld } from '@/features/canvas/spatial';
import { EdgesLayer } from '@/features/canvas/EdgesLayer';
import { useCameraMatrix } from '@/features/canvas/cameraMatrix';
import {
  cameraCenteredOnNote,
  clampZoom,
  computeFitCamera,
  edgeBounds,
  estimateNodeHeight,
  findFreeSpot,
  MAX_ZOOM,
  MIN_ZOOM,
  rectForNote,
  routeEdge,
  type Rect,
} from '@/features/canvas/layout';
import { WorkspaceSheet } from '@/features/workspaces/WorkspaceSheet';
import { SearchSheet } from '@/features/search/SearchSheet';
import { OutlineSheet } from '@/features/outline/OutlineSheet';
import { ExportSheet } from '@/features/export/ExportSheet';
import { ConnectSheet } from '@/features/graph/ConnectSheet';
import { ConnectionsSheet } from '@/features/graph/ConnectionsSheet';
import { AnchoredPopover, ConnectionHandle, HintChip, PopoverRow } from '@/features/canvas/CanvasOverlays';
import { RelationPopover, type RelationPopoverState } from '@/features/canvas/RelationPopover';

type SheetName = 'workspace' | 'search' | 'outline' | 'menu' | 'export' | 'connect' | 'connections' | null;
type NoteMenuState = { noteId: string; mode: 'main' | 'more' };

const AnimatedG = Animated.createAnimatedComponent(SvgG);
type AnimatedGProps = React.ComponentProps<typeof AnimatedG>;

const MOVE_STEP = 24;
const DEFAULT_NOTE_WIDTH = 236;

function hydrateNotes(list: NoteWithPlacement[]): NoteWithPlacement[] {
  return list.map((n) => {
    let uri = n.imageUri ?? null;
    if (uri && !/^(file|content|https?):/i.test(uri)) {
      try {
        uri = relativeToUri(uri);
      } catch {
        uri = null;
      }
    }
    return { ...n, placement: { ...n.placement, height: n.placement.height > 20 ? n.placement.height : estimateNodeHeight(n) }, imageUri: uri };
  });
}

export default function CanvasScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const c = theme.colors;
  const { showToast } = useToast();

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [notes, setNotes] = useState<NoteWithPlacement[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoomLabel, setZoomLabel] = useState(100);
  const [renderCamera, setCameraSnapshot] = useState<CameraState & { level: ReturnType<typeof detailLevel> }>({ x: 0, y: 0, z: 1, level: 'detail' });
  const setRenderCamera = useCallback((camera: CameraState) => {
    setCameraSnapshot(prev => ({ ...camera, level: stableDetailLevel(camera.z, prev.level) }));
  }, []);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const [suggestionFlow, setSuggestionFlow] = useState<{ sourceId: string; items: Suggestion[] } | null>(null);
  const [suggestBusy, setSuggestBusy] = useState(false);

  const [sheet, setSheet] = useState<SheetName>(null);
  const menuPointRef = useRef<{ x: number; y: number } | null>(null);
  const [noteMenu, setNoteMenu] = useState<NoteMenuState | null>(null);
  const [locatedNoteId, setLocatedNoteId] = useState<string | null>(null);
  const locateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearLocatedNote = useCallback(() => {
    if (locateTimer.current) clearTimeout(locateTimer.current);
    locateTimer.current = null;
    setLocatedNoteId(null);
  }, []);
  useEffect(() => () => { if (locateTimer.current) clearTimeout(locateTimer.current); }, []);
  const [connectMode, setConnectMode] = useState<{ sourceId: string } | null>(null);
  const [connectDrag, setConnectDrag] = useState<{ sourceId: string; x: number; y: number } | null>(null);
  const [relationPopover, setRelationPopover] = useState<RelationPopoverState | null>(null);
  const [connectionsNoteId, setConnectionsNoteId] = useState<string | null>(null);
  const [focusedEdgeId, setFocusedEdgeId] = useState<string | null>(null);
  const [connectState, setConnectState] = useState<{ sourceId: string; presetTargetId?: string | null } | null>(null);
  const [exportConfig, setExportConfig] = useState<{ scope: PackScope; baseIds: string[] } | null>(null);

  const workspaceIdRef = useRef<string | null>(null);
  const loadingWorkspaceRef = useRef(false);
  const notesRef = useRef<NoteWithPlacement[]>([]);
  const edgesRef = useRef<Edge[]>([]);
  const selectedRef = useRef<Set<string>>(new Set());
  const selectionModeRef = useRef(false);
  const movingNoteIdRef = useRef<string | null>(null);
  const suggestionFlowRef = useRef<{ sourceId: string; items: Suggestion[] } | null>(null);
  const viewportRef = useRef({ width: 0, height: 0 });
  const heightTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => { notesRef.current = notes; }, [notes]);
  useEffect(() => { edgesRef.current = edges; }, [edges]);
  useEffect(() => { selectedRef.current = selectedIds; }, [selectedIds]);
  useEffect(() => { selectionModeRef.current = selectionMode; }, [selectionMode]);
  useEffect(() => { movingNoteIdRef.current = movingNoteId; }, [movingNoteId]);
  useEffect(() => { suggestionFlowRef.current = suggestionFlow; }, [suggestionFlow]);

  // Cámara: mundo -> pantalla: screen = world * z + (x, y)
  const camX = useSharedValue(0);
  const camY = useSharedValue(0);
  const camZ = useSharedValue(1);
  const overviewMatrix = useCameraMatrix(camX, camY, camZ);
  const pinching = useSharedValue(false);
  const panActive = useSharedValue(false);
  const panInterrupted = useSharedValue(false);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const pinchStart = useSharedValue({ fx: 0, fy: 0, x: 0, y: 0, z: 1 });
  const dragId = useSharedValue('');
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragPending = useSharedValue(false);
  useEffect(() => {
    if (!dragPending.value) return;
    const placed = notes.find(n => n.id === dragId.value);
    if (!placed || (placed.placement.x === dragX.value && placed.placement.y === dragY.value)) {
      dragPending.value = false;
      dragId.value = '';
    }
  }, [notes, dragId, dragPending, dragX, dragY]);

  useAnimatedReaction(
    () => ({ x: camX.value, y: camY.value, z: camZ.value }),
    (next, prev) => {
      'worklet';
      // Compare quantized buckets rather than crossing the JS bridge every frame.
      if (!prev || Math.floor(next.x / 128) !== Math.floor(prev.x / 128) ||
          Math.floor(next.y / 128) !== Math.floor(prev.y / 128) ||
          Math.floor(Math.log(next.z) * 10) !== Math.floor(Math.log(prev.z) * 10) ||
          [0.30, 0.38, 0.60, 0.70].some(t => (next.z < t) !== (prev.z < t))) runOnJS(setRenderCamera)(next);
    },
  );

  const applyCamera = useCallback((cam: CameraState, persist: boolean, animate = false) => {
    const next: CameraState = {
      x: Number.isFinite(cam.x) ? cam.x : 0,
      y: Number.isFinite(cam.y) ? cam.y : 0,
      z: clampZoom(Number.isFinite(cam.z) && cam.z > 0 ? cam.z : 1),
    };
    cancelAnimation(camX); cancelAnimation(camY); cancelAnimation(camZ);
    if (animate && !reduceMotion) {
      const config = { duration: 180, easing: Easing.out(Easing.cubic) };
      camX.value = withTiming(next.x, config);
      camY.value = withTiming(next.y, config);
      camZ.value = withTiming(next.z, config);
    } else {
      camX.value = next.x;
      camY.value = next.y;
      camZ.value = next.z;
      setRenderCamera(next);
    }
    setZoomLabel(Math.round(next.z * 100));
    const wid = workspaceIdRef.current;
    if (persist && wid) saveCamera(wid, next).catch(() => {});
  }, [camX, camY, camZ, reduceMotion, setRenderCamera]);

  const persistCameraFromShared = useCallback(() => {
    const next: CameraState = { x: camX.value, y: camY.value, z: camZ.value };
    setRenderCamera(next);
    setZoomLabel(Math.round(next.z * 100));
    const wid = workspaceIdRef.current;
    if (wid && !loadingWorkspaceRef.current) saveCamera(wid, next).catch(() => {});
  }, [camX, camY, camZ, setRenderCamera]);

  const loadWorkspaces = useCallback(async () => {
    const list = await listWorkspaces();
    setWorkspaces(list);
    setWorkspace((current) => current ? list.find((ws) => ws.id === current.id) ?? current : current);
    return list;
  }, []);

  const loadWorkspace = useCallback(async (ws: Workspace) => {
    if (loadingWorkspaceRef.current) return;
    loadingWorkspaceRef.current = true;
    setLoading(true);
    setLoadError(null);
    menuPointRef.current = null;
    workspaceIdRef.current = ws.id;
    setWorkspace(ws);
    clearLocatedNote();
    dragPending.value = false;
    dragId.value = '';
    setDraggingNoteId(null);
    notesRef.current = [];
    edgesRef.current = [];
    setNotes([]);
    setEdges([]);
    setSelectedIds(new Set());
    setSelectionMode(false);
    setMovingNoteId(null);
    setSuggestionFlow(null);
    try {
      const [graph, cam] = await Promise.all([loadWorkspaceGraph(ws.id), getCamera(ws.id)]);
      const hydrated = hydrateNotes(graph.notes);
      notesRef.current = hydrated;
      edgesRef.current = graph.edges;
      setNotes(hydrated);
      setEdges(graph.edges);
      applyCamera(cam, false);
      await setSetting('activeWorkspaceId', ws.id);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el espacio.');
    } finally {
      loadingWorkspaceRef.current = false;
      setLoading(false);
    }
  }, [applyCamera, dragId, dragPending, clearLocatedNote]);

  const refreshGraph = useCallback(async () => {
    const wid = workspaceIdRef.current;
    if (!wid) return;
    try {
      const graph = await loadWorkspaceGraph(wid);
      if (workspaceIdRef.current !== wid || loadingWorkspaceRef.current) return;
      const hydrated = hydrateNotes(graph.notes);
      setNotes(hydrated);
      setEdges(graph.edges);
      setSelectedIds((prev) => {
        const existing = new Set(hydrated.map((n) => n.id));
        const next = new Set([...prev].filter((id) => existing.has(id)));
        return next.size === prev.size ? prev : next;
      });
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo actualizar el lienzo.');
    }
  }, [showToast]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await loadWorkspaces();
        const saved = await getSetting('activeWorkspaceId');
        const active = list.find((w) => w.id === saved) ?? list[0];
        if (!alive) return;
        if (active) await loadWorkspace(active);
        else setLoading(false);
      } catch (e) {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el almacenamiento local.');
        setLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focused = useIsFocused();
  useEffect(() => {
    if (focused && workspaceIdRef.current && !loadingWorkspaceRef.current) void refreshGraph();
  }, [focused, refreshGraph]);

  useEffect(() => {
    const timers = heightTimers.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const handleLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    viewportRef.current = { width, height };
    setViewportSize({ width, height });
  }, []);

  const spatialIndex = useMemo(() => indexNotes(notes), [notes]);
  const detail = selectionMode || movingNoteId || suggestionFlow || connectMode ? 'detail' : renderCamera.level;
  const viewRect = useMemo(() => visibleWorld(renderCamera, viewportSize.width, viewportSize.height), [renderCamera, viewportSize]);
  const screenRect = useMemo(() => visibleWorld(renderCamera, viewportSize.width, viewportSize.height, 0), [renderCamera, viewportSize]);
  const visibleNotes = useMemo(() => queryNotes(spatialIndex, viewRect), [spatialIndex, viewRect]);
  const visibleIds = useMemo(() => new Set(visibleNotes.map(n => n.id)), [visibleNotes]);
  const drawnEdges = useMemo(() => canvasEdges(notes, edges), [notes, edges]);
  const edgeIndex = useMemo(() => {
    const index = new Map<string, CanvasEdge[]>();
    for (const e of drawnEdges) for (const id of [e.sourceId, e.targetId]) {
      const list = index.get(id);
      if (list) list.push(e); else index.set(id, [e]);
    }
    return index;
  }, [drawnEdges]);
  const visibleEdges = useMemo(() => {
    const found = new Map<string, CanvasEdge>();
    for (const id of visibleIds) for (const e of edgeIndex.get(id) ?? []) {
      // Keep incident edges even when their other endpoint is outside the viewport.
      found.set(e.id, e);
    }
    return [...found.values()];
  }, [visibleIds, edgeIndex]);
  const renderLevel: 'compact' | 'detail' = detail === 'compact' ? 'compact' : 'detail';
  const portOffsets = useMemo(() => allocateConnectorPorts(spatialIndex.rects, drawnEdges), [spatialIndex, drawnEdges]);
  const routes = useMemo(
    () => detail === 'overview' ? [] : buildCanvasRoutes(visibleNotes, visibleEdges, renderLevel, portOffsets, spatialIndex.rects, { viewport: screenRect }),
    [visibleNotes, visibleEdges, renderLevel, detail, portOffsets, spatialIndex, screenRect],
  );
  const hitContextRef = useRef({ spatialIndex, routes, renderLevel, detail });
  useEffect(() => { hitContextRef.current = { spatialIndex, routes, renderLevel, detail }; }, [spatialIndex, routes, renderLevel, detail]);
  const groups = useMemo(() => detail === 'overview' ? groupNotes(notes) : [], [notes, detail]);
  const overviewEdges = useMemo(() => detail === 'overview' ? groupConnections(notes, drawnEdges) : [], [notes, drawnEdges, detail]);
  const groupWidth = 96 / Math.max(0.15, renderCamera.z);
  const groupHeight = 56 / Math.max(0.15, renderCamera.z);
  const visibleGroups = useMemo(() => groups.filter(g => intersects({ x: g.x - groupWidth / 2, y: g.y - groupHeight / 2, w: groupWidth, h: groupHeight }, viewRect)), [groups, viewRect, groupWidth, groupHeight]);
  const worldBounds = useMemo(() => {
    // Keep the native view bounded to the mounted content, not the entire workspace.
    const b = edgeBounds(visibleNotes, renderLevel);
    if (!b || detail === 'overview') return viewRect;
    const x = Math.min(b.x, viewRect.x), y = Math.min(b.y, viewRect.y);
    return { x, y, w: Math.max(b.x+b.w,viewRect.x+viewRect.w)-x, h: Math.max(b.y+b.h,viewRect.y+viewRect.h)-y };
  }, [visibleNotes, viewRect, detail, renderLevel]);
  const originX = worldBounds.x;
  const originY = worldBounds.y;
  // Las aristas de resumen se dibujan en un SVG del tamaño del viewport (coordenadas de pantalla)
  // para no rasterizar un bitmap gigante en zoom lejano.
  const overviewRoutes = useMemo(() => {
    if (detail !== 'overview') return [] as { key: string; d: string; width: number }[];
    const z = Math.max(0.15, renderCamera.z);
    const w = 96 / z;
    const h = 56 / z;
    // Trayectorias en coordenadas de mundo: el grupo SVG animado las proyecta con la cámara.
    const markers = new Map<string, Rect>();
    for (const g of visibleGroups) {
      markers.set(g.id, { x: g.x - w / 2, y: g.y - h / 2, w, h });
    }
    const out: { key: string; d: string; width: number }[] = [];
    for (const edge of overviewEdges) {
      const a = markers.get(edge.source);
      const b = markers.get(edge.target);
      if (!a || !b) continue;
      const obstacles: Rect[] = [];
      for (const [id, r] of markers) if (id !== edge.source && id !== edge.target) obstacles.push(r);
      const route = routeEdge(a, b, obstacles, { clearance: 8 / z, cornerRadius: 8 / z });
      const weight = Math.min(0.55, Math.log2(edge.count) * 0.14);
      out.push({ key: edge.source + '|' + edge.target, d: route.d, width: 1.05 + weight });
    }
    return out;
  }, [detail, visibleGroups, overviewEdges, renderCamera.z]);

  const worldStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: camX.value + originX * camZ.value },
      { translateY: camY.value + originY * camZ.value },
      { scale: camZ.value },
    ],
  }));

  const openNoteActions = useCallback((id: string) => {
    setSheet(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setNoteMenu({ noteId: id, mode: 'main' });
  }, []);

  const openNote = useCallback((id: string) => {
    if (loadingWorkspaceRef.current || !notesRef.current.some((note) => note.id === id)) return;
    clearLocatedNote();
    setSuggestionFlow(null);
    setFocusedEdgeId(null);
    setRelationPopover(null);
    setNoteMenu(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSheet(null);
    router.push({ pathname: '/nota/[id]', params: { id, workspaceId: workspaceIdRef.current ?? '' } });
  }, [router, clearLocatedNote]);

  const openNewNoteAt = useCallback((x: number, y: number) => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingWorkspaceRef.current) return;
    setSuggestionFlow(null);
    setMovingNoteId(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setConnectMode(null);
    setConnectDrag(null);
    setRelationPopover(null);
    setNoteMenu(null);
    setFocusedEdgeId(null);
    setSheet(null);
    const id = newId('note');
    router.push({
      pathname: '/nota/[id]',
      params: { id, workspaceId: wid, nuevo: '1', x: String(x), y: String(y) },
    });
  }, [router]);

  const createNoteCentered = useCallback(() => {
    const vp = viewportRef.current;
    const z = camZ.value;
    const wx = (vp.width / 2 - camX.value) / z;
    const wy = (vp.height / 2 - camY.value) / z;
    const spot = findFreeSpot(notesRef.current, wx - DEFAULT_NOTE_WIDTH / 2, wy - 52);
    openNewNoteAt(spot.x, spot.y);
  }, [openNewNoteAt, camX, camY, camZ]);

  const handleBlankTap = useCallback((worldX: number, worldY: number) => {
    if (loadingWorkspaceRef.current || movingNoteIdRef.current) return;
    if (noteMenu) { setNoteMenu(null); return; }
    if (connectMode) {
      setConnectMode(null);
      setConnectDrag(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
      return;
    }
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
      setSuggestionFlow(null);
      return;
    }
    if (level === 'overview') {
      if (focusedEdgeId) setFocusedEdgeId(null);
      return;
    }
    const edge = hitCanvasRoutes(routes, worldX, worldY, 20 / camZ.value);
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
    const spot = findFreeSpot(notesRef.current, worldX - DEFAULT_NOTE_WIDTH / 2, worldY - 44);
    openNewNoteAt(spot.x, spot.y);
  }, [openNewNoteAt, openNote, camZ, focusedEdgeId, connectMode, noteMenu]);

  const openCanvasMenu = useCallback(() => {
    menuPointRef.current = null;
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSheet('menu');
  }, []);

  const openCanvasMenuAt = useCallback((x: number, y: number) => {
    if (loadingWorkspaceRef.current || movingNoteIdRef.current || selectionModeRef.current) return;
    menuPointRef.current = { x, y };
    setSheet('menu');
  }, []);

  const createNoteFromMenu = useCallback(() => {
    const point = menuPointRef.current;
    menuPointRef.current = null;
    setSheet(null);
    if (!point) { createNoteCentered(); return; }
    const spot = findFreeSpot(notesRef.current, point.x - DEFAULT_NOTE_WIDTH / 2, point.y - 44);
    openNewNoteAt(spot.x, spot.y);
  }, [createNoteCentered, openNewNoteAt]);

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

  const zoomBy = useCallback((factor: number) => {
    const vp = viewportRef.current;
    const cx = vp.width / 2;
    const cy = vp.height / 2;
    const z0 = camZ.value;
    const z = clampZoom(z0 * factor);
    const k = z / z0;
    applyCamera({ z, x: cx - (cx - camX.value) * k, y: cy - (cy - camY.value) * k }, true, true);
  }, [applyCamera, camX, camY, camZ]);

  const fitView = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp.width || !vp.height) return;
    const cam = computeFitCamera(notesRef.current, {
      width: vp.width,
      height: vp.height,
      top: insets.top + 64,
      bottom: insets.bottom + 24,
      side: 28,
    });
    applyCamera(cam, true, true);
  }, [applyCamera, insets.top, insets.bottom]);

  const centerOnNote = useCallback((note: NoteWithPlacement, animate = false) => {
    const vp = viewportRef.current;
    const cam = cameraCenteredOnNote(note, {
      width: vp.width,
      height: vp.height,
      top: insets.top + 64,
      bottom: insets.bottom + 24,
    }, camZ.value);
    applyCamera(cam, true, animate);
  }, [applyCamera, insets.top, insets.bottom, camZ]);

  const locateSearchResult = useCallback((result: NoteWithPlacement) => {
    // A result from an earlier search must never move another workspace's camera.
    if (loadingWorkspaceRef.current || result.workspaceId !== workspaceIdRef.current) return;
    const note = notesRef.current.find(n => n.id === result.id);
    if (!note) { showToast('La nota ya no está disponible en este espacio.'); return; }
    clearLocatedNote();
    setNoteMenu(null);
    setConnectMode(null);
    setConnectDrag(null);
    setFocusedEdgeId(null);
    setRelationPopover(null);
    setSuggestionFlow(null);
    setMovingNoteId(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setSheet(null);
    centerOnNote(note, true);
    setLocatedNoteId(note.id);
    locateTimer.current = setTimeout(() => {
      locateTimer.current = null;
      setLocatedNoteId(null);
    }, 1800);
    showToast('Nota localizada en el lienzo.');
  }, [centerOnNote, clearLocatedNote, showToast]);

  const openSearchResult = useCallback((result: NoteWithPlacement) => {
    if (loadingWorkspaceRef.current || result.workspaceId !== workspaceIdRef.current) return;
    const note = notesRef.current.find(n => n.id === result.id);
    if (!note) { showToast('La nota ya no está disponible en este espacio.'); return; }
    // Opening a document must not silently move the canvas camera.
    openNote(note.id);
  }, [openNote, showToast]);

  const findNoteAtWorld = useCallback((x: number, y: number, excludeId?: string): NoteWithPlacement | null => {
    // A drop target is forgiving in screen pixels, not world units: zoom must not
    // make connecting notes arbitrarily difficult or accidentally generous.
    const slop = 16 / Math.max(0.15, camZ.value);
    const candidates = queryNotes(hitContextRef.current.spatialIndex, {
      x: x - slop, y: y - slop, w: slop * 2, h: slop * 2,
    });
    let closest: NoteWithPlacement | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const note of candidates) {
      if (note.id === excludeId) continue;
      const r = rectForNote(note, hitContextRef.current.renderLevel);
      const dx = Math.max(r.x - x, 0, x - r.x - r.w);
      const dy = Math.max(r.y - y, 0, y - r.y - r.h);
      const distance = Math.hypot(dx, dy);
      if (distance <= slop && distance < bestDistance) {
        bestDistance = distance;
        closest = note;
      }
    }
    return closest;
    return null;
  }, [camZ]);

  const connectionPendingRef = useRef(false);
  const finalizeConnection = useCallback(async (sourceId: string, targetId: string) => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingWorkspaceRef.current || sourceId === targetId || connectionPendingRef.current) return;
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
    connectionPendingRef.current = true;
    try {
      const edge = await addEdge({ workspaceId: wid, sourceId, targetId, type: 'relacionada', provenance: 'manual' });
      setEdges((prev) => (prev.some((e) => e.id === edge.id) ? prev : [...prev, edge]));
      setConnectMode(null);
      setConnectDrag(null);
      setNoteMenu(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
      setFocusedEdgeId(edge.id);
      setRelationPopover({ edgeId: edge.id, fromId: sourceId, toId: targetId, isNew: true });
    } catch (e) {
      setConnectDrag(null);
      showToast(e instanceof Error ? e.message : 'No se pudo guardar la conexión.');
    } finally {
      connectionPendingRef.current = false;
    }
  }, [showToast]);

  const activateConnectHandle = useCallback((id: string) => {
    setNoteMenu(null);
    setRelationPopover(null);
    setFocusedEdgeId(null);
    setSelectionMode(false);
    setSelectedIds(new Set([id]));
    setConnectMode({ sourceId: id });
  }, []);

  const handleConnectDragStart = useCallback((id: string) => {
    const note = notesRef.current.find((n) => n.id === id);
    if (!note) return;
    setNoteMenu(null);
    const r = rectForNote(note, hitContextRef.current.renderLevel);
    setConnectDrag({ sourceId: id, x: r.x + r.w, y: r.y + r.h / 2 });
  }, []);

  const handleConnectDragMove = useCallback((id: string, worldX: number, worldY: number) => {
    setConnectDrag((prev) => (prev && prev.sourceId === id ? { ...prev, x: worldX, y: worldY } : { sourceId: id, x: worldX, y: worldY }));
  }, []);

  const handleConnectDragEnd = useCallback((sourceId: string, worldX: number, worldY: number) => {
    const target = findNoteAtWorld(worldX, worldY, sourceId);
    setConnectDrag(null);
    if (target) {
      void finalizeConnection(sourceId, target.id);
    } else {
      // Keep the selected source and allow a tap-based retry instead of
      // silently discarding the connection gesture.
      setConnectMode({ sourceId });
      setSelectedIds(new Set([sourceId]));
      showToast('No se encontró una nota destino. Toca otra nota para conectarla.');
    }
  }, [findNoteAtWorld, finalizeConnection, showToast]);

  const handleConnectDragCancel = useCallback(() => {
    setConnectDrag(null);
  }, []);

  const handleNoteOpen = useCallback((id: string) => {
    if (connectMode) {
      if (id !== connectMode.sourceId) void finalizeConnection(connectMode.sourceId, id);
      return;
    }
    openNote(id);
  }, [connectMode, finalizeConnection, openNote]);

  const handleNoteLongPress = useCallback((id: string) => {
    if (connectMode) {
      setConnectMode(null);
      setConnectDrag(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
      return;
    }
    openNoteActions(id);
  }, [connectMode, openNoteActions]);

  const closeRelationPopover = useCallback(() => {
    setRelationPopover(null);
    setFocusedEdgeId(null);
  }, []);

  const changeRelationType = useCallback(async (type: EdgeType) => {
    if (!relationPopover) return;
    const wid = workspaceIdRef.current;
    if (!wid) return;
    try {
      const updated = await updateEdge(relationPopover.edgeId, wid, type, relationPopover.fromId, relationPopover.toId);
      setEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo actualizar la relación.');
    }
  }, [relationPopover, showToast]);

  const swapRelationDirection = useCallback(async () => {
    if (!relationPopover) return;
    const previous = relationPopover;
    const swapped: RelationPopoverState = { ...previous, fromId: previous.toId, toId: previous.fromId };
    setRelationPopover(swapped);
    const current = edgesRef.current.find((e) => e.id === swapped.edgeId);
    const wid = workspaceIdRef.current;
    if (!current || !wid || !EDGE_TYPE_INFO[current.type]?.directed) return;
    try {
      const updated = await updateEdge(current.id, wid, current.type, swapped.fromId, swapped.toId);
      setEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } catch (e) {
      setRelationPopover(previous);
      showToast(e instanceof Error ? e.message : 'No se pudo invertir la dirección.');
    }
  }, [relationPopover, showToast]);

  const removeRelation = useCallback(() => {
    if (!relationPopover) return;
    const edge = edgesRef.current.find((e) => e.id === relationPopover.edgeId);
    if (!edge) {
      setRelationPopover(null);
      return;
    }
    const typeLabel = EDGE_TYPE_INFO[edge.type]?.label ?? edge.type;
    Alert.alert('Quitar conexión', `¿Quitar la conexión "${typeLabel}"? Las notas no se eliminan.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          const wid = workspaceIdRef.current;
          if (!wid) return;
          try {
            await removeEdge(edge.id, wid);
            setEdges((prev) => prev.filter((e) => e.id !== edge.id));
            setRelationPopover(null);
            setFocusedEdgeId((cur) => (cur === edge.id ? null : cur));
          } catch (e) {
            Alert.alert('No se pudo quitar', e instanceof Error ? e.message : 'Intenta de nuevo.');
          }
        },
      },
    ]);
  }, [relationPopover]);

  const handleDragEnd = useCallback((id: string, x: number, y: number) => {
    setDraggingNoteId(null);
    const wid = workspaceIdRef.current;
    if (!wid) return;
    const nx = Math.round(x * 10) / 10;
    const ny = Math.round(y * 10) / 10;
    const next = notesRef.current.map(n => n.id === id ? { ...n, placement: { ...n.placement, x: nx, y: ny } } : n);
    notesRef.current = next;
    setNotes(next);
    updatePlacement(id, wid, { x: nx, y: ny }).catch((error) => {
      showToast(error instanceof Error ? error.message : 'No se pudo guardar la posición.');
      if (workspaceIdRef.current === wid) void refreshGraph();
    });
  }, [refreshGraph, showToast]);

  const handleNodeDragStart = useCallback((id: string) => {
    setDraggingNoteId(id);
  }, []);

  const handleNodeDragCancel = useCallback(() => {
    setDraggingNoteId(null);
  }, []);

  const handleNodeHeight = useCallback((id: string, height: number) => {
    const rounded = Math.round(height);
    const target = notesRef.current.find((n) => n.id === id);
    if (!target || Math.abs(target.placement.height - rounded) < 2.5) return;
    const updated = notesRef.current.map((n) => (n.id === id ? { ...n, placement: { ...n.placement, height: rounded } } : n));
    notesRef.current = updated;
    setNotes(updated);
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
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const startMoving = useCallback((id: string) => {
    setSheet(null);
    setSuggestionFlow(null);
    movingNoteIdRef.current = id;
    setMovingNoteId(id);
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const finishMoving = useCallback(() => {
    movingNoteIdRef.current = null;
    setMovingNoteId(null);
  }, []);

  const moveNoteBy = useCallback((dx: number, dy: number) => {
    const wid = workspaceIdRef.current;
    const note = notesRef.current.find((n) => n.id === movingNoteId);
    if (!wid || !note) return;
    const nx = note.placement.x + dx;
    const ny = note.placement.y + dy;
    setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, placement: { ...n.placement, x: nx, y: ny } } : n)));
    updatePlacement(note.id, wid, { x: nx, y: ny }).catch((e) => showToast(e instanceof Error ? e.message : 'No se pudo guardar la posición.'));
  }, [movingNoteId, showToast]);

  const confirmDeleteNote = useCallback((noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId);
    const title = target ? truncate(deriveSummary(target.body).title, 60) : 'esta nota';
    Alert.alert('Eliminar nota', `¿Eliminar "${title}"? Se quitarán sus conexiones y adjuntos. Esta acción no se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          const wid = workspaceIdRef.current;
          if (!wid) return;
          try {
            const { localUris } = await deleteNote(noteId, wid);
            deleteRelativeFiles(localUris);
            setSheet(null);
            setNoteMenu(null);
            setRelationPopover(null);
            setConnectMode(null);
            setConnectDrag(null);
            setFocusedEdgeId(null);
            setMovingNoteId((cur) => (cur === noteId ? null : cur));
            setSelectedIds((prev) => { const next = new Set(prev); next.delete(noteId); return next; });
            setSuggestionFlow((prev) => (prev && prev.sourceId === noteId ? null : prev));
            await refreshGraph();
            showToast('Nota eliminada.');
          } catch (e) {
            Alert.alert('No se pudo eliminar', e instanceof Error ? e.message : 'Intenta de nuevo.');
          }
        },
      },
    ]);
  }, [refreshGraph, showToast]);

  const runSuggestions = useCallback(async (sourceId: string) => {
    const wid = workspaceIdRef.current;
    if (!wid) return;
    const source = notesRef.current.find((n) => n.id === sourceId);
    if (!source) return;
    if (!source.body.trim()) {
      showToast('Escribe algo primero en la nota.');
      return;
    }
    setSheet(null);
    setMovingNoteId(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setSuggestBusy(true);
    try {
      const items = await createSuggestionsForNote(wid, sourceId, 5);
      if (workspaceIdRef.current !== wid || loadingWorkspaceRef.current) return;
      if (!items.length) {
        showToast('No hay coincidencias suficientes por ahora.');
        return;
      }
      setSuggestionFlow({ sourceId, items });
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudieron generar sugerencias.');
    } finally {
      setSuggestBusy(false);
    }
  }, [showToast]);

  const handleSuggestionDecision = useCallback(async (accept: boolean) => {
    const flow = suggestionFlowRef.current;
    if (!flow) return;
    const wid = workspaceIdRef.current;
    if (!wid) return;
    const edgesNow = edgesRef.current;
    const valid = flow.items.filter((s) => notesRef.current.some((n) => n.id === s.targetId) && !isConnected(edgesNow, flow.sourceId, s.targetId));
    const current = valid[0];
    if (!current) {
      setSuggestionFlow(null);
      return;
    }
    setSuggestBusy(true);
    try {
      const result = await setSuggestionStatus(current.id, wid, accept ? 'accepted' : 'rejected');
      if (workspaceIdRef.current !== wid || loadingWorkspaceRef.current) return;
      if (result.edge) {
        setEdges((prev) => (prev.some((e) => e.id === result.edge!.id) ? prev : [...prev, result.edge!]));
        showToast('Conexión guardada.');
      } else {
        showToast('Sugerencia descartada.');
      }
      setSuggestionFlow((prev) => {
        if (!prev) return null;
        const items = prev.items.filter((s) => s.id !== current.id);
        return items.length ? { ...prev, items } : null;
      });
    } catch (e) {
      if (workspaceIdRef.current === wid) showToast(e instanceof Error ? e.message : 'No se pudo actualizar la sugerencia.');
      // Mantener la sugerencia para reintentar; un error no equivale a rechazo.
    } finally {
      setSuggestBusy(false);
    }
  }, [showToast]);

  const handleImport = useCallback(async () => {
    setSheet(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/zip', 'application/x-zip-compressed', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setBusyLabel('Restaurando paquete…');
      const file = new File(asset.uri);
      const bytes = new Uint8Array(await file.bytes());
      const imported = await importContextPack(bytes);
      await loadWorkspaces();
      const ws: Workspace = {
        id: imported.workspace.id,
        name: imported.workspace.name,
        createdAt: imported.workspace.createdAt,
        updatedAt: imported.workspace.updatedAt,
      };
      await loadWorkspace(ws);
      showToast(`Espacio restaurado: ${imported.notes} ${imported.notes === 1 ? 'nota' : 'notas'}.`);
    } catch (e) {
      Alert.alert('No se pudo restaurar el paquete', e instanceof Error ? e.message : 'El archivo no es un Context Pack válido de Margen.');
    } finally {
      setBusyLabel(null);
    }
  }, [loadWorkspaces, loadWorkspace, showToast]);

  // Derivados de UI
  const counts = useMemo(() => connectionCounts(drawnEdges), [drawnEdges]);
  const movingNote = movingNoteId ? notes.find((n) => n.id === movingNoteId) ?? null : null;
  const relationEdge = relationPopover ? edges.find((e) => e.id === relationPopover.edgeId) ?? null : null;
  const noteMenuNote = noteMenu ? notes.find((n) => n.id === noteMenu.noteId) ?? null : null;

  const relationAnchor = useMemo(() => {
    if (!relationPopover || !relationEdge) return null;
    const route = routes.find(item => item.edge.id === relationEdge.id)?.route;
    if (!route) return null;
    const z = renderCamera.z;
    return {
      x: route.labelPoint.x * z + renderCamera.x,
      y: route.labelPoint.y * z + renderCamera.y,
      w: 1,
      h: 1,
    };
  }, [relationPopover, relationEdge, routes, renderCamera.x, renderCamera.y, renderCamera.z]);

  const connectTargetId = useMemo(() => {
    if (!connectDrag) return null;
    return findNoteAtWorld(connectDrag.x, connectDrag.y, connectDrag.sourceId)?.id ?? null;
  }, [connectDrag, findNoteAtWorld]);

  const selectedHandleNote = useMemo(() => {
    if (movingNoteId || suggestionFlow || relationPopover || sheet) return null;
    const id = connectDrag?.sourceId ?? (noteMenu?.mode === 'main' ? noteMenu.noteId : null) ?? ((selectionMode || connectMode) && selectedIds.size === 1 ? [...selectedIds][0] : null);
    if (!id) return null;
    return notes.find((n) => n.id === id) ?? null;
  }, [selectedIds, movingNoteId, suggestionFlow, noteMenu, relationPopover, sheet, selectionMode, connectMode, notes, connectDrag?.sourceId]);

  const connectHandleInfo = useMemo(() => {
    if (!selectedHandleNote) return null;
    const r = rectForNote(selectedHandleNote, renderLevel);
    return { noteId: selectedHandleNote.id, anchor: { x: r.x + r.w, y: r.y + r.h / 2 } };
  }, [selectedHandleNote, renderLevel]);
  const suggestionView = useMemo(() => {
    if (!suggestionFlow) return null;
    if (!notes.some((n) => n.id === suggestionFlow.sourceId)) return null;
    const valid = suggestionFlow.items.filter(
      (s) => notes.some((n) => n.id === s.targetId) && !isConnected(edges, suggestionFlow.sourceId, s.targetId),
    );
    if (!valid.length) return null;
    const current = valid[0];
    const target = notes.find((n) => n.id === current.targetId)!;
    return {
      sourceId: suggestionFlow.sourceId,
      targetId: target.id,
      current,
      total: valid.length,
      targetTitle: truncate(deriveSummary(target.body).title, 80),
    };
  }, [suggestionFlow, notes, edges]);

  const suggestionLine = suggestionView ? { sourceId: suggestionView.sourceId, targetId: suggestionView.targetId } : null;

  const retry = useCallback(async () => {
    if (workspace) {
      await loadWorkspace(workspace);
    } else {
      try {
        const list = await loadWorkspaces();
        if (list[0]) await loadWorkspace(list[0]);
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el espacio.');
      }
    }
  }, [workspace, loadWorkspace, loadWorkspaces]);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <View style={[styles.viewport, { backgroundColor: c.canvas }]} onLayout={handleLayout}>
        <GestureDetector gesture={canvasGesture}>
          <View style={StyleSheet.absoluteFill} accessible={false} pointerEvents={loading || loadError ? 'none' : 'auto'} />
        </GestureDetector>
        {detail === 'overview' && viewportSize.width > 0 ? (
          <Svg pointerEvents="none" width={viewportSize.width} height={viewportSize.height} style={styles.overviewEdges}>
            <AnimatedG animatedProps={overviewMatrix as unknown as AnimatedGProps['animatedProps']}>
              {overviewRoutes.map((r) => (
                <SvgPath
                  key={r.key}
                  d={r.d}
                  stroke={c.connector}
                  strokeWidth={r.width}
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                  strokeLinecap="round"
                />
              ))}
            </AnimatedG>
          </Svg>
        ) : null}
        {detail !== 'overview' && viewportSize.width > 0 ? (
          <EdgesLayer
            notes={visibleNotes}
            routes={routes}
            camX={camX}
            camY={camY}
            camZ={camZ}
            camera={renderCamera}
            viewport={viewportSize}
            suggestion={suggestionLine}
            dragId={dragId}
            dragX={dragX}
            dragY={dragY}
            theme={theme}
            level={detail === 'compact' ? 'compact' : 'detail'}
            draggingId={draggingNoteId}
            highlightIds={selectedIds}
            focusedEdgeId={focusedEdgeId}
            connectPreview={connectDrag ? { sourceId: connectDrag.sourceId, x: connectDrag.x, y: connectDrag.y } : null}
          />
        ) : null}
        <Animated.View
          pointerEvents={loading || loadError ? 'none' : 'box-none'}
          style={[styles.world, { width: worldBounds.w, height: worldBounds.h }, worldStyle]}
        >
          {detail === 'overview'
            ? visibleGroups.map((group) => {
                const z = Math.max(0.15, renderCamera.z);
                const gx = groupWidth;
                const gy = groupHeight;
                return (
                  <Pressable
                    key={group.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${group.count} notas en esta región. Acercar`}
                    onPress={() => {
                      const vp = viewportRef.current;
                      const zoom = 0.65;
                      const cx = group.rect.x + group.rect.w / 2;
                      const cy = group.rect.y + group.rect.h / 2;
                      applyCamera({ z: zoom, x: vp.width / 2 - cx * zoom, y: vp.height / 2 - cy * zoom }, true, true);
                    }}
                    style={[styles.clusterMarker, { left: group.x - originX - gx / 2, top: group.y - originY - gy / 2, width: gx, height: gy }]}
                  >
                    <View
                      pointerEvents="none"
                      style={[styles.clusterSheet, { left: 4 / z, top: 4 / z, width: gx, height: gy, borderRadius: 8 / z, backgroundColor: c.noteSurface, borderColor: c.noteHairline, borderWidth: 1 / z }]}
                    />
                    <View
                      pointerEvents="none"
                      style={[styles.clusterSheet, { left: 0, top: 0, width: gx, height: gy, borderRadius: 8 / z, backgroundColor: c.noteSurface, borderColor: c.noteHairline, borderWidth: 1 / z, padding: 10 / z, gap: 1 / z }]}
                    >
                      <Text style={{ color: c.text, fontSize: 16 / z, lineHeight: 19 / z, fontWeight: '600', letterSpacing: -0.2 / z }}>{group.count}</Text>
                      <Text style={{ color: c.muted, fontSize: 11.5 / z, lineHeight: 15 / z }} numberOfLines={1}>
                        {truncate(deriveSummary(group.representative.body).title, 22)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            : visibleNotes.map((note) => (
                <NoteNode
                  key={note.id}
                  note={note}
                  originX={originX}
                  originY={originY}
                  selected={selectedIds.has(note.id)}
                  targeted={connectDrag ? connectTargetId === note.id : noteMenu?.noteId === note.id || locatedNoteId === note.id}
                  selectionMode={selectionMode}
                  connections={counts.get(note.id) ?? 0}
                  theme={theme}
                  camZ={camZ}
                  zoom={detail === 'compact' ? renderCamera.z : 1}
                  dragId={dragId}
                  dragX={dragX}
                  dragY={dragY}
                  dragPending={dragPending}
                  level={detail === 'compact' ? 'compact' : 'detail'}
                  onOpen={handleNoteOpen}
                  onLongPress={handleNoteLongPress}
                  onToggleSelect={toggleSelect}
                  onDragStart={handleNodeDragStart}
                  onDragEnd={handleDragEnd}
                  onDragCancel={handleNodeDragCancel}
                  onHeight={handleNodeHeight}
                />
              ))}
          {connectHandleInfo && detail !== 'overview' ? (
            <ConnectionHandle
              sourceId={connectHandleInfo.noteId}
              anchorWorld={connectHandleInfo.anchor}
              originX={originX}
              originY={originY}
              zoom={renderCamera.z}
              camZ={camZ}
              onActivate={activateConnectHandle}
              onDragStart={handleConnectDragStart}
              onDragMove={handleConnectDragMove}
              onDragEnd={handleConnectDragEnd}
              onDragCancel={handleConnectDragCancel}
              testID="connect-handle"
            />
          ) : null}
        </Animated.View>

        {!loading && !loadError && notes.length === 0 ? (
          <View style={styles.hintWrap} pointerEvents="box-none">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toca para escribir. Crear nueva nota"
              onPress={createNoteCentered}
              style={({ pressed }) => [styles.hintButton, { backgroundColor: pressed ? c.subtle : 'transparent' }]}
            >
              <Text style={[theme.typography.noteBody, { color: c.muted, fontSize: 16 }]}>Toca para escribir</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.centerOverlay} pointerEvents="none">
            <ActivityIndicator color={c.muted} />
          </View>
        ) : null}

        {loadError ? (
          <View style={[styles.centerOverlay, { backgroundColor: c.canvas, padding: 24 }]}>
            <Text style={[theme.typography.noteHeading, { color: c.text, textAlign: 'center', marginBottom: 8, fontSize: 21 }]}>No se pudo abrir el espacio</Text>
            <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: 16 }]}>{loadError}</Text>
            <Button label="Reintentar" variant="primary" onPress={() => void retry()} />
          </View>
        ) : null}
      </View>

      {/* Accesos discretos: espacio, búsqueda y acciones. El lienzo es la interfaz. */}
      <View style={[styles.topBar, { paddingTop: insets.top + 4, left: insets.left, right: insets.right }]} pointerEvents="box-none">
        {workspaces.length > 1 ? <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Espacio activo: ${workspace?.name ?? 'Personal'}. Cambiar espacio`}
          onPress={() => setSheet('workspace')}
          disabled={loading}
          accessibilityState={{ disabled: loading }}
          style={({ pressed }) => [styles.workspaceButton, { backgroundColor: pressed ? c.subtle : c.canvas }]}
        >
          <Text style={[theme.typography.label, { color: c.text, fontWeight: '600', flexShrink: 1 }]} numberOfLines={1}>
            {workspace?.name ?? ''}
          </Text>
          <Icon name="chevron-down" size={16} color={c.muted} />
        </Pressable> : null}
        <View style={{ flex: 1 }} />
        <IconButton icon="search" label="Buscar notas" onPress={() => {
          menuPointRef.current = null;
          setNoteMenu(null);
          setRelationPopover(null);
          setConnectMode(null);
          setConnectDrag(null);
          setSheet('search');
        }} disabled={loading || !!loadError || selectionMode || !!movingNoteId || !!connectMode || !!suggestionFlow} testID="canvas-search" style={{ backgroundColor: c.canvas }} />
        <IconButton icon="more" label="Acciones del lienzo" onPress={openCanvasMenu} color={c.text} disabled={loading || !!loadError} testID="open-canvas-menu" style={{ backgroundColor: c.canvas }} />
      </View>

      {/* Panel de sugerencia de IA */}
      {suggestionView && !selectionMode && !movingNoteId && !loading ? (
        <View style={[styles.suggestionWrap, { bottom: Math.max(insets.bottom, 12) + 8 }]} pointerEvents="box-none">
          <View style={[styles.suggestionCard, { backgroundColor: c.surface, borderColor: c.divider }]} accessibilityLiveRegion="polite">
            <View style={styles.suggestionHead}>
              <Icon name="sparkle" size={16} color={c.accent} />
              <Text style={[theme.typography.caption, { color: c.accent, fontWeight: '700', flex: 1 }]}>
                Sugerencia de IA · {suggestionView.total === 1 ? '1 de 1' : `1 de ${suggestionView.total}`}
              </Text>
              <IconButton icon="close" label="Ignorar sugerencias" onPress={() => setSuggestionFlow(null)} size={36} iconSize={18} disabled={suggestBusy} />
            </View>
            <Text style={[theme.typography.label, { color: c.text, fontSize: 15 }]} numberOfLines={2}>{suggestionView.targetTitle}</Text>
            <Text style={[theme.typography.metadata, { color: c.muted }]}>{suggestionView.current.reason} Motor local por palabras clave; revisa antes de aceptar.</Text>
            <View style={styles.suggestionActions}>
              <Button label="Rechazar" onPress={() => void handleSuggestionDecision(false)} disabled={suggestBusy} style={{ flex: 1 }} />
              <Button label="Aceptar" icon="check" variant="primary" onPress={() => void handleSuggestionDecision(true)} disabled={suggestBusy} loading={suggestBusy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      ) : null}

      {/* Modo mover sin arrastre */}
      {movingNote && !selectionMode ? (
        <View style={[styles.padWrap, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]} pointerEvents="box-none">
          <View style={[styles.padCard, { backgroundColor: c.surface, borderColor: c.divider }]}>
            <View style={styles.padHead}>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.label, { color: c.text }]}>Mover nota</Text>
                <Text style={[theme.typography.metadata, { color: c.muted }]} numberOfLines={1}>
                  {truncate(deriveSummary(movingNote.body).title, 34)} · X {Math.round(movingNote.placement.x)} · Y {Math.round(movingNote.placement.y)}
                </Text>
              </View>
              <Button label="Listo" variant="primary" onPress={finishMoving} />
            </View>
            <View style={styles.dpadRow}>
              <IconButton icon="arrow-left" label="Mover a la izquierda" variant="outlined" onPress={() => moveNoteBy(-MOVE_STEP, 0)} />
              <IconButton icon="arrow-up" label="Mover hacia arriba" variant="outlined" onPress={() => moveNoteBy(0, -MOVE_STEP)} />
              <IconButton icon="arrow-down" label="Mover hacia abajo" variant="outlined" onPress={() => moveNoteBy(0, MOVE_STEP)} />
              <IconButton icon="arrow-right" label="Mover a la derecha" variant="outlined" onPress={() => moveNoteBy(MOVE_STEP, 0)} />
            </View>
          </View>
        </View>
      ) : null}

      {connectMode ? (
        <HintChip
          label="Toca otra nota o arrastra el punto azul para conectar"
          actionLabel="Cancelar"
          bottomInset={insets.bottom}
          onAction={() => {
            setConnectMode(null);
            setConnectDrag(null);
            setSelectionMode(false);
            setSelectedIds(new Set());
          }}
        />
      ) : null}

      {/* Barra de selección múltiple */}
      {selectionMode && !movingNote && !connectMode ? (
        <View style={[styles.padWrap, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]} pointerEvents="box-none">
          <View style={[styles.padCard, { backgroundColor: c.surface, borderColor: c.divider }]}>
            <Text style={[theme.typography.label, { color: c.text }]} accessibilityLiveRegion="polite">
              {selectedIds.size === 0 ? 'Toca notas para seleccionarlas' : `${selectedIds.size} ${selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}`}
            </Text>
            <View style={styles.selectionActions}>
              {selectedIds.size === 1 ? (
                <Button label="Mover" icon="move" onPress={() => startMoving([...selectedIds][0])} />
              ) : null}
              {selectedIds.size === 2 ? (
                <Button
                  label="Conectar"
                  icon="link"
                  onPress={() => {
                    const ids = [...selectedIds];
                    setConnectState({ sourceId: ids[0], presetTargetId: ids[1] });
                    setSheet('connect');
                  }}
                />
              ) : null}
              <Button
                label="Exportar"
                icon="share"
                disabled={selectedIds.size === 0}
                onPress={() => {
                  setExportConfig({ scope: 'selection', baseIds: [...selectedIds] });
                  setSheet('export');
                }}
              />
              <Button label="Listo" variant="primary" onPress={exitSelection} />
            </View>
          </View>
        </View>
      ) : null}

      {/* Indicador de trabajo en curso */}
      {busyLabel ? (
        <View style={[styles.busyOverlay, { backgroundColor: c.backdrop }]}>
          <View style={[styles.busyCard, { backgroundColor: c.surface, borderColor: c.divider }]} accessibilityLiveRegion="polite">
            <ActivityIndicator color={c.muted} />
            <Text style={[theme.typography.label, { color: c.text, marginTop: 10 }]}>{busyLabel}</Text>
          </View>
        </View>
      ) : null}

      {/* Menú contextual anclado a la nota (sin fondo oscuro ni hoja modal) */}
      {noteMenu && noteMenuNote ? (() => {
        const level = detail === 'compact' ? 'compact' : 'detail';
        const r = rectForNote(noteMenuNote, level);
        const z = renderCamera.z;
        const anchor = { x: r.x * z + renderCamera.x, y: r.y * z + renderCamera.y, w: r.w * z, h: r.h * z };
        const size = noteMenu.mode === 'main' ? { w: 204, h: 140 } : { w: 240, h: 320 };
        return (
          <AnchoredPopover anchor={anchor} size={size} nonModal onClose={() => setNoteMenu(null)} testID="note-context-menu">
            {noteMenu.mode === 'main' ? (
              <>
                <PopoverRow
                  icon="link"
                  label="Conectar"
                  testID="menu-connect"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    setSelectionMode(false);
                    setSelectedIds(new Set([id]));
                    setConnectMode({ sourceId: id });
                  }}
                />
                <PopoverRow
                  icon="check-square"
                  label="Seleccionar"
                  testID="menu-select"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    setSelectionMode(true);
                    setSelectedIds(new Set([id]));
                  }}
                />
                <PopoverRow icon="more" label="Más…" testID="menu-more" onPress={() => setNoteMenu({ noteId: noteMenuNote.id, mode: 'more' })} />
              </>
            ) : (
              <>
                <PopoverRow icon="chevron-left" label="Volver" onPress={() => setNoteMenu({ noteId: noteMenuNote.id, mode: 'main' })} />
                <PopoverRow
                  icon="link"
                  label="Conectar buscando…"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    setConnectState({ sourceId: id });
                    setSheet('connect');
                  }}
                />
                <PopoverRow
                  icon="list"
                  label="Conexiones"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    setConnectionsNoteId(id);
                    setSheet('connections');
                  }}
                />
                <PopoverRow
                  icon="move"
                  label="Mover con flechas"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    startMoving(id);
                  }}
                />
                <PopoverRow
                  icon="share"
                  label="Exportar nota y vecinas"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    setExportConfig({ scope: 'neighbors', baseIds: [id] });
                    setSheet('export');
                  }}
                />
                <PopoverRow
                  icon="sparkle"
                  label="Sugerir conexiones"
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    void runSuggestions(id);
                  }}
                />
                <PopoverRow
                  icon="trash"
                  label="Eliminar nota"
                  danger
                  onPress={() => {
                    const id = noteMenuNote.id;
                    setNoteMenu(null);
                    confirmDeleteNote(id);
                  }}
                />
              </>
            )}
          </AnchoredPopover>
        );
      })() : null}

      {relationPopover && relationEdge && relationAnchor ? (
        <RelationPopover
          state={relationPopover}
          edges={edges}
          notes={notes}
          anchor={relationAnchor}
          onChangeType={(type) => void changeRelationType(type)}
          onSwapDirection={() => void swapRelationDirection()}
          onRemove={removeRelation}
          onClose={closeRelationPopover}
        />
      ) : null}

      {/* Hojas modales */}
      <WorkspaceSheet
        visible={sheet === 'workspace'}
        onClose={() => setSheet(null)}
        workspaces={workspaces}
        activeId={workspace?.id ?? ''}
        onRefresh={async () => { await loadWorkspaces(); }}
        onSwitch={async (id) => {
          const list = await listWorkspaces();
          setWorkspaces(list);
          const ws = list.find((w) => w.id === id);
          if (ws) await loadWorkspace(ws);
        }}
      />

      <SearchSheet
        visible={sheet === 'search'}
        onClose={() => setSheet(null)}
        workspaceId={workspace?.id ?? ''}
        onPick={openSearchResult}
        onLocate={locateSearchResult}
      />

      <OutlineSheet
        visible={sheet === 'outline'}
        onClose={() => setSheet(null)}
        workspaceId={workspace?.id ?? ''}
        notes={notes}
        edges={drawnEdges}
        selected={selectedIds}
        onToggleSelect={(id) => {
          setSelectionMode(true);
          setSuggestionFlow(null);
          toggleSelect(id);
        }}
        onOpen={(note) => {
          setSheet(null);
          openNote(note.id);
        }}
        onChanged={refreshGraph}
      />

      <Sheet visible={sheet === 'menu'} title="Acciones del lienzo" onClose={() => { menuPointRef.current = null; setSheet(null); }} testID="canvas-menu-sheet">
        <View>
          <RowAction icon="plus" label="Nueva nota" testID="new-note" onPress={createNoteFromMenu} disabled={loading || !!loadError} />
          <RowAction icon="folder" label="Espacios" description={workspace?.name} onPress={() => setSheet('workspace')} />
          <RowAction icon="search" label="Buscar" testID="open-search" description="Buscar por texto en este espacio" onPress={() => setSheet('search')} />
          <RowAction icon="list" label="Lista de notas" description="Ver notas y conexiones como lista accesible" onPress={() => setSheet('outline')} />
          <RowAction
            icon="check-square"
            label="Seleccionar notas"
            description="Elige varias notas para conectar o exportar"
            onPress={() => { setSelectionMode(true); setSelectedIds(new Set()); setSuggestionFlow(null); setSheet(null); }}
          />
          <RowAction
            icon="share"
            label="Exportar contexto…"
            description="Revisa y comparte notas, adjuntos y relaciones"
            onPress={() => { setExportConfig({ scope: 'workspace', baseIds: [] }); setSheet('export'); }}
          />
          <RowAction
            icon="import"
            label="Importar / restaurar paquete…"
            description="Restaura un Context Pack como espacio nuevo"
            onPress={() => void handleImport()}
          />
          <RowAction icon="minus" label="Alejar" description={`Zoom actual: ${zoomLabel}%`} onPress={() => { setSheet(null); zoomBy(0.8); }} />
          <RowAction icon="plus" label="Acercar" description={`Zoom actual: ${zoomLabel}%`} onPress={() => { setSheet(null); zoomBy(1.25); }} />
          <RowAction icon="fit" label="Ver todas las notas" description="Ajusta el zoom para encuadrar el espacio" onPress={() => { setSheet(null); fitView(); }} />
        </View>
      </Sheet>

      <ConnectSheet
        visible={sheet === 'connect' && !!connectState}
        onClose={() => setSheet(null)}
        workspaceId={workspace?.id ?? ''}
        sourceId={connectState?.sourceId ?? ''}
        presetTargetId={connectState?.presetTargetId ?? null}
        notes={notes}
        edges={edges}
        onConnected={(edge) => {
          setEdges((prev) => (prev.some((e) => e.id === edge.id) ? prev : [...prev, edge]));
          setFocusedEdgeId(edge.id);
          setRelationPopover({ edgeId: edge.id, fromId: edge.sourceId, toId: edge.targetId });
          showToast('Conexión guardada.');
        }}
      />

      <ConnectionsSheet
        visible={sheet === 'connections' && !!connectionsNoteId}
        onClose={() => setSheet(null)}
        workspaceId={workspace?.id ?? ''}
        noteId={connectionsNoteId ?? ''}
        focusedEdgeId={focusedEdgeId}
        notes={notes}
        edges={drawnEdges}
        onOpen={openNote}
        onChanged={refreshGraph}
        onAdd={() => {
          if (!connectionsNoteId) return;
          setConnectState({ sourceId: connectionsNoteId });
          setSheet('connect');
        }}
      />

      {workspace && exportConfig ? (
        <ExportSheet
          visible={sheet === 'export'}
          onClose={() => setSheet(null)}
          workspace={workspace}
          notes={notes}
          edges={edges}
          initialScope={exportConfig.scope}
          initialBaseIds={exportConfig.baseIds}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  clusterMarker: { position: 'absolute', overflow: 'visible' },
  clusterSheet: { position: 'absolute', overflow: 'hidden' },
  viewport: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  overviewEdges: { position: 'absolute', left: 0, top: 0 },
  world: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left', overflow: 'visible' },
  hintWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  hintButton: { minHeight: 48, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  centerOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center',
    paddingLeft: 12, paddingRight: 8, gap: 2,
  },
  workspaceButton: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 8, flexShrink: 1, maxWidth: 240,
  },
  suggestionWrap: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 20, alignItems: 'center' },
  suggestionCard: {
    width: '100%', maxWidth: 520, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6,
  },
  suggestionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  suggestionActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  padWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, alignItems: 'center' },
  padCard: { width: '100%', maxWidth: 520, borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  padHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dpadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10 },
  selectionActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  busyOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  busyCard: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 20, alignItems: 'center', minWidth: 200 },
});
