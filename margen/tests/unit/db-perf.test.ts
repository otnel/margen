import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import {
  FTS_INDEX_VERSION,
  FTS_SQL,
  GRAPH_NOTE_SELECT,
  NOTE_TAGS_INDEX_VERSION,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_V4_SQL,
  buildFtsMatchQuery,
  ftsIndexCountsMatch,
  graphScopeParams,
  normalizeTagKey,
  normalizeTagPrefix,
  tagCandidatesQuery,
  tagGraphSearchQuery,
  tagPrefixUpperBound,
  tagRowsForBody,
} from '../../src/infrastructure/db/schema';
import {
  DEFAULT_TIMESTAMP,
  addAttachment,
  addNote,
  addSketch,
  addTag,
  addWorkspace,
  countRows,
  openTestDatabase,
  schemaNames,
} from '../helpers/db';

function planDetails(db: Database, sql: string, params: (string | number | null)[] = []): string[] {
  return (db.query(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[]).map((row) => row.detail);
}

describe('esquema v4: mapa de rowids FTS', () => {
  test('migración incremental, idempotente y con adopción de filas FTS existentes', () => {
    expect(FTS_INDEX_VERSION).toBe('4');
    expect(NOTE_TAGS_INDEX_VERSION).toBe('3');
    const db = new Database(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    try {
      db.exec(SCHEMA_V1_SQL);
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w', 'memoria');
      db.exec(SCHEMA_V2_SQL);
      db.exec(SCHEMA_V3_SQL);
      db.exec(FTS_SQL);
      expect(schemaNames(db)).not.toContain('notes_fts_map');

      const ftsRow = db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run('n', 'w', 'memoria');
      db.exec(SCHEMA_V4_SQL);
      expect(() => db.exec(SCHEMA_V4_SQL)).not.toThrow();

      const names = schemaNames(db);
      expect(names).toContain('notes_fts_map');
      expect(names).toContain('idx_notes_fts_map_workspace');
      expect(db.query('SELECT body FROM notes WHERE id = ?').get('n')).toEqual({ body: 'memoria' });

      // Misma adopción que hace database.ts al migrar desde una base sin mapa.
      db.exec(`
        INSERT OR IGNORE INTO notes_fts_map (note_id, workspace_id, fts_rowid)
        SELECT f.note_id, f.workspace_id, f.rowid
        FROM notes_fts f
        JOIN notes n ON n.id = f.note_id
        JOIN workspaces w ON w.id = f.workspace_id
      `);
      expect(db.query('SELECT note_id, workspace_id, fts_rowid FROM notes_fts_map').get('n')).toEqual({
        note_id: 'n',
        workspace_id: 'w',
        fts_rowid: ftsRow.lastInsertRowid,
      });

      // PK de nota, UNIQUE de rowid y cascada al borrar la nota.
      addNote(db, 'n2', 'w');
      expect(() =>
        db.prepare('INSERT INTO notes_fts_map (note_id, workspace_id, fts_rowid) VALUES (?, ?, ?)').run('n', 'w', 999),
      ).toThrow();
      expect(() =>
        db.prepare('INSERT INTO notes_fts_map (note_id, workspace_id, fts_rowid) VALUES (?, ?, ?)').run(
          'n2',
          'w',
          ftsRow.lastInsertRowid,
        ),
      ).toThrow();

      db.prepare('DELETE FROM notes WHERE id = ?').run('n');
      expect(countRows(db, 'notes_fts_map')).toBe(0);
      expect(countRows(db, 'notes_fts')).toBe(1);
    } finally {
      db.close();
    }
  });
});

describe('consulta del grafo y adjuntos por nota', () => {
  test('conserva conteo, orden y metadatos de adjuntos con empates y bocetos sin metadatos', () => {
    const db = openTestDatabase();
    try {
      expect(graphScopeParams('w')).toEqual([]);
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w', 'uno', { createdAt: '2024-01-01' });
      addNote(db, 'n2', 'w', 'dos', { createdAt: '2024-01-02' });

      addAttachment(db, 'img-b', 'w', 'n1', {
        kind: 'image',
        createdAt: '2024-01-05',
        localUri: 'b.png',
      });
      addAttachment(db, 'img-a', 'w', 'n1', {
        kind: 'image',
        createdAt: '2024-01-05',
        localUri: 'a.png',
      });
      addAttachment(db, 'img-detached', 'w', 'n1', {
        kind: 'image',
        createdAt: '2024-01-01',
        documentState: 'detached',
        localUri: 'detached.png',
      });
      // Cuenta para sketch_count, pero no tiene fila en sketches: no puede ser el boceto principal.
      addAttachment(db, 'sk-no-meta', 'w', 'n1', { kind: 'sketch', createdAt: '2024-01-01' });
      addAttachment(db, 'sk-b', 'w', 'n1', { kind: 'sketch', createdAt: '2024-01-03' });
      addSketch(db, 'sk-b', '2024-02-02');
      addAttachment(db, 'sk-a', 'w', 'n1', { kind: 'sketch', createdAt: '2024-01-03' });
      addSketch(db, 'sk-a', '2024-02-01');
      addAttachment(db, 'file', 'w', 'n1', { kind: 'file', createdAt: '2024-01-06', documentState: 'pending' });

      const rows = db
        .query(`${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL ORDER BY n.created_at ASC`)
        .all(...graphScopeParams('w'), 'w') as Record<string, unknown>[];
      expect(rows.map((row) => row.id)).toEqual(['n1', 'n2']);
      expect(rows[0]).toMatchObject({
        attachment_count: 6,
        image_uri: 'a.png',
        sketch_count: 3,
        sketch_attachment_id: 'sk-a',
        sketch_updated_at: '2024-02-01',
      });
      expect(rows[1]).toMatchObject({
        attachment_count: 0,
        image_uri: null,
        sketch_count: 0,
        sketch_attachment_id: null,
        sketch_updated_at: null,
      });
    } finally {
      db.close();
    }
  });

  test('la consulta y la búsqueda por etiqueta usan los índices por nota (sin ROW_NUMBER ni barrido del espacio)', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w', '#viaje');
      addTag(db, 'w', 'n', '#viaje', '#Viaje');

      const graphPlan = planDetails(
        db,
        `${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL ORDER BY n.created_at ASC`,
        [...graphScopeParams('w'), 'w'],
      ).join('\n');
      expect(graphPlan).toContain('idx_attachments_note_state_kind');
      expect(graphPlan).not.toContain('ROW_NUMBER');
      expect(graphPlan).not.toContain('idx_attachments_workspace');

      const tagPlan = planDetails(db, tagGraphSearchQuery(), [
        ...graphScopeParams('w'),
        'w',
        '#viaje',
        'w',
        10,
        0,
      ]).join('\n');
      expect(tagPlan).toContain('idx_note_tags_lookup');
      expect(tagPlan).toContain('idx_attachments_note_state_kind');
      expect(tagPlan).not.toContain('ROW_NUMBER');
    } finally {
      db.close();
    }
  });
});

describe('etiquetas normalizadas y candidatas', () => {
  test('normalizeTagKey y normalizeTagPrefix pliegan mayúsculas y diacríticos', () => {
    expect(normalizeTagKey('  #ÁRBOL  ')).toBe('#arbol');
    expect(normalizeTagKey('#diseño-2')).toBe('#diseno-2');
    expect(normalizeTagPrefix('')).toBe('#');
    expect(normalizeTagPrefix('#')).toBe('#');
    expect(normalizeTagPrefix('##TA')).toBe('#ta');
    expect(normalizeTagPrefix('  #Año ')).toBe('#ano');
    expect(normalizeTagPrefix('#Viaje')).toBe('#viaje');
  });

  test('tagCandidatesQuery agrupa por clave normalizada, aísla espacios y excluye notas borradas', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w1');
      addNote(db, 'n3', 'w1', '', { deletedAt: DEFAULT_TIMESTAMP });
      addNote(db, 'n4', 'w2');
      addTag(db, 'w1', 'n1', '#tarea', '#Tarea');
      addTag(db, 'w1', 'n1', '#viaje', '#Viaje');
      addTag(db, 'w1', 'n2', '#tarea', '#Tarea');
      addTag(db, 'w1', 'n2', '#ta', '#TA');
      addTag(db, 'w1', 'n3', '#tarea', '#Tarea');
      addTag(db, 'w2', 'n4', '#tarea', '#Tarea');

      const run = (prefix: string, limit = 10) => {
        const normalized = normalizeTagPrefix(prefix);
        return db
          .query(tagCandidatesQuery())
          .all('w1', normalized, tagPrefixUpperBound(normalized), limit) as { tag: string; count: number }[];
      };

      expect(run('#TA')).toEqual([
        { tag: '#Tarea', count: 2 },
        { tag: '#TA', count: 1 },
      ]);
      expect(run('tarea')).toEqual([{ tag: '#Tarea', count: 2 }]);
      expect(run('#TAR')).toEqual([{ tag: '#Tarea', count: 2 }]);
      expect(run('')).toEqual([
        { tag: '#Tarea', count: 2 },
        { tag: '#TA', count: 1 },
        { tag: '#Viaje', count: 1 },
      ]);
      expect(run('#ta', 1)).toEqual([{ tag: '#Tarea', count: 2 }]);
      expect(run('#inexistente')).toEqual([]);

      const plan = planDetails(db, tagCandidatesQuery(), ['w1', '#ta', tagPrefixUpperBound('#ta'), 10]).join('\n');
      expect(plan).toContain('idx_note_tags_lookup');
    } finally {
      db.close();
    }
  });

  test('la búsqueda por etiqueta usa la clave normalizada compatible con note_tags', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'wA');
      addWorkspace(db, 'wB');
      addNote(db, 'n1', 'wA', '#Diseño-2\n\ntexto', { createdAt: '2024-01-01', updatedAt: '2024-01-02' });
      addNote(db, 'n2', 'wA', '#diseño-2\n\nmás texto', { createdAt: '2024-01-02', updatedAt: '2024-01-03' });
      addNote(db, 'n3', 'wB', '#diseño-2\n\notro espacio', { createdAt: '2024-01-03', updatedAt: '2024-01-04' });
      addNote(db, 'n4', 'wA', '#diseño-2\n\nborrada', {
        createdAt: '2024-01-04',
        updatedAt: '2024-01-05',
        deletedAt: DEFAULT_TIMESTAMP,
      });
      for (const [id, workspaceId, body] of [
        ['n1', 'wA', '#Diseño-2\n\ntexto'],
        ['n2', 'wA', '#diseño-2\n\nmás texto'],
        ['n3', 'wB', '#diseño-2\n\notro espacio'],
        ['n4', 'wA', '#diseño-2\n\nborrada'],
      ]) {
        for (const tag of tagRowsForBody(body)) addTag(db, workspaceId, id, tag.key, tag.label);
      }

      const key = normalizeTagKey('#DISEÑO-2');
      expect(key).toBe('#diseno-2');
      expect(tagRowsForBody('#diseño-2\n').map((tag) => tag.key)).toEqual([key]);
      const rows = db
        .query(tagGraphSearchQuery())
        .all(...graphScopeParams('wA'), 'wA', key, 'wA', 10, 0) as { id: string }[];
      expect(rows.map((row) => row.id)).toEqual(['n2', 'n1']);
    } finally {
      db.close();
    }
  });
});

describe('FTS: mapa de rowids y conteo', () => {
  test('ftsIndexCountsMatch exige conteos iguales y el borrado por rowid elimina la fila FTS', () => {
    expect(ftsIndexCountsMatch(2, 2, 2)).toBe(true);
    expect(ftsIndexCountsMatch(2, 1, 1)).toBe(false);
    expect(ftsIndexCountsMatch(2, 2, 1)).toBe(false);

    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w');
      addNote(db, 'n2', 'w');
      // replaceNoteFts indexa también cuerpos vacíos para que los conteos cuadren.
      db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run('n1', 'w', '');
      const inserted = db
        .prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)')
        .run('n2', 'w', 'memoria');
      db.prepare('INSERT INTO notes_fts_map (note_id, workspace_id, fts_rowid) VALUES (?, ?, ?)').run(
        'n2',
        'w',
        inserted.lastInsertRowid,
      );

      const mapped = db.query('SELECT fts_rowid FROM notes_fts_map WHERE note_id = ?').get('n2') as {
        fts_rowid: number;
      };
      expect(db.query('SELECT COUNT(*) AS total FROM notes_fts').get()).toEqual({ total: 2 });
      db.prepare('DELETE FROM notes_fts WHERE rowid = ?').run(mapped.fts_rowid);
      expect(countRows(db, 'notes_fts', 'note_id = ?', 'n2')).toBe(0);
      expect(
        db.query('SELECT note_id FROM notes_fts WHERE notes_fts MATCH ?').all(buildFtsMatchQuery('memoria')!),
      ).toEqual([]);
    } finally {
      db.close();
    }
  });
});
