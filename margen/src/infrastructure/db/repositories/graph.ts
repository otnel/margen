import { getDb } from '../database';
import { GRAPH_NOTE_SELECT, graphScopeParams } from '../schema';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { mapEdge, mapGraphNote, type EdgeRow, type GraphNoteRow } from './internal';

export interface WorkspaceGraph {
  notes: NoteWithPlacement[];
  edges: Edge[];
}

export async function loadWorkspaceGraph(workspaceId: string): Promise<WorkspaceGraph> {
  const db = getDb();
  const noteRows = await db.getAllAsync<GraphNoteRow>(
    `${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL ORDER BY n.created_at ASC`,
    [...graphScopeParams(workspaceId), workspaceId],
  );
  const edgeRows = await db.getAllAsync<EdgeRow>('SELECT * FROM edges WHERE workspace_id = ? ORDER BY created_at ASC', [workspaceId]);
  return { notes: noteRows.map(mapGraphNote), edges: edgeRows.map(mapEdge) };
}
