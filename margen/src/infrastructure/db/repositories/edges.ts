import { getDb, runWrite, withWriteTransaction } from '../database';
import { createEdge, type CreateEdgeInput } from '@/domain/graph';
import type { Edge, EdgeType } from '@/domain/types';
import { nowIso, mapEdge, type EdgeRow } from './internal';

export async function listEdges(workspaceId: string): Promise<Edge[]> {
  const rows = await getDb().getAllAsync<EdgeRow>('SELECT * FROM edges WHERE workspace_id = ? ORDER BY created_at ASC', [workspaceId]);
  return rows.map(mapEdge);
}

export async function addEdge(input: CreateEdgeInput): Promise<Edge> {
  const edge = createEdge(input);
  const now = nowIso();
  await withWriteTransaction(async (txn) => {
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)',
      [edge.workspaceId, edge.sourceId, edge.targetId],
    );
    if (notes.length !== 2 || notes.some((n) => n.workspace_id !== edge.workspaceId || n.deleted_at)) {
      throw new Error('Las notas ya no están disponibles en este espacio.');
    }
    const existing = await txn.getFirstAsync<{ id: string }>(
      `SELECT id FROM edges WHERE workspace_id = ? AND source_id = ? AND target_id = ?
       UNION ALL
       SELECT id FROM edges WHERE workspace_id = ? AND source_id = ? AND target_id = ?
       LIMIT 1`,
      [edge.workspaceId, edge.sourceId, edge.targetId, edge.workspaceId, edge.targetId, edge.sourceId],
    );
    if (existing) throw new Error('Ya existe una conexión entre estas notas.');
    await txn.runAsync(
      'INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [edge.id, edge.workspaceId, edge.sourceId, edge.targetId, edge.type, edge.directed ? 1 : 0, edge.provenance, `${edge.directed ? 'd' : 'u'}:${edge.sourceId}:${edge.targetId}`, edge.createdAt],
    );
    await txn.runAsync(
      "UPDATE suggestions SET status = 'accepted', updated_at = ? WHERE workspace_id = ? AND status = 'pending' AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))",
      [now, edge.workspaceId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
  });
  return edge;
}

/** Edit the existing relationship atomically; never delete/recreate its ID or notes. */
export async function updateEdgeRelation(edgeId: string, workspaceId: string, type: EdgeType, reverse = false): Promise<Edge> {
  let updated: Edge | null = null;
  await withWriteTransaction(async txn => {
    const row = await txn.getFirstAsync<EdgeRow>('SELECT * FROM edges WHERE id = ? AND workspace_id = ?', [edgeId, workspaceId]);
    if (!row) throw new Error('La conexión ya no existe.');
    const sourceId = reverse ? row.target_id : row.source_id;
    const targetId = reverse ? row.source_id : row.target_id;
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)', [workspaceId, sourceId, targetId],
    );
    if (notes.length !== 2 || notes.some(n => n.workspace_id !== workspaceId || n.deleted_at)) {
      throw new Error('Las notas ya no están disponibles en este espacio.');
    }
    const next = createEdge({ id: row.id, workspaceId, sourceId, targetId, type, provenance: mapEdge(row).provenance, createdAt: row.created_at });
    const conflicts = await txn.getFirstAsync<{ id: string }>(
      `SELECT id FROM edges WHERE workspace_id = ? AND id <> ? AND source_id = ? AND target_id = ?
       UNION ALL
       SELECT id FROM edges WHERE workspace_id = ? AND id <> ? AND source_id = ? AND target_id = ?
       LIMIT 1`,
      [workspaceId, edgeId, next.sourceId, next.targetId, workspaceId, edgeId, next.targetId, next.sourceId],
    );
    if (conflicts) throw new Error('Ya existe otra conexión entre estas notas.');
    const result = await txn.runAsync(
      'UPDATE edges SET source_id = ?, target_id = ?, type = ?, directed = ?, dedup_key = ? WHERE id = ? AND workspace_id = ?',
      [next.sourceId, next.targetId, next.type, next.directed ? 1 : 0, `${next.directed ? 'd' : 'u'}:${next.sourceId}:${next.targetId}`, edgeId, workspaceId],
    );
    if (result.changes === 0) throw new Error('No se pudo actualizar la conexión.');
    updated = next;
  });
  if (!updated) throw new Error('No se pudo actualizar la conexión.');
  return updated;
}

/** Cambia tipo y dirección (origen/destino) de una conexión existente de forma atómica. */
export async function updateEdge(
  edgeId: string,
  workspaceId: string,
  type: EdgeType,
  sourceId: string,
  targetId: string,
): Promise<Edge> {
  const canonical = createEdge({ workspaceId, sourceId, targetId, type, provenance: 'manual' });
  let updated: Edge | null = null;
  await withWriteTransaction(async (txn) => {
    const row = await txn.getFirstAsync<EdgeRow>('SELECT * FROM edges WHERE id = ? AND workspace_id = ?', [edgeId, workspaceId]);
    if (!row) throw new Error('La conexión ya no existe.');
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)',
      [workspaceId, canonical.sourceId, canonical.targetId],
    );
    if (notes.length !== 2 || notes.some((n) => n.workspace_id !== workspaceId || n.deleted_at)) {
      throw new Error('Las notas de esta conexión ya no están disponibles.');
    }
    const dedupKey = `${canonical.directed ? 'd' : 'u'}:${canonical.sourceId}:${canonical.targetId}`;
    const duplicate = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM edges WHERE workspace_id = ? AND dedup_key = ? AND id != ?',
      [workspaceId, dedupKey, edgeId],
    );
    if (duplicate) throw new Error('Ya existe una conexión de ese tipo entre estas notas.');
    await txn.runAsync(
      'UPDATE edges SET source_id = ?, target_id = ?, type = ?, directed = ?, provenance = ?, dedup_key = ? WHERE id = ? AND workspace_id = ?',
      [canonical.sourceId, canonical.targetId, canonical.type, canonical.directed ? 1 : 0, row.provenance === 'sugerencia' ? 'sugerencia' : 'manual', dedupKey, edgeId, workspaceId],
    );
    updated = { ...mapEdge(row), sourceId: canonical.sourceId, targetId: canonical.targetId, type: canonical.type, directed: canonical.directed };
  });
  if (!updated) throw new Error('No se pudo actualizar la conexión.');
  return updated;
}

export async function removeEdge(edgeId: string, workspaceId: string): Promise<void> {
  const result = await runWrite((db) => db.runAsync('DELETE FROM edges WHERE id = ? AND workspace_id = ?', [edgeId, workspaceId]));
  if (result.changes === 0) throw new Error('La conexión ya no existe.');
}
