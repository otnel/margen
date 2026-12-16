import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import * as haptics from '@/design/haptics';
import { useDialog } from '@/components/Dialog';
import { useToast } from '@/components/Toast';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { RelationPopover } from '@/features/canvas/RelationPopover';
import { afterSheetClose, SHEET_DISMISS_DELAY_MS } from '@/features/editor/screen/sheetTransition';
import { LENS_META, type LensId } from '@/features/lenses/lensPresentation';
import { CanvasMenuSheet } from './CanvasMenuSheet';
import { CanvasOverlaysHost } from './CanvasOverlaysHost';
import { LensSheet } from './LensControl';
import { CanvasSheets } from './CanvasSheets';
import { CanvasStage } from './CanvasStage';
import { CanvasTopBar } from './CanvasTopBar';
import { NoteContextMenu } from './NoteContextMenu';
import type { SheetName } from './types';
import { useCanvasActions } from './useCanvasActions';
import { useCanvasCamera } from './useCanvasCamera';
import { useCanvasConnections } from './useCanvasConnections';
import { useCanvasGestures } from './useCanvasGestures';
import { useCanvasScene } from './useCanvasScene';
import { useCanvasSession } from './useCanvasSession';
import { useCanvasState } from './useCanvasState';

/**
 * Serializa el cambio entre hojas del lienzo: oculta la hoja actual y espera a
 * que termine su salida antes de montar la siguiente. Evita dos `Modal`
 * nativos simultáneos (iOS puede rechazar o presentar mal el segundo).
 */
function useSerializedSheet(target: SheetName): SheetName {
  const [displayed, setDisplayed] = useState<SheetName>(target);
  const targetRef = useRef(target);
  const displayedRef = useRef(displayed);
  displayedRef.current = displayed;
  const revealTokenRef = useRef(0);
  const closingRef = useRef(false);

  useEffect(() => () => {
    revealTokenRef.current += 1;
  }, []);

  useEffect(() => {
    targetRef.current = target;
    const current = displayedRef.current;
    if (target === null) {
      revealTokenRef.current += 1;
      closingRef.current = false;
      if (current !== null) setDisplayed(null);
      return;
    }
    if (target === current) return;
    if (current === null) {
      if (closingRef.current) return;
      setDisplayed(target);
      return;
    }
    // Hoja A -> hoja B: primero oculta A y espera su salida.
    closingRef.current = true;
    const token = ++revealTokenRef.current;
    setDisplayed(null);
    void afterSheetClose(true).then(() => {
      if (token !== revealTokenRef.current) return;
      closingRef.current = false;
      const next = targetRef.current;
      if (next !== null) setDisplayed(next);
    });
  }, [target]);

  return displayed;
}

/** Añade punto final solo si la frase no termina ya en puntuación. */
function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * Pantalla del lienzo espacial. Compone hooks de sesión/cámara/escena y
 * componentes de presentación; la ruta `src/app/index.tsx` solo re-exporta esto.
 */
export default function CanvasScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { showToast } = useToast();
  const { confirm, notice } = useDialog();

  const state = useCanvasState();
  const [lensSheet, setLensSheet] = useState(false);
  const displayedSheet = useSerializedSheet(state.sheet);
  const camera = useCanvasCamera({
    insets,
    reduceMotion,
    workspaceIdRef: state.workspaceIdRef,
    loadingRef: state.loadingRef,
    notesRef: state.notesRef,
  });
  const session = useCanvasSession({ state, camera, showToast, notice, sheetOpen: state.sheet !== null });
  const actions = useCanvasActions({ router, state, session, camera, showToast, confirm, notice });
  const scene = useCanvasScene({ notes: session.notes, edges: session.edges, camera, state });
  const connections = useCanvasConnections({
    state,
    session,
    camera,
    scene,
    showToast,
    confirm,
    openNote: actions.openNote,
    openNoteActions: actions.openNoteActions,
  });
  const gestures = useCanvasGestures({ state, session, camera, scene, actions, connections, showToast });

  const { finishMoving, exitSelection } = actions;
  const { closeRelationPopover, cancelConnectMode, dismissSuggestion } = connections;
  const { lens, setLens, setNoteMenu, setFocusedEdgeId, clearMenuPoint, setSheet } = state;

  // Resumen de la lente activa, anunciado una sola vez (coalescido) al cambiarla
  // o cuando cambia su resultado. La pista del chip no se anuncia por duplicado.
  const lensActive = lens !== 'explorar';
  const previousLensRef = useRef<LensId>(lens);
  const lensResult = scene.lensResult;
  const highlightedSummary = `${lensResult.highlightedCount} de ${lensResult.totalCount} ${lensResult.totalCount === 1 ? 'nota destacada' : 'notas destacadas'}`;
  const lensAnnouncement = lensActive
    ? `Lente ${LENS_META[lens].label}. ${sentence(highlightedSummary)}${lensResult.hint ? ` ${sentence(lensResult.hint)}` : ''}`
    : previousLensRef.current !== 'explorar'
      ? 'Lente Explorar. Todas las notas.'
      : null;
  useAnnounceChange(lensAnnouncement);
  useEffect(() => {
    previousLensRef.current = lens;
  }, [lens]);

  const canvasSheetOpen = lensSheet || state.sheet !== null || displayedSheet !== null || state.statsNoteId !== null;

  const handleSelectLens = useCallback((next: LensId) => {
    if (next !== lens) {
      setLens(next);
      haptics.selection();
    }
    setLensSheet(false);
  }, [lens, setLens]);

  const handleExitLens = useCallback(() => {
    if (lens !== 'explorar') {
      setLens('explorar');
      haptics.selection();
    }
  }, [lens, setLens]);

  const handleBack = useCallback((): boolean => {
    if (lensSheet) { setLensSheet(false); return true; }
    if (state.busyLabel) return true;
    if (state.noteMenu) { setNoteMenu(null); return true; }
    if (state.relationPopover) { closeRelationPopover(); return true; }
    if (state.connectMode || state.connectDrag) { cancelConnectMode(); return true; }
    if (state.suggestionFlow) { dismissSuggestion(); return true; }
    if (state.movingNoteId) { finishMoving(); return true; }
    if (state.selectionMode || state.selectedIds.size > 0) { exitSelection(); return true; }
    if (state.focusedEdgeId) { setFocusedEdgeId(null); return true; }
    if (lens !== 'explorar') { handleExitLens(); return true; }
    return false;
  }, [
    lensSheet, state.busyLabel, state.noteMenu, state.relationPopover, state.connectMode, state.connectDrag,
    state.suggestionFlow, state.movingNoteId, state.selectionMode, state.selectedIds,
    state.focusedEdgeId, setNoteMenu, setFocusedEdgeId, lens, handleExitLens,
    finishMoving, exitSelection, closeRelationPopover, cancelConnectMode, dismissSuggestion,
  ]);

  useHardwareBack(handleBack);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && handleBack()) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBack]);

  // Acciones que deben esperar a que el modal del menú termine de ocultarse
  // antes de presentar UI nativa (p. ej. el selector de documentos).
  const pendingMenuActionRef = useRef<(() => void) | null>(null);
  const menuActionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushMenuAction = useCallback(() => {
    if (menuActionTimerRef.current) {
      clearTimeout(menuActionTimerRef.current);
      menuActionTimerRef.current = null;
    }
    const action = pendingMenuActionRef.current;
    pendingMenuActionRef.current = null;
    if (action) action();
  }, []);
  useEffect(() => () => {
    if (menuActionTimerRef.current) clearTimeout(menuActionTimerRef.current);
    menuActionTimerRef.current = null;
    pendingMenuActionRef.current = null;
  }, []);
  const importPackRef = useRef(session.importPack);
  importPackRef.current = session.importPack;
  const handleImportPack = useCallback(() => {
    clearMenuPoint();
    pendingMenuActionRef.current = () => { void importPackRef.current(); };
    if (menuActionTimerRef.current) clearTimeout(menuActionTimerRef.current);
    // Respaldo por si `onHidden` no llega (p. ej. la superficie ya no estaba montada).
    menuActionTimerRef.current = setTimeout(flushMenuAction, SHEET_DISMISS_DELAY_MS * 2);
    setSheet(null);
  }, [clearMenuPoint, flushMenuAction, setSheet]);

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.canvas }]}>
      <CanvasStage
        theme={theme}
        loading={session.loading}
        loadError={session.loadError}
        camera={camera}
        scene={scene}
        state={state}
        gestures={gestures}
        connections={connections}
        actions={actions}
      />

      <CanvasTopBar
        theme={theme}
        insets={insets}
        workspaces={session.workspaces}
        workspace={session.workspace}
        loading={session.loading}
        hasError={!!session.loadError}
        selectionMode={state.selectionMode}
        movingNoteId={state.movingNoteId}
        connectMode={state.connectMode}
        suggestionFlow={state.suggestionFlow}
        lens={lens}
        lensHighlightCount={scene.lensResult.highlightedCount}
        lensTotal={scene.lensResult.totalCount}
        onOpenLens={() => setLensSheet(true)}
        onOpenWorkspace={() => actions.gotoSheet('workspace')}
        onOpenSearch={() => actions.gotoSheet('search')}
        onOpenMenu={actions.openCanvasMenu}
      />

      <CanvasOverlaysHost
        theme={theme}
        insets={insets}
        loading={session.loading}
        loadError={session.loadError}
        notesCount={session.notes.length}
        busyLabel={state.busyLabel}
        selectionMode={state.selectionMode}
        selectedIds={state.selectedIds}
        movingNoteId={state.movingNoteId}
        movingNote={scene.movingNote}
        connectMode={state.connectMode}
        suggestionView={scene.suggestionView}
        suggestBusy={state.suggestBusy}
        onRetry={() => { void session.retry(); }}
        onCreateNoteCentered={actions.createNoteCentered}
        onDismissSuggestion={dismissSuggestion}
        onSuggestionDecision={(accept) => { void connections.handleSuggestionDecision(accept); }}
        onMoveBy={actions.moveNoteBy}
        onFinishMoving={actions.finishMoving}
        onCancelConnect={connections.cancelConnectMode}
        onStartMoving={actions.startMoving}
        onConnectSelected={() => {
          const ids = [...state.selectedIds];
          if (ids.length === 2) connections.openConnectSheet(ids[0], ids[1]);
        }}
        onExportSelected={actions.exportSelection}
        onExitSelection={actions.exitSelection}
        onSelectAll={actions.selectAllNotes}
        onDeselectAll={actions.deselectAllNotes}
        lens={lens}
        lensHint={canvasSheetOpen ? null : scene.lensResult.hint}
        onExitLens={handleExitLens}
        announceLensHint={false}
      />

      {state.noteMenu && scene.noteMenuNote && scene.noteMenuAnchor ? (
        <NoteContextMenu
          note={scene.noteMenuNote}
          mode={state.noteMenu.mode}
          anchor={scene.noteMenuAnchor}
          onClose={() => state.setNoteMenu(null)}
          onConnect={(id) => connections.activateConnectHandle(id)}
          onSelect={(id) => actions.selectNote(id)}
          onMore={(id) => state.setNoteMenu({ noteId: id, mode: 'more' })}
          onBack={(id) => state.setNoteMenu({ noteId: id, mode: 'main' })}
          onConnectSearch={(id) => connections.openConnectSheet(id)}
          onConnections={(id) => connections.openConnectionsSheet(id)}
          onCopyReference={(note) => { state.setNoteMenu(null); void actions.copyReference(note); }}
          onDuplicate={(note) => { state.setNoteMenu(null); void actions.duplicateNote(note); }}
          onCreateLinked={(note) => { state.setNoteMenu(null); void actions.createLinkedNote(note); }}
          onShowStats={(note) => { state.setNoteMenu(null); actions.showNoteStats(note); }}
          onMove={(id) => { state.setNoteMenu(null); actions.startMoving(id); }}
          onExport={(id) => actions.exportNeighbors(id)}
          onSuggest={(id) => { state.setNoteMenu(null); void connections.runSuggestions(id); }}
          onDelete={(id) => { state.setNoteMenu(null); actions.confirmDeleteNote(id); }}
        />
      ) : null}

      {state.relationPopover && scene.relationEdge && scene.relationAnchor ? (
        <RelationPopover
          state={state.relationPopover}
          edges={session.edges}
          notes={session.notes}
          anchor={scene.relationAnchor}
          onChangeType={(type) => { void connections.changeRelationType(type); }}
          onSwapDirection={() => { void connections.swapRelationDirection(); }}
          onRemove={connections.removeRelation}
          onClose={connections.closeRelationPopover}
          onRequestClose={connections.closeRelationPopover}
        />
      ) : null}

      <CanvasSheets
        sheet={displayedSheet}
        onCloseSheet={actions.closeCanvasMenu}
        searchTag={state.searchTag}
        statsNoteId={state.statsNoteId}
        workspace={session.workspace}
        workspaces={session.workspaces}
        notes={session.notes}
        edges={session.edges}
        drawnEdges={scene.drawnEdges}
        selectedIds={state.selectedIds}
        focusedEdgeId={state.focusedEdgeId}
        connectionsNoteId={state.connectionsNoteId}
        connectState={state.connectState}
        exportConfig={state.exportConfig}
        onRefreshWorkspaces={session.refreshWorkspaces}
        onSwitchWorkspace={session.switchWorkspace}
        onPickSearch={actions.openSearchResult}
        onLocateSearch={actions.locateSearchResult}
        onOpenTag={actions.openTagSearch}
        onNewNoteWithTemplate={(templateId) => { void actions.createNoteFromTemplate(templateId); }}
        onLocateNote={actions.locateNoteById}
        onCloseNoteStats={actions.closeNoteStats}
        onToggleOutlineSelect={actions.toggleSelectFromOutline}
        onOpenOutlineNote={actions.openOutlineNote}
        onChangedGraph={session.refreshGraph}
        onLocateOutline={actions.locateFromOutline}
        onConnectedFromSheet={connections.onConnectedFromSheet}
        onOpenNote={actions.openNote}
        onAddConnection={() => {
          const id = state.connectionsNoteId;
          if (id) connections.openConnectSheet(id);
        }}
      />

      <LensSheet
        visible={lensSheet}
        lens={lens}
        result={scene.lensResult}
        onSelect={handleSelectLens}
        onClose={() => setLensSheet(false)}
      />

      <CanvasMenuSheet
        visible={displayedSheet === 'menu'}
        workspace={session.workspace}
        loading={session.loading}
        hasError={!!session.loadError}
        zoomLabel={camera.zoomLabel}
        onClose={actions.closeCanvasMenu}
        onHidden={flushMenuAction}
        onCreateNote={actions.createNoteFromMenu}
        onCreateSketch={actions.createSketch}
        onOpenWorkspace={() => actions.gotoSheet('workspace')}
        onOpenSearch={() => actions.gotoSheet('search')}
        onOpenTools={() => actions.gotoSheet('tools')}
        onOpenOutline={() => actions.gotoSheet('outline')}
        onBeginSelection={actions.beginSelectionMode}
        onArrangeGrid={() => { void actions.arrangeNotesInGrid(); }}
        onExportWorkspace={actions.exportWorkspace}
        onImport={handleImportPack}
        onZoomOut={() => actions.zoomFromMenu(0.8)}
        onZoomIn={() => actions.zoomFromMenu(1.25)}
        onZoomReset={actions.zoomResetFromMenu}
        onFit={actions.fitFromMenu}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
