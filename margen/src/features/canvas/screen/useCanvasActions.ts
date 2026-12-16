import { useCallback, useEffect, useRef } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import type { ConfirmOptions, NoticeOptions } from '@/components/Dialog';
import type { ToastOptions } from '@/components/Toast';
import { newId } from '@/domain/ids';
import { noteLink } from '@/domain/knowledge';
import { referencedAttachmentIds } from '@/domain/mediaTokens';
import { templateBody } from '@/domain/templates';
import { deriveSummary, truncate } from '@/domain/text';
import type { NoteWithPlacement } from '@/domain/types';
import * as haptics from '@/design/haptics';
import { deleteNote, saveNote, updatePlacement } from '@/infrastructure/db/repository';
import { deleteRelativeFiles } from '@/infrastructure/files/fileStore';
import { arrangeInGrid, gridColumnsForViewport } from '@/features/canvas/arrange';
import { estimateNodeHeight, findFreeSpot, rectForNote } from '@/features/canvas/layout';
import { afterSheetClose } from '@/features/editor/screen/sheetTransition';
import { DEFAULT_NOTE_WIDTH } from './constants';
import type { SheetName } from './types';
import type { CanvasCamera } from './useCanvasCamera';
import type { CanvasSession } from './useCanvasSession';
import type { CanvasState } from './useCanvasState';

/** Desplazamiento de la copia respecto a la nota original al duplicar. */
const DUPLICATE_OFFSET = 32;

interface UseCanvasActionsOptions {
  router: ReturnType<typeof useRouter>;
  state: CanvasState;
  session: CanvasSession;
  camera: CanvasCamera;
  showToast: (message: string, options?: ToastOptions) => void;
  confirm: (options: ConfirmOptions) => void;
  notice: (options: NoticeOptions) => void;
}

/** Navegación, creación de notas, selección, movimiento y utilidades del menú del lienzo. */
export function useCanvasActions({ router, state, session, camera, showToast, confirm, notice }: UseCanvasActionsOptions) {
  const {
    workspaceIdRef, loadingRef, notesRef, edgesRef, menuPointRef,
    selectionModeRef, movingNoteIdRef,
    clearLocatedNote, markLocated,
    selectedIds, movingNoteId, sheet,
    setSheet, setSearchTag, setStatsNoteId, setNoteMenu, setRelationPopover, setConnectMode, setConnectDrag, setFocusedEdgeId,
    setSelectedIds, setSelectionMode, setMovingNoteId, setSuggestionFlow,
    setExportConfig,
  } = state;
  const { setNotes, setEdges, refreshGraph } = session;
  const {
    camX, camY, camZ, viewportRef,
    applyCamera, centerOnNote, ensureDetailView, getCameraState, zoomBy, fitView,
  } = camera;
  const creatingTemplateNoteRef = useRef(false);
  const sheetOpenRef = useRef(sheet !== null);
  sheetOpenRef.current = sheet !== null;
  const navigationSeqRef = useRef(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      navigationSeqRef.current += 1;
    };
  }, []);

  // Cierra la hoja y espera su salida antes de navegar (en iOS no deben
  // coexistir el Modal de salida y la transición de ruta). Sin hoja navega al instante.
  const navigateAfterSheet = useCallback(async (hadSheet: boolean, navigate: () => void) => {
    const seq = ++navigationSeqRef.current;
    if (hadSheet) await afterSheetClose(true);
    if (!aliveRef.current || seq !== navigationSeqRef.current) return;
    navigate();
  }, []);

  const openNote = useCallback((id: string) => {
    if (loadingRef.current) return;
    const note = notesRef.current.find((item) => item.id === id);
    if (!note) return;
    const hadSheet = sheetOpenRef.current;
    const wid = workspaceIdRef.current;
    // Rectángulo de la nota en pantalla con la cámara actual: pantalla =
    // mundo * zoom + pan. Alimenta la continuidad visual lienzo → editor; si
    // no hay cámara/viewport utilizable se omiten los parámetros y el editor
    // abre sin animación.
    const originParams: { originX?: string; originY?: string; originW?: string; originH?: string } = {};
    const vp = viewportRef.current;
    const x = camX.value;
    const y = camY.value;
    const z = camZ.value;
    if (
      vp.width > 0 && vp.height > 0
      && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && z > 0
    ) {
      const rect = rectForNote(note);
      originParams.originX = String(Math.round(rect.x * z + x));
      originParams.originY = String(Math.round(rect.y * z + y));
      originParams.originW = String(Math.max(1, Math.round(rect.w * z)));
      originParams.originH = String(Math.max(1, Math.round(rect.h * z)));
    }
    clearLocatedNote();
    setSuggestionFlow(null);
    setFocusedEdgeId(null);
    setRelationPopover(null);
    setNoteMenu(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSearchTag(null);
    setStatsNoteId(null);
    setSheet(null);
    void navigateAfterSheet(hadSheet, () => {
      if (workspaceIdRef.current !== wid) return;
      router.push({ pathname: '/nota/[id]', params: { id, workspaceId: wid ?? '', ...originParams } });
    });
  }, [camX, camY, camZ, clearLocatedNote, loadingRef, navigateAfterSheet, notesRef, router, setConnectDrag, setConnectMode, setFocusedEdgeId, setNoteMenu, setRelationPopover, setSearchTag, setSheet, setStatsNoteId, setSuggestionFlow, viewportRef, workspaceIdRef]);

  const openNewNoteAt = useCallback((x: number, y: number) => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    const hadSheet = sheetOpenRef.current;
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
    void navigateAfterSheet(hadSheet, () => {
      if (workspaceIdRef.current !== wid) return;
      router.push({
        pathname: '/nota/[id]',
        params: { id, workspaceId: wid, nuevo: '1', x: String(x), y: String(y) },
      });
    });
  }, [loadingRef, navigateAfterSheet, router, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode, setSheet, setSuggestionFlow, workspaceIdRef]);

  const createNoteCentered = useCallback(() => {
    const vp = viewportRef.current;
    const z = camZ.value;
    const wx = (vp.width / 2 - camX.value) / z;
    const wy = (vp.height / 2 - camY.value) / z;
    const spot = findFreeSpot(notesRef.current, wx - DEFAULT_NOTE_WIDTH / 2, wy - 52);
    openNewNoteAt(spot.x, spot.y);
  }, [camX, camY, camZ, notesRef, openNewNoteAt, viewportRef]);

  const createNoteFromMenu = useCallback(() => {
    const point = menuPointRef.current;
    menuPointRef.current = null;
    setSheet(null);
    if (!point) { createNoteCentered(); return; }
    const spot = findFreeSpot(notesRef.current, point.x - DEFAULT_NOTE_WIDTH / 2, point.y - 44);
    openNewNoteAt(spot.x, spot.y);
  }, [createNoteCentered, menuPointRef, notesRef, openNewNoteAt, setSheet]);

  const createSketch = useCallback(() => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    const hadSheet = sheetOpenRef.current;
    const vp = viewportRef.current;
    const z = camZ.value;
    const wx = (vp.width / 2 - camX.value) / z;
    const wy = (vp.height / 2 - camY.value) / z;
    const spot = findFreeSpot(notesRef.current, wx - DEFAULT_NOTE_WIDTH / 2, wy - 52);
    const noteId = newId('note');
    menuPointRef.current = null;
    setSheet(null);
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setFocusedEdgeId(null);
    setSuggestionFlow(null);
    setMovingNoteId(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    void navigateAfterSheet(hadSheet, () => {
      if (workspaceIdRef.current !== wid) return;
      router.push({
        pathname: '/boceto/[id]',
        params: {
          id: 'nuevo',
          workspaceId: wid,
          noteId,
          x: String(spot.x),
          y: String(spot.y),
        },
      });
    });
  }, [camX, camY, camZ, loadingRef, menuPointRef, navigateAfterSheet, notesRef, router, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode, setSheet, setSuggestionFlow, viewportRef, workspaceIdRef]);

  const closeCanvasMenu = useCallback(() => {
    menuPointRef.current = null;
    setSearchTag(null);
    setStatsNoteId(null);
    setSheet(null);
  }, [menuPointRef, setSearchTag, setSheet, setStatsNoteId]);

  const openCanvasMenu = useCallback(() => {
    menuPointRef.current = null;
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSearchTag(null);
    setStatsNoteId(null);
    setSheet('menu');
  }, [menuPointRef, setConnectDrag, setConnectMode, setNoteMenu, setRelationPopover, setSearchTag, setSheet, setStatsNoteId]);

  const openCanvasMenuAt = useCallback((x: number, y: number) => {
    if (loadingRef.current || movingNoteIdRef.current || selectionModeRef.current) return;
    menuPointRef.current = { x, y };
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSearchTag(null);
    setStatsNoteId(null);
    setSheet('menu');
    haptics.impactMedium();
  }, [loadingRef, menuPointRef, movingNoteIdRef, selectionModeRef, setConnectDrag, setConnectMode, setNoteMenu, setRelationPopover, setSearchTag, setSheet, setStatsNoteId]);

  const gotoSheet = useCallback((name: SheetName) => {
    menuPointRef.current = null;
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSearchTag(null);
    setStatsNoteId(null);
    setSheet(name);
  }, [menuPointRef, setConnectDrag, setConnectMode, setNoteMenu, setRelationPopover, setSearchTag, setSheet, setStatsNoteId]);

  const openTagSearch = useCallback((label: string) => {
    const tag = label.trim();
    if (!tag) return;
    menuPointRef.current = null;
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setStatsNoteId(null);
    setSearchTag(tag);
    setSheet('search');
  }, [menuPointRef, setConnectDrag, setConnectMode, setNoteMenu, setRelationPopover, setSearchTag, setSheet, setStatsNoteId]);

  const locateNote = useCallback((result: NoteWithPlacement, undoable = false) => {
    if (loadingRef.current || result.workspaceId !== workspaceIdRef.current) return;
    const note = notesRef.current.find((n) => n.id === result.id);
    if (!note) {
      showToast('La nota ya no está disponible en este espacio.');
      return;
    }
    setSearchTag(null);
    setStatsNoteId(null);
    setSheet(null);
    const previous = undoable ? getCameraState() : null;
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
    centerOnNote(note, true);
    markLocated(note.id);
    if (previous) {
      showToast('Nota localizada en el lienzo.', {
        actionLabel: 'Volver',
        onAction: () => {
          applyCamera(previous, true, true);
          clearLocatedNote();
        },
      });
    } else {
      showToast('Nota localizada en el lienzo.');
    }
  }, [applyCamera, centerOnNote, clearLocatedNote, getCameraState, loadingRef, markLocated, notesRef, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setRelationPopover, setSearchTag, setSelectedIds, setSelectionMode, setSheet, setStatsNoteId, setSuggestionFlow, showToast, workspaceIdRef]);

  const locateSearchResult = useCallback((result: NoteWithPlacement) => locateNote(result), [locateNote]);
  const locateFromOutline = useCallback((note: NoteWithPlacement) => locateNote(note, true), [locateNote]);
  const locateNoteById = useCallback((noteId: string) => {
    const note = notesRef.current.find((item) => item.id === noteId);
    if (!note) {
      showToast('La nota ya no está disponible en este espacio.');
      return;
    }
    locateNote(note, true);
  }, [locateNote, notesRef, showToast]);

  const openSearchResult = useCallback((result: NoteWithPlacement) => {
    if (loadingRef.current || result.workspaceId !== workspaceIdRef.current) return;
    const note = notesRef.current.find((n) => n.id === result.id);
    if (!note) {
      showToast('La nota ya no está disponible en este espacio.');
      return;
    }
    // Opening a document must not silently move the canvas camera.
    openNote(note.id);
  }, [loadingRef, notesRef, openNote, showToast, workspaceIdRef]);

  const openOutlineNote = useCallback((note: NoteWithPlacement) => {
    openNote(note.id);
  }, [openNote]);

  const openNoteActions = useCallback((id: string) => {
    setSheet(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setNoteMenu({ noteId: id, mode: 'main' });
    ensureDetailView(id);
    haptics.impactMedium();
  }, [ensureDetailView, setConnectDrag, setConnectMode, setNoteMenu, setRelationPopover, setSheet]);

  const selectNote = useCallback((id: string) => {
    setNoteMenu(null);
    setSelectionMode(true);
    setSelectedIds(new Set([id]));
    ensureDetailView(id);
    haptics.selection();
  }, [ensureDetailView, setNoteMenu, setSelectedIds, setSelectionMode]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    haptics.selection();
  }, [setSelectedIds]);

  const toggleSelectFromOutline = useCallback((id: string) => {
    setSelectionMode(true);
    setSuggestionFlow(null);
    toggleSelect(id);
  }, [setSelectionMode, setSuggestionFlow, toggleSelect]);

  const beginSelectionMode = useCallback(() => {
    setSelectionMode(true);
    setSelectedIds(new Set());
    setSuggestionFlow(null);
    setSheet(null);
    ensureDetailView();
  }, [ensureDetailView, setSelectedIds, setSelectionMode, setSheet, setSuggestionFlow]);

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, [setSelectedIds, setSelectionMode]);

  const selectAllNotes = useCallback(() => {
    const ids = notesRef.current.map((note) => note.id);
    if (!ids.length) return;
    setSelectionMode(true);
    setSuggestionFlow(null);
    setSelectedIds(new Set(ids));
    setSheet(null);
    haptics.selection();
  }, [notesRef, setSelectedIds, setSelectionMode, setSheet, setSuggestionFlow]);

  const deselectAllNotes = useCallback(() => {
    setSelectedIds(new Set());
    haptics.selection();
  }, [setSelectedIds]);

  const startMoving = useCallback((id: string) => {
    setSheet(null);
    setSuggestionFlow(null);
    movingNoteIdRef.current = id;
    setMovingNoteId(id);
    setSelectionMode(false);
    setSelectedIds(new Set());
    ensureDetailView(id);
  }, [ensureDetailView, movingNoteIdRef, setMovingNoteId, setSelectedIds, setSelectionMode, setSheet, setSuggestionFlow]);

  const finishMoving = useCallback(() => {
    movingNoteIdRef.current = null;
    setMovingNoteId(null);
  }, [movingNoteIdRef, setMovingNoteId]);

  const moveNoteBy = useCallback((dx: number, dy: number) => {
    const wid = workspaceIdRef.current;
    const note = notesRef.current.find((n) => n.id === movingNoteId);
    if (!wid || !note) return;
    const nx = note.placement.x + dx;
    const ny = note.placement.y + dy;
    const next = notesRef.current.map((n) => (n.id === note.id ? { ...n, placement: { ...n.placement, x: nx, y: ny } } : n));
    notesRef.current = next;
    setNotes(next);
    updatePlacement(note.id, wid, { x: nx, y: ny }).catch((e) => {
      if (workspaceIdRef.current === wid) showToast(e instanceof Error ? e.message : 'No se pudo guardar la posición.');
    });
  }, [movingNoteId, notesRef, setNotes, showToast, workspaceIdRef]);

  const confirmDeleteNote = useCallback((noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId);
    const title = target ? truncate(deriveSummary(target.body).title, 60) : 'esta nota';
    confirm({
      title: 'Eliminar nota',
      message: `¿Eliminar "${title}"? Se quitarán sus conexiones y adjuntos. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
      onConfirm: async () => {
        const wid = workspaceIdRef.current;
        if (!wid) return;
        const { localUris } = await deleteNote(noteId, wid);
        deleteRelativeFiles(localUris);
        setSheet(null);
        setNoteMenu(null);
        setRelationPopover(null);
        setConnectMode(null);
        setConnectDrag(null);
        setFocusedEdgeId(null);
        movingNoteIdRef.current = movingNoteIdRef.current === noteId ? null : movingNoteIdRef.current;
        setMovingNoteId((cur) => (cur === noteId ? null : cur));
        setSelectedIds((prev) => {
          if (!prev.has(noteId)) return prev;
          const next = new Set(prev);
          next.delete(noteId);
          return next;
        });
        setSuggestionFlow((prev) => (prev && prev.sourceId === noteId ? null : prev));
        const nextNotes = notesRef.current.filter((n) => n.id !== noteId);
        notesRef.current = nextNotes;
        setNotes(nextNotes);
        const nextEdges = edgesRef.current.filter((e) => e.sourceId !== noteId && e.targetId !== noteId);
        edgesRef.current = nextEdges;
        setEdges(nextEdges);
        await refreshGraph();
        showToast('Nota eliminada.');
      },
    });
  }, [confirm, edgesRef, movingNoteIdRef, notesRef, refreshGraph, setConnectDrag, setConnectMode, setEdges, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setNotes, setRelationPopover, setSelectedIds, setSheet, setSuggestionFlow, showToast, workspaceIdRef]);

  const copyReference = useCallback(async (note: NoteWithPlacement) => {
    try {
      await Clipboard.setStringAsync(noteLink(note));
      showToast('Referencia copiada.');
    } catch (e) {
      notice({ title: 'No se pudo copiar la referencia', message: e instanceof Error ? e.message : 'Intenta de nuevo.' });
    }
  }, [notice, showToast]);

  const createLinkedNote = useCallback(async (source: NoteWithPlacement) => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    const hadSheet = sheetOpenRef.current;
    const vp = viewportRef.current;
    const z = camZ.value;
    const wx = (vp.width / 2 - camX.value) / z;
    const wy = (vp.height / 2 - camY.value) / z;
    const spot = findFreeSpot(notesRef.current, wx - DEFAULT_NOTE_WIDTH / 2, wy - 52);
    const id = newId('note');
    try {
      const body = `${noteLink(source)}\n`;
      await saveNote({
        id,
        workspaceId: wid,
        body,
        initialPlacement: { x: spot.x, y: spot.y, width: DEFAULT_NOTE_WIDTH, height: 104 },
      });
      if (workspaceIdRef.current !== wid) return;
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
      await navigateAfterSheet(hadSheet, () => {
        if (workspaceIdRef.current !== wid) return;
        router.push({ pathname: '/nota/[id]', params: { id, workspaceId: wid } });
      });
    } catch (e) {
      notice({ title: 'No se pudo crear la nota enlazada', message: e instanceof Error ? e.message : 'Intenta de nuevo.' });
    }
  }, [camX, camY, camZ, loadingRef, navigateAfterSheet, notesRef, notice, router, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setRelationPopover, setSelectedIds, setSelectionMode, setSheet, setSuggestionFlow, viewportRef, workspaceIdRef]);

  const duplicateNote = useCallback(async (source: NoteWithPlacement) => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    const original = notesRef.current.find((note) => note.id === source.id) ?? source;
    if (referencedAttachmentIds(original.body).size > 0) {
      setNoteMenu(null);
      showToast('Las notas con medios adjuntos todavía no se pueden duplicar.');
      return;
    }
    const width = original.placement.width > 0 ? original.placement.width : DEFAULT_NOTE_WIDTH;
    const height = original.placement.height > 20 ? original.placement.height : estimateNodeHeight(original);
    const spot = findFreeSpot(
      notesRef.current,
      original.placement.x + DUPLICATE_OFFSET,
      original.placement.y + DUPLICATE_OFFSET,
      width,
      height,
    );
    const id = newId('note');
    setNoteMenu(null);
    try {
      await saveNote({
        id,
        workspaceId: wid,
        body: original.body,
        initialPlacement: { x: spot.x, y: spot.y, width, height },
      });
      if (workspaceIdRef.current !== wid) return;
      setSuggestionFlow(null);
      setMovingNoteId(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
      setConnectMode(null);
      setConnectDrag(null);
      setRelationPopover(null);
      setNoteMenu(null);
      setFocusedEdgeId(null);
      setSearchTag(null);
      setStatsNoteId(null);
      setSheet(null);
      await refreshGraph();
      if (workspaceIdRef.current !== wid) return;
      showToast('Nota duplicada.');
    } catch (e) {
      notice({
        title: 'No se pudo duplicar la nota',
        message: e instanceof Error ? e.message : 'Intenta de nuevo.',
      });
    }
  }, [loadingRef, notice, notesRef, refreshGraph, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setRelationPopover, setSearchTag, setSelectedIds, setSelectionMode, setSheet, setStatsNoteId, setSuggestionFlow, showToast, workspaceIdRef]);

  const createNoteFromTemplate = useCallback(async (templateId: string) => {
    if (creatingTemplateNoteRef.current) return;
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    const hadSheet = sheetOpenRef.current;
    const body = templateBody(templateId);
    if (!body) {
      notice({ title: 'No se pudo usar la plantilla', message: 'La plantilla ya no está disponible.' });
      return;
    }
    creatingTemplateNoteRef.current = true;
    try {
      const vp = viewportRef.current;
      const z = camZ.value;
      const wx = (vp.width / 2 - camX.value) / z;
      const wy = (vp.height / 2 - camY.value) / z;
      const spot = findFreeSpot(notesRef.current, wx - DEFAULT_NOTE_WIDTH / 2, wy - 52);
      const height = estimateNodeHeight({
        body,
        attachmentCount: 0,
        imageUri: null,
        hasSketch: false,
        sketchAttachmentId: null,
      });
      const id = newId('note');
      const saved = await saveNote({
        id,
        workspaceId: wid,
        body,
        initialPlacement: { x: spot.x, y: spot.y, width: DEFAULT_NOTE_WIDTH, height },
      });
      if (workspaceIdRef.current !== wid) return;
      const localNote: NoteWithPlacement = {
        ...saved,
        placement: { noteId: id, workspaceId: wid, x: spot.x, y: spot.y, width: DEFAULT_NOTE_WIDTH, height },
        attachmentCount: 0,
        imageUri: null,
        hasSketch: false,
        sketchAttachmentId: null,
      };
      const nextNotes = [...notesRef.current, localNote];
      notesRef.current = nextNotes;
      setNotes(nextNotes);
      setSuggestionFlow(null);
      setMovingNoteId(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
      setConnectMode(null);
      setConnectDrag(null);
      setRelationPopover(null);
      setNoteMenu(null);
      setFocusedEdgeId(null);
      setSearchTag(null);
      setStatsNoteId(null);
      setSheet(null);
      await navigateAfterSheet(hadSheet, () => {
        if (workspaceIdRef.current !== wid) return;
        router.push({ pathname: '/nota/[id]', params: { id, workspaceId: wid } });
      });
    } catch (e) {
      notice({
        title: 'No se pudo crear la nota con plantilla',
        message: e instanceof Error ? e.message : 'Intenta de nuevo.',
      });
    } finally {
      creatingTemplateNoteRef.current = false;
    }
  }, [camX, camY, camZ, loadingRef, navigateAfterSheet, notice, notesRef, router, setConnectDrag, setConnectMode, setFocusedEdgeId, setMovingNoteId, setNoteMenu, setNotes, setRelationPopover, setSearchTag, setSelectedIds, setSelectionMode, setSheet, setStatsNoteId, setSuggestionFlow, viewportRef, workspaceIdRef]);

  const showNoteStats = useCallback((note: NoteWithPlacement) => {
    menuPointRef.current = null;
    setNoteMenu(null);
    setRelationPopover(null);
    setConnectMode(null);
    setConnectDrag(null);
    setSearchTag(null);
    setSheet(null);
    setStatsNoteId(note.id);
  }, [menuPointRef, setConnectDrag, setConnectMode, setNoteMenu, setRelationPopover, setSearchTag, setSheet, setStatsNoteId]);

  const closeNoteStats = useCallback(() => {
    setStatsNoteId(null);
  }, [setStatsNoteId]);

  const exportSelection = useCallback(() => {
    if (!selectedIds.size) return;
    setExportConfig({ scope: 'selection', baseIds: [...selectedIds] });
    setSheet('export');
  }, [selectedIds, setExportConfig, setSheet]);

  const exportWorkspace = useCallback(() => {
    setExportConfig({ scope: 'workspace', baseIds: [] });
    setSheet('export');
  }, [setExportConfig, setSheet]);

  const exportNeighbors = useCallback((noteId: string) => {
    setNoteMenu(null);
    setExportConfig({ scope: 'neighbors', baseIds: [noteId] });
    setSheet('export');
  }, [setExportConfig, setNoteMenu, setSheet]);

  const zoomFromMenu = useCallback((factor: number) => {
    menuPointRef.current = null;
    setSheet(null);
    zoomBy(factor);
  }, [menuPointRef, setSheet, zoomBy]);

  const fitFromMenu = useCallback(() => {
    menuPointRef.current = null;
    setSheet(null);
    fitView();
  }, [fitView, menuPointRef, setSheet]);

  const zoomResetFromMenu = useCallback(() => {
    menuPointRef.current = null;
    setSheet(null);
    const vp = viewportRef.current;
    const cx = vp.width / 2;
    const cy = vp.height / 2;
    const z0 = camZ.value;
    if (Math.abs(z0 - 1) < 0.001) return;
    const k = 1 / z0;
    applyCamera({ z: 1, x: cx - (cx - camX.value) * k, y: cy - (cy - camY.value) * k }, true, true);
  }, [applyCamera, camX, camY, camZ, menuPointRef, setSheet, viewportRef]);

  const arrangeNotesInGrid = useCallback(async () => {
    const wid = workspaceIdRef.current;
    if (!wid || loadingRef.current) return;
    menuPointRef.current = null;
    setSheet(null);
    const current = notesRef.current;
    if (!current.length) return;
    const columns = gridColumnsForViewport(viewportRef.current, current.length);
    const arranged = arrangeInGrid(current, { columns });
    const moved = arranged.filter((note, index) => {
      const previous = current[index];
      return !previous || previous.placement.x !== note.placement.x || previous.placement.y !== note.placement.y;
    });
    if (!moved.length) {
      showToast('Las notas ya están alineadas.');
      return;
    }
    notesRef.current = arranged;
    setNotes(arranged);
    try {
      await Promise.all(moved.map((note) => updatePlacement(note.id, wid, { x: note.placement.x, y: note.placement.y })));
      if (workspaceIdRef.current === wid) showToast('Notas alineadas en cuadrícula.');
    } catch (e) {
      if (workspaceIdRef.current !== wid) return;
      notesRef.current = current;
      setNotes(current);
      showToast(e instanceof Error ? e.message : 'No se pudo guardar la cuadrícula.');
    }
  }, [loadingRef, menuPointRef, notesRef, setNotes, setSheet, showToast, viewportRef, workspaceIdRef]);

  return {
    openNote,
    openNewNoteAt,
    createNoteCentered,
    createNoteFromMenu,
    createSketch,
    createNoteFromTemplate,
    closeCanvasMenu,
    openCanvasMenu,
    openCanvasMenuAt,
    gotoSheet,
    openTagSearch,
    locateSearchResult,
    locateFromOutline,
    locateNoteById,
    openSearchResult,
    openOutlineNote,
    openNoteActions,
    selectNote,
    toggleSelect,
    toggleSelectFromOutline,
    beginSelectionMode,
    exitSelection,
    selectAllNotes,
    deselectAllNotes,
    startMoving,
    finishMoving,
    moveNoteBy,
    confirmDeleteNote,
    copyReference,
    duplicateNote,
    createLinkedNote,
    showNoteStats,
    closeNoteStats,
    exportSelection,
    exportWorkspace,
    exportNeighbors,
    zoomFromMenu,
    zoomResetFromMenu,
    fitFromMenu,
    arrangeNotesInGrid,
  };
}

export type CanvasActions = ReturnType<typeof useCanvasActions>;
