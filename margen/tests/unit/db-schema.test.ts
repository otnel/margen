import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import {
  FTS_SQL,
  GRAPH_NOTE_SELECT,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_VERSION,
  buildAnyTermFtsQuery,
  buildFtsMatchQuery,
  buildLikePattern,
  ftsGraphSearchQuery,
  graphScopeParams,
  likeGraphSearchQuery,
  tagGraphSearchQuery,
  tagRowsForBody,
} from '../../src/infrastructure/db/schema';

function migrated(): Database {
  const db = new Database(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_V1_SQL);
  db.exec(SCHEMA_V2_SQL);
  db.exec(SCHEMA_V3_SQL);
  return db;
}

function addWorkspace(db: Database, id: string) {
  db.prepare('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, id, '2024-01-01', '2024-01-01');
}

function addNote(db: Database, id: string, workspaceId: string, body = '', createdAt = '2024-01-01', updatedAt = createdAt) {
  db.prepare(
    'INSERT INTO notes (id, workspace_id, body_format, body, preview, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
  ).run(id, workspaceId, 'markdown', body, '', createdAt, updatedAt);
  db.prepare(
    'INSERT INTO placements (note_id, workspace_id, x, y, width, height, updated_at) VALUES (?, ?, 0, 0, 208, 104, ?)',
  ).run(id, workspaceId, createdAt);
}

function addAttachment(
  db: Database,
  id: string,
  workspaceId: string,
  noteId: string,
  kind: 'image' | 'file' | 'sketch',
  createdAt: string,
  state: 'pending' | 'active' | 'detached' = 'active',
  localUri = `${id}.bin`,
) {
  db.prepare(
    `INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, size, sha256, local_uri, alt_text, created_at, document_state)
     VALUES (?, ?, ?, ?, ?, 'application/octet-stream', 1, '', ?, '', ?, ?)`,
  ).run(id, workspaceId, noteId, kind, id, localUri, createdAt, state);
}

function addSketch(db: Database, attachmentId: string, updatedAt: string) {
  db.prepare(
    'INSERT INTO sketches (attachment_id, format_version, source_uri, preview_uri, width, height, updated_at) VALUES (?, 1, ?, NULL, 100, 100, ?)',
  ).run(attachmentId, `${attachmentId}.json`, updatedAt);
}

function addTag(db: Database, workspaceId: string, noteId: string, key: string, label: string) {
  db.prepare('INSERT INTO note_tags (workspace_id, note_id, tag_key, tag_label) VALUES (?, ?, ?, ?)').run(workspaceId, noteId, key, label);
}

describe('esquema v3', () => {
  test('migración incremental, idempotente y con índices esperados', () => {
    expect(SCHEMA_VERSION).toBe(3);
    const db = new Database(':memory:');
    try {
      db.exec(SCHEMA_V1_SQL);
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w', 'texto');
      db.prepare(
        'INSERT INTO attachments (id, workspace_id, note_id, kind, name, mime, local_uri, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run('a', 'w', 'n', 'image', 'foto', 'image/png', 'a.png', '2024-01-01');

      db.exec(SCHEMA_V2_SQL);
      expect(db.query('SELECT document_state FROM attachments WHERE id = ?').get('a')).toEqual({ document_state: 'pending' });
      db.exec(SCHEMA_V3_SQL);
      expect(() => db.exec(SCHEMA_V3_SQL)).not.toThrow();

      // Los datos previos se conservan intactos.
      expect(db.query('SELECT body FROM notes WHERE id = ?').get('n')).toEqual({ body: 'texto' });
      expect(db.query('SELECT document_state FROM attachments WHERE id = ?').get('a')).toEqual({ document_state: 'pending' });

      const names = (db.query("SELECT name FROM sqlite_master WHERE name IN ('note_tags','idx_note_tags_lookup','idx_note_tags_note','idx_attachments_note_state_kind')").all() as { name: string }[])
        .map((row) => row.name);
      expect(names.sort()).toEqual(['idx_attachments_note_state_kind', 'idx_note_tags_lookup', 'idx_note_tags_note', 'note_tags']);

      const columns = (db.query("PRAGMA table_info('note_tags')").all() as { name: string; pk: number }[])
        .filter((row) => row.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((row) => row.name);
      expect(columns).toEqual(['workspace_id', 'note_id', 'tag_key']);
    } finally {
      db.close();
    }
  });

  test('note_tags aplica clave primaria y aísla espacios', () => {
    const db = migrated();
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w1');
      addNote(db, 'n3', 'w2');
      addTag(db, 'w1', 'n1', '#viaje', '#Viaje');
      expect(() => addTag(db, 'w1', 'n1', '#viaje', '#viaje')).toThrow();
      addTag(db, 'w1', 'n1', '#otro', '#otro');
      addTag(db, 'w1', 'n2', '#viaje', '#Viaje');
      addTag(db, 'w2', 'n3', '#viaje', '#Viaje');

      const count = db.query("SELECT COUNT(*) AS c FROM note_tags WHERE workspace_id = ? AND tag_key = '#viaje'").get('w1') as { c: number };
      expect(count.c).toBe(2);
    } finally {
      db.close();
    }
  });
});

describe('integridad referencial y cascadas', () => {
  test('borrar una nota elimina colocación, adjuntos, bocetos, geometría, etiquetas, conexiones y sugerencias', () => {
    const db = migrated();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w');
      addNote(db, 'n2', 'w');
      addAttachment(db, 'a1', 'w', 'n1', 'image', '2024-01-01', 'active');
      addAttachment(db, 's1', 'w', 'n1', 'sketch', '2024-01-02', 'active');
      addSketch(db, 's1', '2024-01-03');
      db.prepare(
        "INSERT INTO geometry_elements (id, sketch_id, type, params_json, z, revision, created_at, updated_at) VALUES ('e1', 's1', 'circle', '{}', 0, 1, '', '')",
      ).run();
      addTag(db, 'w', 'n1', '#viaje', '#Viaje');
      db.prepare(
        "INSERT INTO edges (id, workspace_id, source_id, target_id, type, directed, provenance, dedup_key, created_at) VALUES ('ed1', 'w', 'n1', 'n2', 'relacionada', 0, 'manual', 'u:n1:n2', '')",
      ).run();
      db.prepare(
        "INSERT INTO suggestions (id, workspace_id, source_id, target_id, type, directed, reason, engine, source_revision, target_revision, status, created_at, updated_at) VALUES ('sg1', 'w', 'n1', 'n2', 'relacionada', 0, 'r', 'local', 1, 1, 'pending', '', '')",
      ).run();

      db.prepare('DELETE FROM notes WHERE id = ?').run('n1');

      expect(db.query('SELECT COUNT(*) AS c FROM notes WHERE id = ?').get('n1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM placements WHERE note_id = ?').get('n1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM attachments WHERE note_id = ?').get('n1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM sketches WHERE attachment_id = ?').get('s1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM geometry_elements WHERE sketch_id = ?').get('s1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM note_tags WHERE note_id = ?').get('n1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM edges WHERE id = ?').get('ed1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM suggestions WHERE id = ?').get('sg1')).toEqual({ c: 0 });
      expect(db.query('SELECT COUNT(*) AS c FROM notes WHERE id = ?').get('n2')).toEqual({ c: 1 });
    } finally {
      db.close();
    }
  });

  test('borrar un espacio elimina todos sus datos y deja intactos los demás', () => {
    const db = migrated();
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w2');
      addAttachment(db, 'a1', 'w1', 'n1', 'image', '2024-01-01');
      addAttachment(db, 'a2', 'w2', 'n2', 'image', '2024-01-01');
      addTag(db, 'w1', 'n1', '#viaje', '#Viaje');
      addTag(db, 'w2', 'n2', '#viaje', '#Viaje');

      db.prepare('DELETE FROM workspaces WHERE id = ?').run('w1');

      for (const table of ['notes', 'placements', 'attachments', 'note_tags']) {
        expect(db.query(`SELECT COUNT(*) AS c FROM ${table} WHERE workspace_id = ?`).get('w1')).toEqual({ c: 0 });
      }
      expect(db.query('SELECT COUNT(*) AS c FROM notes WHERE workspace_id = ?').get('w2')).toEqual({ c: 1 });
      expect(db.query('SELECT COUNT(*) AS c FROM attachments WHERE workspace_id = ?').get('w2')).toEqual({ c: 1 });
      expect(db.query('SELECT COUNT(*) AS c FROM note_tags WHERE workspace_id = ?').get('w2')).toEqual({ c: 1 });
    } finally {
      db.close();
    }
  });
});

describe('etiquetas y consultas puras', () => {
  test('tagRowsForBody ignora encabezados, código, URLs y etiquetas dentro de enlaces', () => {
    const body = '# Encabezado\n\n#Árbol #arbol **#diseño-2** #計画 #otro\n' +
      'https://a.com/#oculta [#link](https://b.com) `#prueba`\n~~~\n#ignora\n~~~';
    const rows = tagRowsForBody(body);
    expect(rows.map((row) => row.key)).toEqual(['#arbol', '#diseno-2', '#計画', '#otro']);
    expect(rows[0].label).toBe('#arbol');
  });

  test('buildFtsMatchQuery entrecomilla tokens y neutraliza operadores', () => {
    expect(buildFtsMatchQuery('  --- !! ')).toBeNull();
    expect(buildFtsMatchQuery('#diseño')).toBe('"diseno"*');
    expect(buildFtsMatchQuery('foo"bar OR baz*')).toBe('"foo"* AND "bar"* AND "or"* AND "baz"*');
    expect(buildAnyTermFtsQuery(['memoria', 'Memoria', 'diseño', '---'])).toBe('"memoria" OR "diseno"');
    expect(buildLikePattern('100%_!')).toBe('%100!%!_!!%');
  });

  test('FTS5 acepta las consultas construidas y no se rompe con comillas u operadores', () => {
    const db = new Database(':memory:');
    try {
      db.exec(FTS_SQL);
      db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run('n1', 'w', 'diseño memoria topologia');
      db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run('n2', 'w', 'otra nota sin relacion');

      const match = buildFtsMatchQuery('topología');
      expect(match).not.toBeNull();
      const rows = db.query('SELECT note_id FROM notes_fts WHERE notes_fts MATCH ?').all(match!) as { note_id: string }[];
      expect(rows).toEqual([{ note_id: 'n1' }]);

      const hostile = buildFtsMatchQuery('" OR 1=1 --')!;
      expect(() => db.query('SELECT note_id FROM notes_fts WHERE notes_fts MATCH ?').all(hostile)).not.toThrow();
      expect(db.query('SELECT note_id FROM notes_fts WHERE notes_fts MATCH ?').all(hostile)).toEqual([]);
    } finally {
      db.close();
    }
  });

  test('las búsquedas por etiqueta, FTS y LIKE aíslan el espacio y excluyen notas eliminadas', () => {
    const db = migrated();
    try {
      db.exec(FTS_SQL);
      addWorkspace(db, 'wA');
      addWorkspace(db, 'wB');
      addNote(db, 'n1', 'wA', '#Viaje\n\nmemoria compartida', '2024-01-02');
      addNote(db, 'n2', 'wA', '#viaje\n\nmemoria topologia', '2024-01-03');
      addNote(db, 'n3', 'wB', '#viaje\n\nmemoria compartida', '2024-01-04');
      addNote(db, 'n4', 'wA', '#viaje\n\nmemoria eliminada', '2024-01-05');
      db.prepare("UPDATE notes SET deleted_at = '2024-01-06' WHERE id = 'n4'").run();

      const ftsInsert = db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)');
      for (const [id, workspaceId, body] of [
        ['n1', 'wA', '#Viaje\n\nmemoria compartida'],
        ['n2', 'wA', '#viaje\n\nmemoria topologia'],
        ['n3', 'wB', '#viaje\n\nmemoria compartida'],
        ['n4', 'wA', '#viaje\n\nmemoria eliminada'],
      ]) {
        ftsInsert.run(id, workspaceId, body);
        for (const tag of tagRowsForBody(body)) addTag(db, workspaceId, id, tag.key, tag.label);
      }

      const tagRows = db.query(tagGraphSearchQuery()).all(
        ...graphScopeParams('wA'), 'wA', '#viaje', 'wA', 2, 0,
      ) as { id: string }[];
      expect(tagRows.map((row) => row.id)).toEqual(['n2', 'n1']);

      const tagPage = db.query(tagGraphSearchQuery()).all(
        ...graphScopeParams('wA'), 'wA', '#viaje', 'wA', 1, 1,
      ) as { id: string }[];
      expect(tagPage.map((row) => row.id)).toEqual(['n1']);

      const match = buildFtsMatchQuery('memoria')!;
      const ftsRows = db.query(ftsGraphSearchQuery()).all(
        ...graphScopeParams('wA'), match, 'wA', 'wA', 10, 0,
      ) as { id: string }[];
      expect(ftsRows.map((row) => row.id).sort()).toEqual(['n1', 'n2']);

      const likeRows = db.query(likeGraphSearchQuery()).all(
        ...graphScopeParams('wA'), 'wA', buildLikePattern('memoria'), 10, 0,
      ) as { id: string }[];
      expect(likeRows.map((row) => row.id).sort()).toEqual(['n1', 'n2']);
    } finally {
      db.close();
    }
  });

  test('la consulta del grafo agrega adjuntos sin subconsultas correlacionadas y respeta el espacio', () => {
    const db = migrated();
    try {
      addWorkspace(db, 'wA');
      addWorkspace(db, 'wB');
      addNote(db, 'n1', 'wA', 'uno', '2024-01-01');
      addNote(db, 'n2', 'wA', 'dos', '2024-01-02');
      addNote(db, 'n3', 'wB', 'tres', '2024-01-03');

      addAttachment(db, 'a-img-late', 'wA', 'n1', 'image', '2024-01-05', 'active', 'late.png');
      addAttachment(db, 'a-img-detached', 'wA', 'n1', 'image', '2024-01-01', 'detached', 'detached.png');
      addAttachment(db, 'a-img-early', 'wA', 'n1', 'image', '2024-01-03', 'active', 'early.png');
      addAttachment(db, 'a-file', 'wA', 'n1', 'file', '2024-01-04', 'pending', 'file.bin');
      addAttachment(db, 'a-sketch', 'wA', 'n1', 'sketch', '2024-01-06', 'active', 'sketch.json');
      addSketch(db, 'a-sketch', '2024-01-07');
      addAttachment(db, 'b-img', 'wB', 'n3', 'image', '2024-01-01', 'active', 'b.png');

      const rows = db.query(
        `${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL ORDER BY n.created_at ASC`,
      ).all(...graphScopeParams('wA'), 'wA') as Record<string, unknown>[];

      expect(rows.map((row) => row.id)).toEqual(['n1', 'n2']);
      const n1 = rows[0];
      expect(n1.attachment_count).toBe(4); // tres activos/pendientes + el boceto (el detached no cuenta)
      expect(n1.image_uri).toBe('early.png');
      expect(n1.sketch_count).toBe(1);
      expect(n1.sketch_attachment_id).toBe('a-sketch');
      expect(n1.sketch_updated_at).toBe('2024-01-07');

      const n2 = rows[1];
      expect(n2.attachment_count).toBe(0);
      expect(n2.image_uri).toBeNull();
      expect(n2.sketch_count).toBe(0);
      expect(n2.sketch_attachment_id).toBeNull();
      expect(n2.sketch_updated_at).toBeNull();
    } finally {
      db.close();
    }
  });
});
