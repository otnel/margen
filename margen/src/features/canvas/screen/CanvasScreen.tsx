import { useCallback, useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { useDialog } from '@/components/Dialog';
import { useToast } from '@/components/Toast';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { RelationPopover } from '@/features/canvas/RelationPopover';
import { CanvasMenuSheet } from './CanvasMenuSheet';
import { CanvasOverlaysHost } from './CanvasOverlaysHost';
import { CanvasSheets } from './CanvasSheets';
import { CanvasStage } from './CanvasStage';
import { CanvasTopBar } from './CanvasTopBar';
import { NoteContextMenu } from './NoteContextMenu';
import { useCanvasActions } from './useCanvasActions';
import { useCanvasCamera } from './useCanvasCamera';
import { useCanvasConnections } from './useCanvasConnections';
import { useCanvasGestures } from './useCanvasGestures';
import { useCanvasScene } from './useCanvasScene';
import { useCanvasSession } from './useCanvasSession';
import { useCanvasState } from './useCanvasState';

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
  const camera = useCanvasCamera({
    insets,
    reduceMotion,
    workspaceIdRef: state.workspaceIdRef,
    loadingRef: state.loadingRef,
    notesRef: state.notesRef,
  });
  const session = useCanvasSession({ state, camera, showToast, notice });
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
  const { closeRelationPopover, cancelConnectMode } = connections;
  const { setNoteMenu, setSuggestionFlow, setFocusedEdgeId } = state;

  const handleBack = useCallback((): boolean => {
    if (state.busyLabel) return true;
    if (state.noteMenu) { setNoteMenu(null); return true; }
    if (state.relationPopover) { closeRelationPopover(); return true; }
    if (state.connectMode || state.connectDrag) { cancelConnectMode(); return true; }
    if (state.suggestionFlow) { setSuggestionFlow(null); return true; }
    if (state.movingNoteId) { finishMoving(); return true; }
    if (state.selectionMode || state.selectedIds.size > 0) { exitSelection(); return true; }
    if (state.focusedEdgeId) { setFocusedEdgeId(null); return true; }
    return false;
  }, [
    state.busyLabel, state.noteMenu, state.relationPopover, state.connectMode, state.connectDrag,
    state.suggestionFlow, state.movingNoteId, state.selectionMode, state.selectedIds,
    state.focusedEdgeId, setNoteMenu, setSuggestionFlow, setFocusedEdgeId,
    finishMoving, exitSelection, closeRelationPopover, cancelConnectMode,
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
        onDismissSuggestion={() => state.setSuggestionFlow(null)}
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
        sheet={state.sheet}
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

      <CanvasMenuSheet
        visible={state.sheet === 'menu'}
        workspace={session.workspace}
        loading={session.loading}
        hasError={!!session.loadError}
        zoomLabel={camera.zoomLabel}
        onClose={actions.closeCanvasMenu}
        onCreateNote={actions.createNoteFromMenu}
        onCreateSketch={actions.createSketch}
        onOpenWorkspace={() => actions.gotoSheet('workspace')}
        onOpenSearch={() => actions.gotoSheet('search')}
        onOpenTools={() => actions.gotoSheet('tools')}
        onOpenOutline={() => actions.gotoSheet('outline')}
        onBeginSelection={actions.beginSelectionMode}
        onArrangeGrid={() => { void actions.arrangeNotesInGrid(); }}
        onExportWorkspace={actions.exportWorkspace}
        onImport={() => { state.clearMenuPoint(); void session.importPack(); }}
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
