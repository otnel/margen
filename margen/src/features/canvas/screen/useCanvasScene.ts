import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { canvasEdges } from '@/domain/knowledge';
import { connectionCounts, isConnected } from '@/domain/graph';
import { deriveSummary, truncate } from '@/domain/text';
import {
  allocateConnectorPorts,
  boundRouteList,
  buildCanvasRoutes,
  groupConnections,
  groupNotes,
  indexNotes,
  intersects,
  queryNotes,
  visibleWorld,
  RouteCache,
  type DetailLevel,
  type SpatialIndex,
} from '@/features/canvas/spatial';
import { edgeBounds, rectForNote, routeEdge, type Rect } from '@/features/canvas/layout';
import type { NoteRenderLevel } from '@/features/canvas/composition';
import { evaluateLens } from '@/features/lenses/lensPresentation';
import { MAX_RENDERED_NODES } from './constants';
import type { CanvasCamera } from './useCanvasCamera';
import type { CanvasState } from './useCanvasState';

interface UseCanvasSceneOptions {
  notes: NoteWithPlacement[];
  edges: Edge[];
  camera: CanvasCamera;
  state: CanvasState;
}

interface HitContext {
  spatialIndex: SpatialIndex;
  routes: ReturnType<typeof buildCanvasRoutes>;
  renderLevel: NoteRenderLevel;
  detail: DetailLevel;
}

/**
 * Derivados de render del lienzo: índice espacial, presupuesto de nodos y
 * rutas con caché estable, grupos de resumen, anclas de popovers y datos de
 * la nota enfocada. No muta sesión ni cámara.
 */
export function useCanvasScene({ notes, edges, camera, state }: UseCanvasSceneOptions) {
  const { camZ, renderCamera, viewportSize } = camera;
  const {
    selectedIds, selectionMode, movingNoteId, suggestionFlow,
    connectMode, connectDrag, noteMenu, locatedNoteId,
    relationPopover, focusedEdgeId, sheet, lens,
  } = state;

  const spatialIndex = useMemo(() => indexNotes(notes), [notes]);
  const detail: DetailLevel = selectionMode || movingNoteId || suggestionFlow || connectMode ? 'detail' : renderCamera.level;
  const renderLevel: NoteRenderLevel = detail === 'compact' ? 'compact' : 'detail';
  const viewRect = useMemo(() => visibleWorld(renderCamera, viewportSize.width, viewportSize.height), [renderCamera, viewportSize]);
  const screenRect = useMemo(() => visibleWorld(renderCamera, viewportSize.width, viewportSize.height, 0), [renderCamera, viewportSize]);
  const drawnEdges = useMemo(() => canvasEdges(notes, edges), [notes, edges]);
  // Énfasis de la lente activa: cálculo puro O(N + E) una vez por cambio de
  // lente/grafo/selección; no altera visibilidad, presupuestos ni rutas.
  const lensResult = useMemo(
    () => evaluateLens({ lens, notes, edges: drawnEdges, selectedIds }),
    [lens, notes, drawnEdges, selectedIds],
  );
  // Target highlight updates change connectDrag x/y; keeping only the source id
  // as a dependency avoids invalidating budgets and routes on each target change.
  const connectDragSourceId = connectDrag?.sourceId ?? null;

  const renderPriorityIds = useMemo(() => {
    const ids = new Set<string>();
    for (const id of selectedIds) ids.add(id);
    if (connectMode) ids.add(connectMode.sourceId);
    if (connectDragSourceId) ids.add(connectDragSourceId);
    if (noteMenu) ids.add(noteMenu.noteId);
    if (locatedNoteId) ids.add(locatedNoteId);
    if (movingNoteId) ids.add(movingNoteId);
    if (suggestionFlow) {
      ids.add(suggestionFlow.sourceId);
      for (const item of suggestionFlow.items) ids.add(item.targetId);
    }
    return ids;
  }, [selectedIds, connectMode, connectDragSourceId, noteMenu, locatedNoteId, movingNoteId, suggestionFlow]);

  // Presupuesto de render: el detalle forzado en zoom bajo nunca monta nodos ilimitados.
  const queriedNotes = useMemo(() => queryNotes(spatialIndex, viewRect), [spatialIndex, viewRect]);
  const visibleNotes = useMemo(() => (
    detail === 'overview' || queriedNotes.length <= MAX_RENDERED_NODES
      ? queriedNotes
      : boundRouteList(queriedNotes, (n) => n.id, { limit: MAX_RENDERED_NODES, priorityIds: renderPriorityIds })
  ), [queriedNotes, detail, renderPriorityIds]);
  const visibleIds = useMemo(() => new Set(visibleNotes.map((n) => n.id)), [visibleNotes]);

  const edgeIndex = useMemo(() => {
    const index = new Map<string, typeof drawnEdges>();
    for (const e of drawnEdges) for (const id of [e.sourceId, e.targetId]) {
      const list = index.get(id);
      if (list) list.push(e); else index.set(id, [e]);
    }
    return index;
  }, [drawnEdges]);
  const visibleEdges = useMemo(() => {
    const found = new Map<string, (typeof drawnEdges)[number]>();
    for (const id of visibleIds) for (const e of edgeIndex.get(id) ?? []) {
      // Keep incident edges even when their other endpoint is outside the viewport.
      found.set(e.id, e);
    }
    return [...found.values()];
  }, [visibleIds, edgeIndex]);

  const portOffsets = useMemo(() => allocateConnectorPorts(spatialIndex.rects, drawnEdges), [spatialIndex, drawnEdges]);
  const priorityEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    if (focusedEdgeId) ids.add(focusedEdgeId);
    if (relationPopover) ids.add(relationPopover.edgeId);
    if (!selectedIds.size && !connectMode && !connectDragSourceId && !suggestionFlow) return ids;
    const suggestionTargets = suggestionFlow ? new Set(suggestionFlow.items.map((s) => s.targetId)) : null;
    for (const e of drawnEdges) {
      if (selectedIds.has(e.sourceId) || selectedIds.has(e.targetId)) { ids.add(e.id); continue; }
      if (connectMode && (e.sourceId === connectMode.sourceId || e.targetId === connectMode.sourceId)) { ids.add(e.id); continue; }
      if (connectDragSourceId && (e.sourceId === connectDragSourceId || e.targetId === connectDragSourceId)) { ids.add(e.id); continue; }
      if (suggestionFlow && suggestionTargets && (e.sourceId === suggestionFlow.sourceId || e.targetId === suggestionFlow.sourceId || suggestionTargets.has(e.targetId) || suggestionTargets.has(e.sourceId))) {
        ids.add(e.id);
      }
    }
    return ids;
  }, [focusedEdgeId, relationPopover, selectedIds, connectMode, connectDragSourceId, suggestionFlow, drawnEdges]);

  const routeCache = useMemo(() => new RouteCache(2048), []);
  const routeRevisionCacheRef = useRef<{ spatialIndex: SpatialIndex; edgeCount: number; hash: string } | null>(null);
  const routeRevision = useMemo(() => {
    // Overview routes use their own marker-level cache; skip hashing every rect.
    if (detail === 'overview') return `${spatialIndex.rects.size}:${edges.length}:overview`;
    const cached = routeRevisionCacheRef.current;
    // Reuse the hash across detail/compact toggles for the same layout/graph.
    if (cached && cached.spatialIndex === spatialIndex && cached.edgeCount === edges.length) return cached.hash;
    // Hash the indexed rectangles (x, y, measured width/height) instead of only
    // placement: note moves, height measurements and composition width changes
    // all invalidate cached routes, while pan/zoom reuse the same revision.
    let hash = spatialIndex.rects.size * 131 + edges.length;
    for (const r of spatialIndex.rects.values()) {
      hash = (hash * 31 + Math.round(r.x * 10)) | 0;
      hash = (hash * 31 + Math.round(r.y * 10)) | 0;
      hash = (hash * 31 + Math.round(r.w * 10)) | 0;
      hash = (hash * 31 + Math.round(r.h * 10)) | 0;
    }
    const revision = `${spatialIndex.rects.size}:${edges.length}:${hash}`;
    routeRevisionCacheRef.current = { spatialIndex, edgeCount: edges.length, hash: revision };
    return revision;
  }, [spatialIndex, edges.length, detail]);

  const routes = useMemo(
    () => detail === 'overview' ? [] : buildCanvasRoutes(
      visibleNotes,
      visibleEdges,
      renderLevel,
      portOffsets,
      spatialIndex.rects,
      { viewport: screenRect, priorityEdgeIds, cache: routeCache, revision: routeRevision },
    ),
    [visibleNotes, visibleEdges, renderLevel, detail, portOffsets, spatialIndex, screenRect, priorityEdgeIds, routeCache, routeRevision],
  );
  const hitContextRef = useRef<HitContext>({ spatialIndex, routes, renderLevel, detail });
  useLayoutEffect(() => { hitContextRef.current = { spatialIndex, routes, renderLevel, detail }; }, [spatialIndex, routes, renderLevel, detail]);

  const groups = useMemo(() => detail === 'overview' ? groupNotes(notes) : [], [notes, detail]);
  const overviewEdges = useMemo(() => detail === 'overview' ? groupConnections(notes, drawnEdges) : [], [notes, drawnEdges, detail]);
  const groupWidth = 96 / Math.max(0.15, renderCamera.z);
  const groupHeight = 56 / Math.max(0.15, renderCamera.z);
  const visibleGroups = useMemo(
    () => groups.filter((g) => intersects({ x: g.x - groupWidth / 2, y: g.y - groupHeight / 2, w: groupWidth, h: groupHeight }, viewRect)),
    [groups, viewRect, groupWidth, groupHeight],
  );

  const worldBounds = useMemo(() => {
    // Keep the native view bounded to the mounted content, not the entire workspace.
    const b = edgeBounds(visibleNotes, renderLevel);
    if (!b || detail === 'overview') return viewRect;
    const x = Math.min(b.x, viewRect.x), y = Math.min(b.y, viewRect.y);
    return {
      x, y,
      w: Math.max(b.x + b.w, viewRect.x + viewRect.w) - x,
      h: Math.max(b.y + b.h, viewRect.y + viewRect.h) - y,
    };
  }, [visibleNotes, viewRect, detail, renderLevel]);
  const originX = worldBounds.x;
  const originY = worldBounds.y;

  // Las aristas de resumen se dibujan en un SVG del tamaño del viewport (coordenadas de pantalla)
  // para no rasterizar un bitmap gigante en zoom lejano.
  const overviewCacheRef = useRef<{
    groups: typeof visibleGroups;
    edges: typeof overviewEdges;
    z: number;
    routes: { key: string; d: string; width: number }[];
  } | null>(null);
  const overviewRoutes = useMemo(() => {
    if (detail !== 'overview') return [] as { key: string; d: string; width: number }[];
    const z = Math.max(0.15, renderCamera.z);
    const previous = overviewCacheRef.current;
    if (
      previous &&
      previous.z === z &&
      previous.edges === overviewEdges &&
      previous.groups.length === visibleGroups.length &&
      visibleGroups.every((group, index) => previous.groups[index] === group)
    ) {
      return previous.routes;
    }
    const w = 96 / z;
    const h = 56 / z;
    const markers = new Map<string, Rect>();
    // Build the obstacle set once; routeEdge skips the two endpoint rects by identity.
    const obstacles: Rect[] = [];
    for (const g of visibleGroups) {
      const rect = { x: g.x - w / 2, y: g.y - h / 2, w, h };
      markers.set(g.id, rect);
      obstacles.push(rect);
    }
    const out: { key: string; d: string; width: number }[] = [];
    for (const edge of overviewEdges) {
      const a = markers.get(edge.source);
      const b = markers.get(edge.target);
      if (!a || !b) continue;
      const route = routeEdge(a, b, obstacles, { clearance: 8 / z, cornerRadius: 8 / z });
      const weight = Math.min(0.55, Math.log2(edge.count) * 0.14);
      out.push({ key: edge.source + '|' + edge.target, d: route.d, width: 1.05 + weight });
    }
    overviewCacheRef.current = { groups: visibleGroups, edges: overviewEdges, z, routes: out };
    return out;
  }, [detail, visibleGroups, overviewEdges, renderCamera.z]);

  const findNoteAtWorld = useCallback((x: number, y: number, excludeId?: string): NoteWithPlacement | null => {
    // A drop target is forgiving in screen pixels, not world units: zoom must not
    // make connecting notes arbitrarily difficult or accidentally generous.
    const slop = 16 / Math.max(0.15, camZ.value);
    const { spatialIndex: index, renderLevel: level } = hitContextRef.current;
    const candidates = queryNotes(index, { x: x - slop, y: y - slop, w: slop * 2, h: slop * 2 });
    let closest: NoteWithPlacement | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const note of candidates) {
      if (note.id === excludeId) continue;
      const r = rectForNote(note, level);
      const dx = Math.max(r.x - x, 0, x - r.x - r.w);
      const dy = Math.max(r.y - y, 0, y - r.y - r.h);
      const distance = Math.hypot(dx, dy);
      if (distance <= slop && distance < bestDistance) {
        bestDistance = distance;
        closest = note;
      }
    }
    return closest;
  }, [camZ]);

  const counts = useMemo(() => connectionCounts(drawnEdges), [drawnEdges]);
  const movingNote = useMemo(
    () => (movingNoteId ? notes.find((n) => n.id === movingNoteId) ?? null : null),
    [notes, movingNoteId],
  );
  const relationEdge = useMemo(
    () => (relationPopover ? edges.find((e) => e.id === relationPopover.edgeId) ?? null : null),
    [edges, relationPopover],
  );
  const noteMenuNote = useMemo(
    () => (noteMenu ? notes.find((n) => n.id === noteMenu.noteId) ?? null : null),
    [notes, noteMenu],
  );

  const relationAnchor = useMemo(() => {
    if (!relationPopover || !relationEdge) return null;
    const route = routes.find((item) => item.edge.id === relationEdge.id)?.route;
    if (!route) return null;
    const z = renderCamera.z;
    return {
      x: route.labelPoint.x * z + renderCamera.x,
      y: route.labelPoint.y * z + renderCamera.y,
      w: 1,
      h: 1,
    };
  }, [relationPopover, relationEdge, routes, renderCamera.x, renderCamera.y, renderCamera.z]);

  const noteMenuAnchor = useMemo(() => {
    if (!noteMenu || !noteMenuNote) return null;
    const r = rectForNote(noteMenuNote, renderLevel);
    const z = renderCamera.z;
    return { x: r.x * z + renderCamera.x, y: r.y * z + renderCamera.y, w: r.w * z, h: r.h * z };
  }, [noteMenu, noteMenuNote, renderLevel, renderCamera.x, renderCamera.y, renderCamera.z]);

  // El destino se resuelve una sola vez en handleConnectDragMove; esa ref se
  // actualiza antes del setConnectDrag que provoca este render.
  const connectTargetRef = useRef<string | null>(null);
  const connectTargetId = useMemo(
    () => (connectDrag ? connectTargetRef.current : null),
    [connectDrag, connectTargetRef],
  );

  const selectedHandleNote = useMemo(() => {
    if (movingNoteId || suggestionFlow || relationPopover || sheet) return null;
    const id = connectDragSourceId ?? (noteMenu?.mode === 'main' ? noteMenu.noteId : null) ?? ((selectionMode || connectMode) && selectedIds.size === 1 ? [...selectedIds][0] : null);
    if (!id) return null;
    return notes.find((n) => n.id === id) ?? null;
  }, [selectedIds, movingNoteId, suggestionFlow, noteMenu, relationPopover, sheet, selectionMode, connectMode, notes, connectDragSourceId]);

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

  const suggestionLine = useMemo(
    () => (suggestionView ? { sourceId: suggestionView.sourceId, targetId: suggestionView.targetId } : null),
    [suggestionView],
  );

  return {
    spatialIndex,
    detail,
    renderLevel,
    viewRect,
    screenRect,
    visibleNotes,
    visibleIds,
    drawnEdges,
    lensResult,
    visibleEdges,
    portOffsets,
    routes,
    hitContextRef,
    groups,
    overviewEdges,
    groupWidth,
    groupHeight,
    visibleGroups,
    worldBounds,
    originX,
    originY,
    overviewRoutes,
    findNoteAtWorld,
    counts,
    movingNote,
    relationEdge,
    noteMenuNote,
    relationAnchor,
    noteMenuAnchor,
    connectTargetId,
    connectTargetRef,
    selectedHandleNote,
    connectHandleInfo,
    suggestionView,
    suggestionLine,
  };
}

export type CanvasScene = ReturnType<typeof useCanvasScene>;
