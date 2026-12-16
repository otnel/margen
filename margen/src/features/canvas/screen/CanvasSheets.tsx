import React from 'react';
import type { CanvasEdge } from '@/domain/knowledge';
import type { Edge, NoteWithPlacement, Workspace } from '@/domain/types';
import { WorkspaceSheet } from '@/features/workspaces/WorkspaceSheet';
import { SearchSheet } from '@/features/search/SearchSheet';
import { OutlineSheet } from '@/features/outline/OutlineSheet';
import { ExportSheet } from '@/features/export/ExportSheet';
import { ConnectSheet } from '@/features/graph/ConnectSheet';
import { ConnectionsSheet } from '@/features/graph/ConnectionsSheet';
import { ToolsSheet } from '@/features/tools/ToolsSheet';
import { NoteStatsSheet } from './NoteStatsSheet';
import type { ConnectState, ExportConfigState, SheetName } from './types';

interface CanvasSheetsProps {
  sheet: SheetName;
  onCloseSheet: () => void;
  searchTag: string | null;
  statsNoteId: string | null;
  workspace: Workspace | null;
  workspaces: Workspace[];
  notes: NoteWithPlacement[];
  edges: Edge[];
  drawnEdges: CanvasEdge[];
  selectedIds: Set<string>;
  focusedEdgeId: string | null;
  connectionsNoteId: string | null;
  connectState: ConnectState;
  exportConfig: ExportConfigState;
  onRefreshWorkspaces: () => Promise<void>;
  onSwitchWorkspace: (id: string) => Promise<void>;
  onPickSearch: (note: NoteWithPlacement) => void;
  onLocateSearch: (note: NoteWithPlacement) => void;
  onOpenTag: (label: string) => void;
  onNewNoteWithTemplate: (templateId: string) => void;
  onLocateNote: (id: string) => void;
  onCloseNoteStats: () => void;
  onToggleOutlineSelect: (id: string) => void;
  onOpenOutlineNote: (note: NoteWithPlacement) => void;
  onChangedGraph: () => Promise<void>;
  onLocateOutline: (note: NoteWithPlacement) => void;
  onConnectedFromSheet: (edge: Edge) => void;
  onOpenNote: (id: string) => void;
  onAddConnection: () => void;
}

/** Hojas modales del lienzo (espacios, búsqueda, herramientas, lista, exportación, conexión y conexiones). */
export function CanvasSheets({
  sheet, onCloseSheet, searchTag, statsNoteId, workspace, workspaces, notes, edges, drawnEdges,
  selectedIds, focusedEdgeId, connectionsNoteId, connectState, exportConfig,
  onRefreshWorkspaces, onSwitchWorkspace, onPickSearch, onLocateSearch,
  onOpenTag, onNewNoteWithTemplate, onLocateNote, onCloseNoteStats,
  onToggleOutlineSelect, onOpenOutlineNote, onChangedGraph, onLocateOutline,
  onConnectedFromSheet, onOpenNote, onAddConnection,
}: CanvasSheetsProps) {
  const workspaceId = workspace?.id ?? '';
  const statsNote = statsNoteId ? notes.find((note) => note.id === statsNoteId) ?? null : null;
  return (
    <>
      <WorkspaceSheet
        visible={sheet === 'workspace'}
        onClose={onCloseSheet}
        workspaces={workspaces}
        activeId={workspaceId}
        onRefresh={onRefreshWorkspaces}
        onSwitch={onSwitchWorkspace}
      />

      <SearchSheet
        visible={sheet === 'search'}
        onClose={onCloseSheet}
        workspaceId={workspaceId}
        initialTag={searchTag ?? undefined}
        onPick={onPickSearch}
        onLocate={onLocateSearch}
      />

      <ToolsSheet
        visible={sheet === 'tools'}
        onClose={onCloseSheet}
        notes={notes}
        edges={edges}
        onOpenTag={onOpenTag}
        onNewNoteWithTemplate={onNewNoteWithTemplate}
        onOpenNote={onOpenNote}
        onLocateNote={onLocateNote}
      />

      <NoteStatsSheet
        visible={!!statsNote && sheet === null}
        note={statsNote}
        notes={notes}
        edges={edges}
        onClose={onCloseNoteStats}
      />

      <OutlineSheet
        visible={sheet === 'outline'}
        onClose={onCloseSheet}
        workspaceId={workspaceId}
        notes={notes}
        edges={drawnEdges}
        selected={selectedIds}
        onToggleSelect={onToggleOutlineSelect}
        onOpen={onOpenOutlineNote}
        onChanged={onChangedGraph}
        onLocate={onLocateOutline}
      />

      <ConnectSheet
        visible={sheet === 'connect' && !!connectState}
        onClose={onCloseSheet}
        workspaceId={workspaceId}
        sourceId={connectState?.sourceId ?? ''}
        presetTargetId={connectState?.presetTargetId ?? null}
        notes={notes}
        edges={edges}
        onConnected={onConnectedFromSheet}
      />

      <ConnectionsSheet
        visible={sheet === 'connections' && !!connectionsNoteId}
        onClose={onCloseSheet}
        workspaceId={workspaceId}
        noteId={connectionsNoteId ?? ''}
        focusedEdgeId={focusedEdgeId}
        notes={notes}
        edges={drawnEdges}
        onOpen={onOpenNote}
        onChanged={onChangedGraph}
        onAdd={onAddConnection}
      />

      {workspace && exportConfig ? (
        <ExportSheet
          visible={sheet === 'export'}
          onClose={onCloseSheet}
          workspace={workspace}
          notes={notes}
          edges={edges}
          initialScope={exportConfig.scope}
          initialBaseIds={exportConfig.baseIds}
        />
      ) : null}
    </>
  );
}
