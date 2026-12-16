import { afterEach, describe, expect, mock, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { SCHEMA_VERSION } from '../../src/infrastructure/db/schema';
import {
  DEFAULT_TIMESTAMP,
  addAttachment,
  addEdge,
  addNote,
  addSketch,
  addSuggestion,
  addWorkspace,
  applyMigrations,
  openTestDatabase,
} from '../helpers/db';

interface ExecutedQuery {
  sql: string;
  params: (string | number | null)[];
}

type TestAdapter = {
  getAllAsync<T>(sql: string, params?: (string | number | null)[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: (string | number | null)[]): Promise<T | null>;
  getEachAsync<T>(sql: string, params?: (string | number | null)[]): AsyncGenerator<T>;
  runAsync(sql: string, params?: (string | number | null)[]): Promise<{ changes: number; lastInsertRowId: number }>;
  execAsync(sql: string): Promise<void>;
};

let activeDb: Database | null = null;
let ftsAvailable = false;
const executed: ExecutedQuery[] = [];

function requireDb(): Database {
  if (!activeDb) throw new Error('Base de prueba no inicializada.');
  return activeDb;
}

const adapter: TestAdapter = {
  async getAllAsync<T>(sql: string, params: (string | number | null)[] = []): Promise<T[]> {
    executed.push({ sql, params });
    return requireDb().query(sql).all(...params) as T[];
  },
  async getFirstAsync<T>(sql: string, params: (string | number | null)[] = []): Promise<T | null> {
    executed.push({ sql, params });
    return ((requireDb().query(sql).get(...params) as T | null) ?? null) as T | null;
  },
  async *getEachAsync<T>(sql: string, params: (string | number | null)[] = []): AsyncGenerator<T> {
    executed.push({ sql, params });
    const rows = requireDb().query(sql).all(...params) as T[];
    yield* rows;
  },
  async runAsync(sql: string, params: (string | number | null)[] = []) {
    executed.push({ sql, params });
    const result = requireDb().prepare(sql).run(...params);
    return { changes: result.changes, lastInsertRowId: Number(result.lastInsertRowid) };
  },
  async execAsync(sql: string) {
    requireDb().exec(sql);
  },
};

async function withWriteTransaction<T>(task: (txn: TestAdapter) => Promise<T>): Promise<T> {
  const db = requireDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = await task(adapter);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // La conexión ya pudo revertir; conservar el error original.
    }
    throw error;
  }
}

mock.module('../../src/infrastructure/db/database', () => ({
  getDb: () => adapter,
  isFtsAvailable: () => ftsAvailable,
  isNoteTagsReady: () => true,
  withWriteTransaction,
  runWrite: <T>(task: (database: TestAdapter) => Promise<T>) => task(adapter),
}));

const suggestionsRepo = await import('../../src/infrastructure/db/repositories/suggestions');
const edgesRepo = await import('../../src/infrastructure/db/repositories/edges');
const graphRepo = await import('../../src/infrastructure/db/repositories/graph');

function useDb(db: Database, fts = false): Database {
  activeDb = db;
  ftsAvailable = fts;
  executed.length = 0;
  return db;
}

afterEach(() => {
  activeDb?.close();
  activeDb = null;
  ftsAvailable = false;
  executed.length = 0;
});

function planFor(db: Database, query: ExecutedQuery): string {
  return (db.query(`EXPLAIN QUERY PLAN ${query.sql}`).all(...query.params) as { detail: string }[])
    .map((row) => row.detail)
    .join('\n');
}

function findQuery(fragment: string | RegExp): ExecutedQuery {
  const match = executed.find((query) => (typeof fragment === 'string' ? query.sql.includes(fragment) : fragment.test(query.sql)));
  if (!match) throw new Error(`No se ejecutó la consulta esperada: ${String(fragment)}`);
  return match;
}

function insertFts(db: Database, noteId: string, workspaceId: string, body: string): void {
  db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run(noteId, workspaceId, body);
}

describe('sugerencias: candidatas y aristas sin barridos completos', () => {
  test('prefiltra candidatas por términos, conserva prioridad de cupo y filtra por estado/espacio', async () => {
    const db = useDb(openTestDatabase({ fts: false }), false);
    addWorkspace(db, 'w1');
    addWorkspace(db, 'w2');
    addNote(db, 'src', 'w1', 'memoria aprendizaje repaso', { revision: 1 });
    addNote(db, 'match', 'w1', 'memoria aprendizaje', { revision: 2 });
    addNote(db, 'accepted', 'w1', 'memoria aprendizaje', { revision: 1 });
    addNote(db, 'pending', 'w1', 'memoria aprendizaje', { revision: 1 });
    addNote(db, 'rejected', 'w1', 'memoria aprendizaje', { revision: 1 });
    addNote(db, 'connected', 'w1', 'memoria aprendizaje', { revision: 1 });
    addNote(db, 'deleted', 'w1', 'memoria aprendizaje', { deletedAt: DEFAULT_TIMESTAMP });
    addNote(db, 'other', 'w2', 'memoria aprendizaje', { revision: 1 });
    addNote(db, 'unrelated', 'w1', 'receta cocina tomate', { updatedAt: '2025-01-01T00:00:00.000Z' });

    addEdge(db, 'e-connected', 'w1', 'src', 'connected');
    addSuggestion(db, 's-pending', 'w1', 'src', 'pending', { status: 'pending' });
    addSuggestion(db, 's-rejected', 'w1', 'src', 'rejected', { status: 'rejected' });
    addSuggestion(db, 's-accepted', 'w1', 'src', 'accepted', { status: 'accepted' });

    const pending = await suggestionsRepo.createSuggestionsForNote('w1', 'src', 5);
    // La pendiente previa se devuelve, pero no se duplica ni bloquea a las nuevas.
    expect(pending.map((item) => item.targetId).sort()).toEqual(['accepted', 'match', 'pending']);
    expect(pending.filter((item) => item.targetId === 'pending')).toHaveLength(1);
    expect(pending.find((item) => item.targetId === 'match')?.targetRevision).toBe(2);
    expect(pending.every((item) => item.sourceId === 'src' && item.status === 'pending')).toBe(true);

    const edgeQuery = findQuery('FROM edges WHERE workspace_id = ? AND source_id = ?');
    expect(edgeQuery.sql).toContain('UNION ALL');
    const edgePlan = planFor(db, edgeQuery);
    expect(edgePlan).toContain('idx_edges_source');
    expect(edgePlan).toContain('idx_edges_target');

    const suggestionQuery = findQuery('FROM suggestions WHERE workspace_id = ? AND source_id = ?');
    expect(suggestionQuery.sql).toContain("status IN ('pending', 'rejected')");
    expect(planFor(db, suggestionQuery)).toContain('idx_suggestions_workspace');
  });

  test('el prefiltro no libera cupo: notas antiguas fuera del límite siguen sin entrar', async () => {
    const db = useDb(openTestDatabase({ fts: false }), false);
    addWorkspace(db, 'w');
    addNote(db, 'src', 'w', 'memoria aprendizaje');
    for (let index = 0; index < 200; index += 1) {
      addNote(db, `reciente-${String(index).padStart(3, '0')}`, 'w', 'otra cosa distinta', {
        updatedAt: `2025-01-01T00:00:${String(index % 60).padStart(2, '0')}.000Z`,
      });
    }
    addNote(db, 'antigua', 'w', 'memoria aprendizaje', { updatedAt: '2020-01-01T00:00:00.000Z' });

    const pending = await suggestionsRepo.createSuggestionsForNote('w', 'src', 5);
    expect(pending).toEqual([]);
  });

  test('con FTS prefiltra resultados y respeta enlaces Markdown y términos de medios', async () => {
    const db = useDb(openTestDatabase({ fts: true }), true);
    addWorkspace(db, 'w');
    addNote(db, 'src', 'w', 'diseño memoria [destino](nota://link)');
    addNote(db, 'match', 'w', 'diseño memoria');
    addNote(db, 'link', 'w', 'diseño memoria');
    addNote(db, 'back', 'w', 'diseño memoria [origen](nota://src)');
    addNote(db, 'noise', 'w', 'receta cocina tomate', { updatedAt: '2025-01-01T00:00:00.000Z' });
    addNote(db, 'media-src', 'w', 'margen');
    addNote(db, 'media', 'w', '![margen](adjunto://att_x)', { updatedAt: '2025-01-02T00:00:00.000Z' });
    addNote(db, 'empty', 'w', 'de la y el', { updatedAt: '2025-01-03T00:00:00.000Z' });
    addSuggestion(db, 's-existing', 'w', 'empty', 'match', { status: 'pending' });

    insertFts(db, 'match', 'w', 'diseño memoria');
    insertFts(db, 'link', 'w', 'diseño memoria');
    insertFts(db, 'back', 'w', 'diseño memoria [origen](nota://src)');
    insertFts(db, 'noise', 'w', 'receta cocina tomate');

    const drafts = await suggestionsRepo.createSuggestionsForNote('w', 'src', 5);
    expect(drafts.map((item) => item.targetId)).toEqual(['match']);

    const media = await suggestionsRepo.createSuggestionsForNote('w', 'media-src', 5);
    expect(media.map((item) => item.targetId)).toEqual(['media']);

    executed.length = 0;
    const empty = await suggestionsRepo.createSuggestionsForNote('w', 'empty', 5);
    expect(empty.map((item) => item.targetId)).toEqual(['match']);
    expect(executed.some((query) => query.sql.includes('id <> ? AND deleted_at'))).toBe(false);
    expect(executed.some((query) => query.sql.includes('MATCH ?'))).toBe(false);
  });
});

describe('aristas: comprobaciones de par indexadas', () => {
  test('addEdge bloquea duplicados en cualquier dirección aunque el dedup_key legado no coincida', async () => {
    const db = useDb(openTestDatabase({ fts: false }), false);
    addWorkspace(db, 'w');
    addNote(db, 'a', 'w');
    addNote(db, 'b', 'w');
    addNote(db, 'c', 'w');
    addNote(db, 'd', 'w');

    const created = await edgesRepo.addEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'relacionada' });
    expect(created).toMatchObject({ sourceId: 'a', targetId: 'b', directed: false, provenance: 'manual' });

    const pairQuery = findQuery('SELECT id FROM edges WHERE workspace_id = ? AND source_id = ?');
    expect(pairQuery.sql).toContain('UNION ALL');
    const pairPlan = planFor(db, pairQuery);
    expect(pairPlan).toMatch(/idx_edges_(source|target)/);
    expect(pairPlan).not.toContain('idx_edges_workspace');

    await expect(
      edgesRepo.addEdge({ workspaceId: 'w', sourceId: 'b', targetId: 'a', type: 'dependencia' }),
    ).rejects.toThrow('Ya existe una conexión entre estas notas.');

    // Fila legada con dedup_key no canónico: la comprobación por extremos aún la detecta.
    addEdge(db, 'legacy', 'w', 'c', 'd', { directed: false, dedupKey: 'u:c:d' });
    await expect(
      edgesRepo.addEdge({ workspaceId: 'w', sourceId: 'd', targetId: 'c', type: 'relacionada' }),
    ).rejects.toThrow('Ya existe una conexión entre estas notas.');
  });

  test('updateEdgeRelation usa índice para detectar conflictos de par', async () => {
    const db = useDb(openTestDatabase({ fts: false }), false);
    addWorkspace(db, 'w');
    addNote(db, 'a', 'w');
    addNote(db, 'b', 'w');
    addNote(db, 'c', 'w');
    addEdge(db, 'e1', 'w', 'a', 'b');
    addEdge(db, 'e2', 'w', 'b', 'a', { type: 'dependencia', directed: true, dedupKey: 'd:b:a' });
    addEdge(db, 'e3', 'w', 'b', 'c');

    executed.length = 0;
    await expect(edgesRepo.updateEdgeRelation('e2', 'w', 'relacionada', false)).rejects.toThrow(
      'Ya existe otra conexión entre estas notas.',
    );
    const conflictQuery = findQuery('AND id <> ? AND source_id = ?');
    expect(conflictQuery.sql).toContain('UNION ALL');
    const conflictPlan = planFor(db, conflictQuery);
    expect(conflictPlan).toMatch(/idx_edges_(source|target)/);
    expect(conflictPlan).not.toContain('idx_edges_workspace');

    const updated = await edgesRepo.updateEdgeRelation('e3', 'w', 'complemento', true);
    expect(updated).toMatchObject({ id: 'e3', sourceId: 'b', targetId: 'c', type: 'complemento', directed: false });
  });

  test('setSuggestionStatus comprueba el par con índice y conserva aceptación/rechazo', async () => {
    const db = useDb(openTestDatabase({ fts: false }), false);
    addWorkspace(db, 'w');
    addNote(db, 'a', 'w');
    addNote(db, 'b', 'w');
    addNote(db, 'c', 'w');
    addNote(db, 'd', 'w');
    addSuggestion(db, 'sg-ok', 'w', 'a', 'b', { status: 'pending' });
    addSuggestion(db, 'sg-reverse', 'w', 'b', 'a', { status: 'pending' });
    addSuggestion(db, 'sg-reject', 'w', 'a', 'c', { status: 'pending' });
    addSuggestion(db, 'sg-conflict', 'w', 'c', 'd', { status: 'pending' });
    addEdge(db, 'e-existing', 'w', 'd', 'c');

    const accepted = await suggestionsRepo.setSuggestionStatus('sg-ok', 'w', 'accepted');
    expect(accepted.suggestion).toMatchObject({ id: 'sg-ok', status: 'accepted' });
    expect(accepted.edge).toMatchObject({ sourceId: 'a', targetId: 'b', provenance: 'sugerencia' });
    expect((db.query('SELECT status FROM suggestions WHERE id = ?').get('sg-reverse') as { status: string }).status).toBe('accepted');

    const rejected = await suggestionsRepo.setSuggestionStatus('sg-reject', 'w', 'rejected');
    expect(rejected.edge).toBeNull();
    expect(rejected.suggestion.status).toBe('rejected');

    executed.length = 0;
    await expect(suggestionsRepo.setSuggestionStatus('sg-conflict', 'w', 'accepted')).rejects.toThrow(
      'Ya existe una conexión entre estas notas.',
    );
    const existingQuery = findQuery('SELECT id FROM edges WHERE workspace_id = ? AND source_id = ?');
    expect(existingQuery.sql).toContain('UNION ALL');
    const existingPlan = planFor(db, existingQuery);
    expect(existingPlan).toMatch(/idx_edges_(source|target)/);
    expect(existingPlan).not.toContain('idx_edges_workspace');
    expect((db.query('SELECT status FROM suggestions WHERE id = ?').get('sg-conflict') as { status: string }).status).toBe('pending');
  });
});

describe('grafo: consulta completa sobre migraciones v4', () => {
  test('loadWorkspaceGraph conserva orden/metadatos y usa índices por espacio y adjunto', async () => {
    const db = new Database(':memory:');
    applyMigrations(db, { fts: true, upTo: SCHEMA_VERSION });
    try {
      expect((db.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(SCHEMA_VERSION);
      useDb(db, true);
      addWorkspace(db, 'w');
      addWorkspace(db, 'other');
      addNote(db, 'n2', 'w', 'dos', { createdAt: '2024-01-02T00:00:00.000Z' });
      addNote(db, 'n1', 'w', 'uno', { createdAt: '2024-01-01T00:00:00.000Z' });
      addNote(db, 'gone', 'w', 'borrada', { deletedAt: DEFAULT_TIMESTAMP });
      addNote(db, 'x', 'other', 'ajena');
      addAttachment(db, 'img', 'w', 'n1', { kind: 'image', localUri: 'imagen.png' });
      addAttachment(db, 'sk', 'w', 'n1', { kind: 'sketch' });
      addSketch(db, 'sk', '2024-02-01T00:00:00.000Z');
      addEdge(db, 'e1', 'w', 'n1', 'n2', { createdAt: '2024-01-03T00:00:00.000Z' });

      const graph = await graphRepo.loadWorkspaceGraph('w');
      expect(graph.notes.map((note) => note.id)).toEqual(['n1', 'n2']);
      expect(graph.notes[0]).toMatchObject({
        attachmentCount: 2,
        imageUri: 'imagen.png',
        hasSketch: true,
        sketchAttachmentId: 'sk',
        sketchUpdatedAt: '2024-02-01T00:00:00.000Z',
        placement: { noteId: 'n1', workspaceId: 'w', x: 0, y: 0 },
      });
      expect(graph.notes[1]).toMatchObject({ attachmentCount: 0, imageUri: null, hasSketch: false });
      expect(graph.edges.map((edge) => edge.id)).toEqual(['e1']);

      const notesQuery = findQuery('FROM notes n');
      const notesPlan = planFor(db, notesQuery);
      expect(notesPlan).toContain('idx_notes_workspace');
      expect(notesPlan).toContain('idx_attachments_note_state_kind');
      expect(notesPlan).not.toContain('SCAN n');
      const edgesQuery = findQuery('FROM edges WHERE workspace_id = ? ORDER BY created_at ASC');
      expect(planFor(db, edgesQuery)).toContain('idx_edges_workspace');
    } finally {
      activeDb = null;
      db.close();
    }
  });
});
