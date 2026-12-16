import { useCallback, useEffect, useRef, useState } from 'react';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { useIsFocused } from 'expo-router';
import type { NoticeOptions } from '@/components/Dialog';
import type { ToastOptions } from '@/components/Toast';
import type { Edge, NoteWithPlacement, Workspace } from '@/domain/types';
import {
  getCamera,
  getSetting,
  listWorkspaces,
  loadWorkspaceGraph,
  setSetting,
} from '@/infrastructure/db/repository';
import { importContextPack } from '@/infrastructure/export/packService';
import { relativeToUri } from '@/infrastructure/files/fileStore';
import { estimateNodeHeight } from '@/features/canvas/layout';
import { afterSheetClose } from '@/features/editor/screen/sheetTransition';
import type { CanvasCamera } from './useCanvasCamera';
import type { CanvasState } from './useCanvasState';

export type LoadWorkspaceResult =
  | { ok: true }
  | { ok: false; error: string; stale?: boolean };

interface UseCanvasSessionOptions {
  state: CanvasState;
  camera: CanvasCamera;
  showToast: (message: string, options?: ToastOptions) => void;
  notice: (options: NoticeOptions) => void;
  /** Indica si hay una hoja abierta para esperar su salida antes de abrir el selector nativo. */
  sheetOpen?: boolean;
}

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
    return {
      ...n,
      placement: { ...n.placement, height: n.placement.height > 20 ? n.placement.height : estimateNodeHeight(n) },
      imageUri: uri,
    };
  });
}

/**
 * Sesión de datos del lienzo: espacios, carga con seq monotónico (la solicitud
 * más nueva gana), refresco con revisión de grafo e importación de paquetes.
 * `resetCanvasSession()` limpia todo el estado transitorio del lienzo.
 */
export function useCanvasSession({ state, camera, showToast, notice, sheetOpen = false }: UseCanvasSessionOptions) {
  const {
    workspaceIdRef, loadingRef, notesRef, edgesRef,
    resetTransient, setBusyLabel, setSheet, setSelectedIds,
    setNoteMenu, setMovingNoteId, setSuggestionFlow,
  } = state;
  const { resetDrag, applyCamera } = camera;

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [notes, setNotes] = useState<NoteWithPlacement[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const graphRevisionRef = useRef(0);
  const sheetOpenRef = useRef(sheetOpen);
  sheetOpenRef.current = sheetOpen;

  useEffect(() => { notesRef.current = notes; }, [notes, notesRef]);
  useEffect(() => { edgesRef.current = edges; }, [edges, edgesRef]);

  const resetCanvasSession = useCallback(() => {
    loadSeqRef.current += 1;
    graphRevisionRef.current += 1;
    resetTransient();
    resetDrag();
    workspaceIdRef.current = null;
    loadingRef.current = false;
    notesRef.current = [];
    edgesRef.current = [];
    setNotes([]);
    setEdges([]);
    setLoading(false);
    setLoadError(null);
  }, [edgesRef, loadingRef, notesRef, resetDrag, resetTransient, workspaceIdRef]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      resetCanvasSession();
    };
  }, [resetCanvasSession]);

  const loadWorkspaces = useCallback(async () => {
    const list = await listWorkspaces();
    if (!mountedRef.current) return list;
    setWorkspaces(list);
    setWorkspace((current) => (current ? list.find((ws) => ws.id === current.id) ?? current : current));
    return list;
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    await loadWorkspaces();
  }, [loadWorkspaces]);

  const loadWorkspace = useCallback(async (ws: Workspace): Promise<LoadWorkspaceResult> => {
    resetCanvasSession();
    const seq = ++loadSeqRef.current;
    loadingRef.current = true;
    workspaceIdRef.current = ws.id;
    setLoading(true);
    setLoadError(null);
    setWorkspace(ws);
    try {
      const [graph, cam] = await Promise.all([loadWorkspaceGraph(ws.id), getCamera(ws.id)]);
      if (!mountedRef.current || seq !== loadSeqRef.current) {
        return { ok: false, stale: true, error: 'Carga reemplazada por otro espacio.' };
      }
      const hydrated = hydrateNotes(graph.notes);
      notesRef.current = hydrated;
      edgesRef.current = graph.edges;
      setNotes(hydrated);
      setEdges(graph.edges);
      applyCamera(cam, false);
      graphRevisionRef.current += 1;
      await setSetting('activeWorkspaceId', ws.id);
      if (!mountedRef.current || seq !== loadSeqRef.current) {
        return { ok: false, stale: true, error: 'Carga reemplazada por otro espacio.' };
      }
      return { ok: true };
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : 'No se pudo abrir el espacio.';
      if (!mountedRef.current || seq !== loadSeqRef.current) {
        return { ok: false, stale: true, error: message };
      }
      setLoadError(message);
      return { ok: false, error: message };
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [applyCamera, edgesRef, loadingRef, notesRef, resetCanvasSession, workspaceIdRef]);

  const switchWorkspace = useCallback(async (id: string) => {
    const list = await listWorkspaces();
    if (mountedRef.current) setWorkspaces(list);
    const ws = list.find((w) => w.id === id);
    if (!ws) throw new Error('El espacio ya no existe.');
    const result = await loadWorkspace(ws);
    if (!result.ok) throw new Error(result.error);
  }, [loadWorkspace]);

  /** Refresca el grafo del espacio activo; descarta respuestas obsoletas y preserva posiciones locales. */
  const refreshGraph = useCallback(async () => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    const loadSeq = loadSeqRef.current;
    const revision = ++graphRevisionRef.current;
    try {
      const graph = await loadWorkspaceGraph(wid);
      if (
        !mountedRef.current ||
        loadSeq !== loadSeqRef.current ||
        revision !== graphRevisionRef.current ||
        workspaceIdRef.current !== wid ||
        loadingRef.current
      ) return;
      const localById = new Map(notesRef.current.map((n) => [n.id, n]));
      const hydrated = hydrateNotes(graph.notes).map((n) => {
        const local = localById.get(n.id);
        if (!local) return n;
        const lp = local.placement;
        if (lp.x === n.placement.x && lp.y === n.placement.y && lp.height === n.placement.height) return n;
        return { ...n, placement: { ...n.placement, x: lp.x, y: lp.y, height: lp.height } };
      });
      notesRef.current = hydrated;
      edgesRef.current = graph.edges;
      setNotes(hydrated);
      setEdges(graph.edges);
      const existing = new Set(hydrated.map((n) => n.id));
      setSelectedIds((prev) => {
        const next = new Set([...prev].filter((id) => existing.has(id)));
        return next.size === prev.size ? prev : next;
      });
      setMovingNoteId((prev) => (prev && !existing.has(prev) ? null : prev));
      setNoteMenu((prev) => (prev && !existing.has(prev.noteId) ? null : prev));
      setSuggestionFlow((prev) => {
        if (!prev) return null;
        if (!existing.has(prev.sourceId)) return null;
        const items = prev.items.filter((s) => existing.has(s.targetId));
        if (items.length === prev.items.length) return prev;
        return items.length ? { ...prev, items } : null;
      });
    } catch (e) {
      if (
        !mountedRef.current ||
        loadSeq !== loadSeqRef.current ||
        revision !== graphRevisionRef.current ||
        workspaceIdRef.current !== wid
      ) return;
      showToast(e instanceof Error ? e.message : 'No se pudo actualizar el lienzo.');
    }
  }, [edgesRef, loadingRef, notesRef, setMovingNoteId, setNoteMenu, setSelectedIds, setSuggestionFlow, showToast, workspaceIdRef]);

  const loadWorkspaceRef = useRef(loadWorkspace);
  useEffect(() => { loadWorkspaceRef.current = loadWorkspace; }, [loadWorkspace]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await loadWorkspaces();
        if (!alive) return;
        const saved = await getSetting('activeWorkspaceId');
        if (!alive) return;
        const active = list.find((w) => w.id === saved) ?? list[0];
        if (active) await loadWorkspaceRef.current(active);
        else {
          loadingRef.current = false;
          setLoading(false);
        }
      } catch (e) {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el almacenamiento local.');
        loadingRef.current = false;
        setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [loadWorkspaces, loadingRef]);

  const focused = useIsFocused();
  useEffect(() => {
    if (focused && workspaceIdRef.current && !loadingRef.current) void refreshGraph();
  }, [focused, refreshGraph, loadingRef, workspaceIdRef]);

  const retry = useCallback(async () => {
    if (workspace) {
      await loadWorkspace(workspace);
      return;
    }
    try {
      const list = await loadWorkspaces();
      if (list[0]) await loadWorkspace(list[0]);
      else {
        loadingRef.current = false;
        setLoading(false);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el espacio.');
      loadingRef.current = false;
      setLoading(false);
    }
  }, [loadWorkspace, loadWorkspaces, loadingRef, workspace]);

  const importPack = useCallback(async () => {
    const hadSheet = sheetOpenRef.current;
    setSheet(null);
    if (hadSheet) await afterSheetClose(true);
    if (!mountedRef.current) return;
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
      const loaded = await loadWorkspace(ws);
      if (!loaded.ok) {
        if (!loaded.stale) notice({ title: 'No se pudo abrir el espacio restaurado', message: loaded.error });
        return;
      }
      showToast(`Espacio restaurado: ${imported.notes} ${imported.notes === 1 ? 'nota' : 'notas'}.`);
    } catch (e) {
      notice({
        title: 'No se pudo restaurar el paquete',
        message: e instanceof Error ? e.message : 'El archivo no es un Context Pack válido de Margen.',
      });
    } finally {
      setBusyLabel(null);
    }
  }, [loadWorkspace, loadWorkspaces, notice, setBusyLabel, setSheet, showToast]);

  return {
    workspaces,
    workspace,
    notes,
    edges,
    loading,
    loadError,
    setNotes,
    setEdges,
    notesRef,
    edgesRef,
    workspaceIdRef,
    loadingRef,
    loadWorkspaces,
    refreshWorkspaces,
    loadWorkspace,
    switchWorkspace,
    refreshGraph,
    resetCanvasSession,
    retry,
    importPack,
  };
}

export type CanvasSession = ReturnType<typeof useCanvasSession>;
