import { getDb, isFtsAvailable, withWriteTransaction } from '../database';
import { buildAnyTermFtsQuery } from '../schema';
import { canvasEdges } from '@/domain/knowledge';
import { createEdge } from '@/domain/graph';
import {
  extractTerms,
  generateSuggestions,
  draftToSuggestion,
  type SuggestionDraft,
} from '@/domain/suggestions';
import type { Edge, Note, Suggestion } from '@/domain/types';
import { nowIso, mapEdge, mapSuggestion, type EdgeRow, type SuggestionRow } from './internal';

export async function listSuggestions(workspaceId: string): Promise<Suggestion[]> {
  const rows = await getDb().getAllAsync<SuggestionRow>('SELECT * FROM suggestions WHERE workspace_id = ? ORDER BY created_at DESC', [workspaceId]);
  return rows.map(mapSuggestion);
}

export async function listPendingSuggestions(workspaceId: string): Promise<Suggestion[]> {
  const rows = await getDb().getAllAsync<SuggestionRow>(
    "SELECT * FROM suggestions WHERE workspace_id = ? AND status = 'pending' ORDER BY created_at ASC",
    [workspaceId],
  );
  return rows.map(mapSuggestion);
}

const MAX_SUGGESTION_CANDIDATES = 200;

interface SuggestionCandidateRow {
  id: string;
  workspace_id: string;
  body: string;
  revision: number;
  created_at: string;
}

async function loadSuggestionCandidates(
  workspaceId: string,
  sourceId: string,
  sourceBody: string,
): Promise<SuggestionCandidateRow[]> {
  const db = getDb();
  const picked = new Map<string, SuggestionCandidateRow>();
  const add = (row: SuggestionCandidateRow) => {
    if (row.id === sourceId || picked.has(row.id) || picked.size >= MAX_SUGGESTION_CANDIDATES) return;
    picked.set(row.id, row);
  };

  if (isFtsAvailable()) {
    const match = buildAnyTermFtsQuery(extractTerms(sourceBody));
    if (match) {
      try {
        const rows = await db.getAllAsync<SuggestionCandidateRow>(
          `SELECT n.id, n.workspace_id, n.body, n.revision, n.created_at
           FROM notes_fts
           JOIN notes n ON n.id = notes_fts.note_id AND n.workspace_id = notes_fts.workspace_id
           WHERE notes_fts MATCH ? AND notes_fts.workspace_id = ? AND n.workspace_id = ? AND n.deleted_at IS NULL AND n.id <> ?
           ORDER BY bm25(notes_fts) ASC, n.updated_at DESC
           LIMIT ?`,
          [match, workspaceId, workspaceId, sourceId, MAX_SUGGESTION_CANDIDATES],
        );
        for (const row of rows) add(row);
      } catch (error) {
        console.warn('Índice de búsqueda falló al sugerir; usando notas recientes.', error);
      }
    }
  }
  if (picked.size < MAX_SUGGESTION_CANDIDATES) {
    const rows = await db.getAllAsync<SuggestionCandidateRow>(
      `SELECT id, workspace_id, body, revision, created_at FROM notes
       WHERE workspace_id = ? AND id <> ? AND deleted_at IS NULL
       ORDER BY updated_at DESC, id LIMIT ?`,
      [workspaceId, sourceId, MAX_SUGGESTION_CANDIDATES - picked.size],
    );
    for (const row of rows) add(row);
  }
  return [...picked.values()];
}

/**
 * Genera y persiste sugerencias locales para una nota dentro de su mismo espacio.
 * Devuelve las sugerencias pendientes de esa nota (incluidas las ya existentes).
 */
export async function createSuggestionsForNote(workspaceId: string, sourceId: string, limit = 5): Promise<Suggestion[]> {
  const db = getDb();
  const snapshot = await db.getFirstAsync<{ id: string; workspace_id: string; body: string; revision: number; created_at: string }>(
    'SELECT id, workspace_id, body, revision, created_at FROM notes WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL',
    [sourceId, workspaceId],
  );
  if (!snapshot) throw new Error('La nota ya no está disponible en este espacio.');
  const candidates = await loadSuggestionCandidates(workspaceId, sourceId, snapshot.body);

  await withWriteTransaction(async (txn) => {
    // Revalidar la fuente dentro de la transacción corta: pudo cambiar durante el escaneo acotado.
    const sourceRow = await txn.getFirstAsync<{ id: string; workspace_id: string; body: string; revision: number; created_at: string }>(
      'SELECT id, workspace_id, body, revision, created_at FROM notes WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL',
      [sourceId, workspaceId],
    );
    if (!sourceRow) throw new Error('La nota ya no está disponible en este espacio.');
    const edgeRows = await txn.getAllAsync<EdgeRow>(
      'SELECT * FROM edges WHERE workspace_id = ? AND (source_id = ? OR target_id = ?)',
      [workspaceId, sourceId, sourceId],
    );
    const suggestionRows = await txn.getAllAsync<SuggestionRow>(
      'SELECT * FROM suggestions WHERE workspace_id = ? AND source_id = ?',
      [workspaceId, sourceId],
    );
    const canvasNotes: Note[] = [
      {
        id: sourceRow.id, workspaceId: sourceRow.workspace_id, bodyFormat: 'markdown', body: sourceRow.body,
        preview: '', revision: sourceRow.revision, createdAt: sourceRow.created_at, updatedAt: '',
      },
      ...candidates.map((candidate) => ({
        id: candidate.id, workspaceId: candidate.workspace_id, bodyFormat: 'markdown' as const, body: candidate.body,
        preview: '', revision: candidate.revision, createdAt: candidate.created_at, updatedAt: '',
      })),
    ];
    // Precalcular conjuntos evita recorrer aristas y sugerencias por cada candidato dentro de generateSuggestions.
    const connected = new Set<string>();
    for (const edge of canvasEdges(canvasNotes, edgeRows.map(mapEdge))) {
      if (edge.sourceId === sourceRow.id) connected.add(edge.targetId);
      if (edge.targetId === sourceRow.id) connected.add(edge.sourceId);
    }
    const pendingTargets = new Set<string>();
    const rejected = new Set<string>();
    for (const suggestion of suggestionRows.map(mapSuggestion)) {
      if (suggestion.sourceId !== sourceRow.id) continue;
      if (suggestion.status === 'pending') pendingTargets.add(suggestion.targetId);
      else if (suggestion.status === 'rejected') {
        rejected.add(`${suggestion.targetId}|${suggestion.sourceRevision}|${suggestion.targetRevision}`);
      }
    }
    const eligible = candidates.filter((candidate) =>
      !connected.has(candidate.id) &&
      !pendingTargets.has(candidate.id) &&
      !rejected.has(`${candidate.id}|${sourceRow.revision}|${candidate.revision}`),
    );
    const drafts: SuggestionDraft[] = generateSuggestions({
      source: { id: sourceRow.id, workspaceId: sourceRow.workspace_id, body: sourceRow.body, revision: sourceRow.revision },
      candidates: eligible.map((c) => ({ id: c.id, workspaceId: c.workspace_id, body: c.body, revision: c.revision })),
      existingEdges: [],
      previousSuggestions: [],
      limit,
    });
    if (!drafts.length) return;

    const now = nowIso();
    const targetIds = [...new Set(drafts.map((draft) => draft.targetId))];
    const currentTargets = await txn.getAllAsync<{ id: string; revision: number }>(
      `SELECT id, revision FROM notes WHERE workspace_id = ? AND deleted_at IS NULL AND id IN (${targetIds.map(() => '?').join(',')})`,
      [workspaceId, ...targetIds],
    );
    const currentById = new Map(currentTargets.map((row) => [row.id, row.revision]));
    for (const draft of drafts) {
      if (currentById.get(draft.targetId) !== draft.targetRevision) continue;
      const suggestion = draftToSuggestion(draft, now);
      await txn.runAsync(
        'INSERT INTO suggestions (id, workspace_id, source_id, target_id, type, directed, reason, engine, source_revision, target_revision, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          suggestion.id,
          suggestion.workspaceId,
          suggestion.sourceId,
          suggestion.targetId,
          suggestion.type,
          suggestion.directed ? 1 : 0,
          suggestion.reason,
          suggestion.engine,
          suggestion.sourceRevision,
          suggestion.targetRevision,
          suggestion.status,
          suggestion.createdAt,
          suggestion.updatedAt,
        ],
      );
    }
  });
  const pending = await listPendingSuggestions(workspaceId);
  return pending.filter((s) => s.sourceId === sourceId);
}

export async function setSuggestionStatus(
  suggestionId: string,
  workspaceId: string,
  status: 'accepted' | 'rejected',
): Promise<{ suggestion: Suggestion; edge: Edge | null }> {
  const now = nowIso();
  let suggestionResult: Suggestion | null = null;
  let edgeResult: Edge | null = null;
  await withWriteTransaction(async (txn) => {
    const row = await txn.getFirstAsync<SuggestionRow>('SELECT * FROM suggestions WHERE id = ? AND workspace_id = ?', [suggestionId, workspaceId]);
    if (!row) throw new Error('La sugerencia ya no existe.');
    if (row.status !== 'pending') throw new Error('La sugerencia ya fue revisada.');
    const current = mapSuggestion(row);
    if (status === 'rejected') {
      await txn.runAsync("UPDATE suggestions SET status = 'rejected', updated_at = ? WHERE id = ? AND workspace_id = ?", [now, suggestionId, workspaceId]);
      suggestionResult = { ...current, status: 'rejected', updatedAt: now };
      return;
    }
    const notes = await txn.getAllAsync<{ id: string; workspace_id: string; deleted_at: string | null }>(
      'SELECT id, workspace_id, deleted_at FROM notes WHERE workspace_id = ? AND id IN (?, ?)',
      [workspaceId, current.sourceId, current.targetId],
    );
    if (notes.length !== 2 || notes.some((n) => n.workspace_id !== workspaceId || n.deleted_at)) {
      throw new Error('Las notas de esta sugerencia ya no están disponibles.');
    }
    const edge = createEdge({
      workspaceId,
      sourceId: current.sourceId,
      targetId: current.targetId,
      type: current.type,
      provenance: 'sugerencia',
      createdAt: now,
    });
    const existing = await txn.getAllAsync<{ id: string }>(
      'SELECT id FROM edges WHERE workspace_id = ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))',
      [workspaceId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
    if (existing.length) throw new Error('Ya existe una conexión entre estas notas.');
    await txn.runAsync(
      'INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [edge.id, edge.workspaceId, edge.sourceId, edge.targetId, edge.type, edge.directed ? 1 : 0, edge.provenance, `${edge.directed ? 'd' : 'u'}:${edge.sourceId}:${edge.targetId}`, edge.createdAt],
    );
    await txn.runAsync("UPDATE suggestions SET status = 'accepted', updated_at = ? WHERE id = ? AND workspace_id = ?", [now, suggestionId, workspaceId]);
    suggestionResult = { ...current, status: 'accepted', updatedAt: now };
    edgeResult = edge;
    // Otras sugerencias pendientes del mismo par quedan aceptadas también.
    await txn.runAsync(
      "UPDATE suggestions SET status = 'accepted', updated_at = ? WHERE workspace_id = ? AND status = 'pending' AND id != ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))",
      [now, workspaceId, suggestionId, edge.sourceId, edge.targetId, edge.targetId, edge.sourceId],
    );
  });
  if (!suggestionResult) throw new Error('No se pudo actualizar la sugerencia.');
  return { suggestion: suggestionResult, edge: edgeResult };
}
