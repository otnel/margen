import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import {
  FTS_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_VERSION,
} from '../../src/infrastructure/db/schema';
import {
  DEFAULT_TIMESTAMP,
  MIGRATIONS,
  addAttachment,
  addEdge,
  addNote,
  addSketch,
  addSuggestion,
  addTag,
  addWorkspace,
  columnNames,
  countRows,
  openTestDatabase,
  schemaNames,
  type TestAttachmentKind,
  type TestDocumentState,
} from '../helpers/db';

function foreignKeys(db: Database): number {
  return (db.query('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys;
}

function userVersion(db: Database): number {
  return (db.query('PRAGMA user_version').get() as { user_version: number }).user_version;
}

describe('foreign keys y borrado explícito', () => {
  test('SQLite arranca con foreign_keys OFF y database.ts lo activa explícitamente', () => {
    const raw = new Database(':memory:');
    try {
      expect(foreignKeys(raw)).toBe(0);
      raw.exec('PRAGMA foreign_keys = ON;');
      expect(foreignKeys(raw)).toBe(1);
    } finally {
      raw.close();
    }

    const db = openTestDatabase();
    try {
      expect(foreignKeys(db)).toBe(1);
    } finally {
      db.close();
    }
  });

  test('con foreign_keys OFF no se aplican cascadas (por eso database.ts lo activa)', () => {
    const db = openTestDatabase({ foreignKeys: false, fts: false });
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w1');
      addAttachment(db, 'a1', 'w1', 'n1');
      addTag(db, 'w1', 'n1', '#viaje');
      addEdge(db, 'e1', 'w1', 'n1', 'n2');
      addSuggestion(db, 's1', 'w1', 'n1', 'n2');

      db.prepare('DELETE FROM notes WHERE id = ?').run('n1');

      expect(countRows(db, 'placements', 'note_id = ?', 'n1')).toBe(1);
      expect(countRows(db, 'attachments', 'note_id = ?', 'n1')).toBe(1);
      expect(countRows(db, 'note_tags', 'note_id = ?', 'n1')).toBe(1);
      expect(countRows(db, 'edges', 'id = ?', 'e1')).toBe(1);
      expect(countRows(db, 'suggestions', 'id = ?', 's1')).toBe(1);

      db.prepare('DELETE FROM workspaces WHERE id = ?').run('w1');
      expect(countRows(db, 'notes', 'workspace_id = ?', 'w1')).toBe(1);
      expect(countRows(db, 'notes', 'workspace_id = ?', 'w2')).toBe(0);
    } finally {
      db.close();
    }
  });

  test('con foreign_keys ON se rechazan referencias huérfanas', () => {
    const db = openTestDatabase();
    try {
      expect(() => addNote(db, 'n-huerfana', 'w-inexistente')).toThrow();
      expect(() => addTag(db, 'w-inexistente', 'n-inexistente', '#x')).toThrow();

      addWorkspace(db, 'w');
      addNote(db, 'n', 'w');
      expect(() => addAttachment(db, 'a', 'w', 'nota-inexistente')).toThrow();
      expect(() => addSketch(db, 'adjunto-inexistente')).toThrow();
      expect(() => addEdge(db, 'e', 'w', 'n', 'nota-inexistente')).toThrow();
      expect(() =>
        db
          .prepare(
            "INSERT INTO geometry_elements (id, sketch_id, type, params_json, created_at, updated_at) VALUES ('g', 'boceto-inexistente', 'segment', '{}', ?, ?)",
          )
          .run(DEFAULT_TIMESTAMP, DEFAULT_TIMESTAMP),
      ).toThrow();
      expect(() =>
        db
          .prepare("INSERT INTO placements (note_id, workspace_id, x, y, updated_at) VALUES ('nota-inexistente', 'w', 0, 0, ?)")
          .run(DEFAULT_TIMESTAMP),
      ).toThrow();
    } finally {
      db.close();
    }
  });

  test('borrar una nota elimina hijos por cascada y conserva las demás notas', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w');
      addNote(db, 'n2', 'w');
      addAttachment(db, 'a1', 'w', 'n1', { kind: 'image' });
      addAttachment(db, 's1', 'w', 'n1', { kind: 'sketch' });
      addSketch(db, 's1');
      db.prepare(
        "INSERT INTO geometry_elements (id, sketch_id, type, params_json, created_at, updated_at) VALUES ('g1', 's1', 'circle', '{}', ?, ?)",
      ).run(DEFAULT_TIMESTAMP, DEFAULT_TIMESTAMP);
      addTag(db, 'w', 'n1', '#viaje', '#Viaje');
      addEdge(db, 'e1', 'w', 'n1', 'n2');
      addSuggestion(db, 'sg1', 'w', 'n1', 'n2');

      db.prepare('DELETE FROM notes WHERE id = ?').run('n1');

      expect(countRows(db, 'notes', 'id = ?', 'n1')).toBe(0);
      expect(countRows(db, 'placements', 'note_id = ?', 'n1')).toBe(0);
      expect(countRows(db, 'attachments', 'note_id = ?', 'n1')).toBe(0);
      expect(countRows(db, 'sketches', 'attachment_id = ?', 's1')).toBe(0);
      expect(countRows(db, 'geometry_elements', 'sketch_id = ?', 's1')).toBe(0);
      expect(countRows(db, 'note_tags', 'note_id = ?', 'n1')).toBe(0);
      expect(countRows(db, 'edges', 'id = ?', 'e1')).toBe(0);
      expect(countRows(db, 'suggestions', 'id = ?', 'sg1')).toBe(0);
      expect(countRows(db, 'notes', 'id = ?', 'n2')).toBe(1);
      expect(countRows(db, 'placements', 'note_id = ?', 'n2')).toBe(1);
    } finally {
      db.close();
    }
  });

  test('borrar un adjunto elimina su boceto y la geometría; borrar un espacio aísla a los demás', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w2');
      addAttachment(db, 's1', 'w1', 'n1', { kind: 'sketch' });
      addSketch(db, 's1');
      db.prepare(
        "INSERT INTO geometry_elements (id, sketch_id, type, params_json, created_at, updated_at) VALUES ('g1', 's1', 'segment', '{\"x1\":0}', ?, ?)",
      ).run(DEFAULT_TIMESTAMP, DEFAULT_TIMESTAMP);
      addAttachment(db, 'a2', 'w2', 'n2', { kind: 'image' });
      addSketch(db, 'a2');

      db.prepare('DELETE FROM attachments WHERE id = ?').run('s1');
      expect(countRows(db, 'sketches', 'attachment_id = ?', 's1')).toBe(0);
      expect(countRows(db, 'geometry_elements', 'sketch_id = ?', 's1')).toBe(0);

      db.prepare('DELETE FROM workspaces WHERE id = ?').run('w1');
      expect(countRows(db, 'notes', 'workspace_id = ?', 'w1')).toBe(0);
      expect(countRows(db, 'notes', 'workspace_id = ?', 'w2')).toBe(1);
      expect(countRows(db, 'attachments', 'workspace_id = ?', 'w2')).toBe(1);
      expect(countRows(db, 'sketches', 'attachment_id = ?', 'a2')).toBe(1);
    } finally {
      db.close();
    }
  });

  test('notes_fts no tiene FK: borrar la nota no borra su fila FTS (limpieza explícita del repositorio)', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w');
      db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run('n1', 'w', 'memoria');
      addTag(db, 'w', 'n1', '#viaje');

      db.prepare('DELETE FROM notes WHERE id = ?').run('n1');

      expect(countRows(db, 'note_tags', 'note_id = ?', 'n1')).toBe(0);
      expect(countRows(db, 'notes_fts', 'note_id = ?', 'n1')).toBe(1);

      // Patrón de notes.ts/workspaces.ts: limpiar FTS dentro de la misma transacción.
      db.prepare('DELETE FROM notes_fts WHERE note_id = ?').run('n1');
      expect(countRows(db, 'notes_fts', 'note_id = ?', 'n1')).toBe(0);
    } finally {
      db.close();
    }
  });
});

describe('note_tags y restricciones del esquema', () => {
  test('note_tags tiene PK compuesta y FK en cascada', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w2');
      addTag(db, 'w1', 'n1', '#viaje', '#Viaje');
      expect(() => addTag(db, 'w1', 'n1', '#viaje', '#Otro')).toThrow();
      addTag(db, 'w1', 'n1', '#otro', '#Otro');
      addTag(db, 'w2', 'n2', '#viaje', '#Viaje');

      const pk = (db.query("PRAGMA table_info('note_tags')").all() as { name: string; pk: number }[])
        .filter((row) => row.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((row) => row.name);
      expect(pk).toEqual(['workspace_id', 'note_id', 'tag_key']);

      expect(() => addTag(db, 'w1', 'n1', '#x', '#x')).not.toThrow();
      db.prepare('DELETE FROM notes WHERE id = ?').run('n1');
      expect(countRows(db, 'note_tags', 'note_id = ?', 'n1')).toBe(0);
      expect(countRows(db, 'note_tags', 'note_id = ?', 'n2')).toBe(1);
    } finally {
      db.close();
    }
  });

  test('valores por defecto de tablas principales', () => {
    const db = openTestDatabase();
    const at = DEFAULT_TIMESTAMP;
    try {
      db.prepare('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run('w-min', 'Mínimo', at, at);
      expect(db.query('SELECT camera_x, camera_y, camera_z FROM workspaces WHERE id = ?').get('w-min')).toEqual({
        camera_x: 0,
        camera_y: 0,
        camera_z: 1,
      });

      db.prepare('INSERT INTO notes (id, workspace_id, created_at, updated_at) VALUES (?, ?, ?, ?)').run('n-min', 'w-min', at, at);
      expect(
        db.query('SELECT body_format, body, preview, revision, deleted_at FROM notes WHERE id = ?').get('n-min'),
      ).toEqual({ body_format: 'markdown', body: '', preview: '', revision: 1, deleted_at: null });

      db.prepare('INSERT INTO placements (note_id, workspace_id, x, y, updated_at) VALUES (?, ?, 1, 2, ?)').run('n-min', 'w-min', at);
      expect(db.query('SELECT width, height FROM placements WHERE note_id = ?').get('n-min')).toEqual({
        width: 208,
        height: 104,
      });

      db.prepare(
        'INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, local_uri, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run('a-min', 'w-min', 'n-min', 'file', 'doc.pdf', 'application/pdf', 'doc.pdf', at);
      expect(
        db.query('SELECT size, sha256, alt_text, document_state FROM attachments WHERE id = ?').get('a-min'),
      ).toEqual({ size: 0, sha256: '', alt_text: '', document_state: 'pending' });

      addAttachment(db, 'a-sketch', 'w-min', 'n-min', { kind: 'sketch' });
      db.prepare(
        'INSERT INTO sketches (attachment_id, source_uri, width, height, updated_at) VALUES (?, ?, 120, 80, ?)',
      ).run('a-sketch', 'a.json', at);
      expect(db.query('SELECT format_version, preview_uri FROM sketches WHERE attachment_id = ?').get('a-sketch')).toEqual({
        format_version: 1,
        preview_uri: null,
      });

      db.prepare(
        'INSERT INTO geometry_elements (id, sketch_id, type, params_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run('g-min', 'a-sketch', 'segment', '{"x1":0}', at, at);
      expect(
        db.query('SELECT style_json, z, revision FROM geometry_elements WHERE id = ?').get('g-min'),
      ).toEqual({ style_json: '{}', z: 0, revision: 1 });

      addNote(db, 'n2', 'w-min');
      db.prepare(
        'INSERT INTO edges (id, workspace_id, source_id, target_id, type, dedup_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run('e-min', 'w-min', 'n-min', 'n2', 'relacionada', 'u:n-min:n2', at);
      expect(db.query('SELECT directed, provenance FROM edges WHERE id = ?').get('e-min')).toEqual({
        directed: 0,
        provenance: 'manual',
      });

      addSuggestion(db, 'sg-min', 'w-min', 'n-min', 'n2');
      expect(db.query('SELECT status FROM suggestions WHERE id = ?').get('sg-min')).toEqual({ status: 'pending' });
    } finally {
      db.close();
    }
  });

  test('CHECK constraints rechazan tipos y estados inválidos', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w');
      addAttachment(db, 'a', 'w', 'n', { kind: 'sketch' });
      addSketch(db, 'a');

      expect(() =>
        addAttachment(db, 'a-malo', 'w', 'n', { kind: 'video' as TestAttachmentKind }),
      ).toThrow();
      expect(() =>
        addAttachment(db, 'a-estado', 'w', 'n', { documentState: 'archived' as TestDocumentState }),
      ).toThrow();
      expect(() =>
        db.prepare(
          "INSERT INTO geometry_elements (id, sketch_id, type, params_json, created_at, updated_at) VALUES ('g-malo', 'a', 'polygon', '{}', ?, ?)",
        ).run(DEFAULT_TIMESTAMP, DEFAULT_TIMESTAMP),
      ).toThrow();
      expect(() =>
        db.prepare(
          `INSERT INTO suggestions (id, workspace_id, source_id, target_id, type, directed, reason, engine, source_revision, target_revision, status, created_at, updated_at)
           VALUES ('sg-malo', 'w', 'n', 'n', 'relacionada', 0, 'r', 'local', 1, 1, 'dismissed', ?, ?)`,
        ).run(DEFAULT_TIMESTAMP, DEFAULT_TIMESTAMP),
      ).toThrow();
    } finally {
      db.close();
    }
  });

  test('edges deduplica por espacio y suggestions/notes exigen campos NOT NULL', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w1');
      addNote(db, 'm1', 'w2');
      addNote(db, 'm2', 'w2');

      addEdge(db, 'e1', 'w1', 'n1', 'n2', { dedupKey: 'u:n1:n2' });
      expect(() => addEdge(db, 'e2', 'w1', 'n2', 'n1', { dedupKey: 'u:n1:n2' })).toThrow();
      expect(() => addEdge(db, 'e3', 'w2', 'm1', 'm2', { dedupKey: 'u:n1:n2' })).not.toThrow();

      expect(() =>
        db.prepare(
          'INSERT INTO notes (id, workspace_id, created_at) VALUES (?, ?, ?)',
        ).run('n-sin-updated', 'w1', DEFAULT_TIMESTAMP),
      ).toThrow();
      db.prepare('INSERT INTO notes (id, workspace_id, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
        'n-solo',
        'w1',
        DEFAULT_TIMESTAMP,
        DEFAULT_TIMESTAMP,
      );
      expect(() =>
        db
          .prepare('INSERT INTO placements (note_id, workspace_id, x, y, updated_at) VALUES (?, ?, NULL, 0, ?)')
          .run('n-solo', 'w1', DEFAULT_TIMESTAMP),
      ).toThrow();
      expect(() =>
        db.prepare('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, NULL, ?, ?)').run('w-malo', DEFAULT_TIMESTAMP, DEFAULT_TIMESTAMP),
      ).toThrow();
    } finally {
      db.close();
    }
  });

  test('app_settings admite el upsert usado por los marcadores de database.ts', () => {
    const db = openTestDatabase();
    try {
      const upsert = db.prepare(
        'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      );
      upsert.run('schema_v3_fts', '2');
      upsert.run('schema_v3_fts', '3');
      upsert.run('schema_v3_note_tags', '3');

      expect(db.query('SELECT value FROM app_settings WHERE key = ?').get('schema_v3_fts')).toEqual({ value: '3' });
      expect(countRows(db, 'app_settings')).toBe(2);
    } finally {
      db.close();
    }
  });
});

describe('esquema, índices y migraciones', () => {
  test('las migraciones listadas cubren SCHEMA_VERSION y crean tablas/índices esperados', () => {
    expect(SCHEMA_VERSION).toBe(4);
    expect(MIGRATIONS.map((migration) => migration.version)).toEqual([1, 2, 3, 4]);

    const db = openTestDatabase();
    try {
      const names = new Set(schemaNames(db));
      for (const table of [
        'app_settings',
        'workspaces',
        'notes',
        'placements',
        'attachments',
        'sketches',
        'geometry_elements',
        'edges',
        'suggestions',
        'note_tags',
        'notes_fts',
      ]) {
        expect(names.has(table)).toBe(true);
      }
      for (const index of [
        'idx_notes_workspace',
        'idx_placements_workspace',
        'idx_attachments_note',
        'idx_attachments_workspace',
        'idx_attachments_document_state',
        'idx_attachments_note_state_kind',
        'idx_elements_sketch',
        'idx_edges_workspace',
        'idx_edges_source',
        'idx_edges_target',
        'idx_suggestions_workspace',
        'idx_note_tags_lookup',
        'idx_note_tags_note',
      ]) {
        expect(names.has(index)).toBe(true);
      }
      expect(columnNames(db, 'notes')).toEqual([
        'id',
        'workspace_id',
        'body_format',
        'body',
        'preview',
        'revision',
        'created_at',
        'updated_at',
        'deleted_at',
      ]);
      expect(columnNames(db, 'note_tags')).toEqual(['workspace_id', 'note_id', 'tag_key', 'tag_label']);
      expect(userVersion(db)).toBe(SCHEMA_VERSION);
    } finally {
      db.close();
    }
  });

  test('la progresión v1 → v2 → v3 conserva datos y V2 no es idempotente', () => {
    const db = new Database(':memory:');
    try {
      db.exec(SCHEMA_V1_SQL);
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w', 'texto previo');
      db.prepare(
        'INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, local_uri, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run('a', 'w', 'n', 'image', 'foto', 'image/png', 'foto.png', DEFAULT_TIMESTAMP);
      expect(columnNames(db, 'attachments')).not.toContain('document_state');
      expect(schemaNames(db)).not.toContain('note_tags');

      db.exec(SCHEMA_V2_SQL);
      expect(columnNames(db, 'attachments')).toContain('document_state');
      expect(db.query('SELECT document_state FROM attachments WHERE id = ?').get('a')).toEqual({ document_state: 'pending' });
      expect(() => db.exec(SCHEMA_V2_SQL)).toThrow();

      db.exec(SCHEMA_V3_SQL);
      expect(schemaNames(db)).toContain('note_tags');
      expect(db.query('SELECT body FROM notes WHERE id = ?').get('n')).toEqual({ body: 'texto previo' });
      expect(db.query('SELECT document_state FROM attachments WHERE id = ?').get('a')).toEqual({ document_state: 'pending' });

      // V1, V3 y FTS usan IF NOT EXISTS; el guard user_version evita repetir V2.
      expect(() => db.exec(SCHEMA_V1_SQL)).not.toThrow();
      expect(() => db.exec(SCHEMA_V3_SQL)).not.toThrow();
      expect(() => db.exec(FTS_SQL)).not.toThrow();
      expect(() => db.exec(FTS_SQL)).not.toThrow();
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      expect(userVersion(db)).toBe(SCHEMA_VERSION);
    } finally {
      db.close();
    }
  });
});
