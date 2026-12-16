import { describe, expect, test } from 'bun:test';
import type { Database } from 'bun:sqlite';
import {
  buildAnyTermFtsQuery,
  buildFtsMatchQuery,
  buildLikePattern,
  tagRowsForBody,
} from '../../src/infrastructure/db/schema';
import {
  DEFAULT_TIMESTAMP,
  addNote,
  addTag,
  addWorkspace,
  columnNames,
  countRows,
  openTestDatabase,
  tableSql,
} from '../helpers/db';

function insertFts(db: Database, noteId: string, workspaceId: string, body: string): void {
  db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run(noteId, workspaceId, body);
}

function matchIds(db: Database, match: string): string[] {
  return (db.query('SELECT note_id FROM notes_fts WHERE notes_fts MATCH ? ORDER BY note_id').all(match) as { note_id: string }[])
    .map((row) => row.note_id);
}

describe('FTS5: configuración y semántica', () => {
  test('notes_fts es FTS5 con tokenize unicode61 remove_diacritics 2 y columnas UNINDEXED', () => {
    const db = openTestDatabase();
    try {
      const sql = tableSql(db, 'notes_fts');
      expect(sql).not.toBeNull();
      expect(sql).toContain('USING fts5');
      expect(sql).toMatch(/tokenize\s*=\s*'unicode61\s+remove_diacritics\s+2'/i);
      expect(sql).toContain('note_id UNINDEXED');
      expect(sql).toContain('workspace_id UNINDEXED');
      expect(columnNames(db, 'notes_fts')).toEqual(['note_id', 'workspace_id', 'body']);

      const names = (db.query("SELECT name FROM sqlite_master WHERE name LIKE 'notes_fts%' ORDER BY name").all() as { name: string }[])
        .map((row) => row.name);
      expect(names).toContain('notes_fts');
      expect(names).toContain('notes_fts_data');
      expect(names).toContain('notes_fts_idx');
    } finally {
      db.close();
    }
  });

  test('pliega diacríticos (también en MATCH directo), soporta unicode y prefijos', () => {
    const db = openTestDatabase();
    try {
      insertFts(db, 'n1', 'w', 'Diseño de topología y memoria');
      insertFts(db, 'n2', 'w', '計画 sobre árboles y ñandú');
      insertFts(db, 'n3', 'w', 'nota sin relación');

      expect(matchIds(db, 'diseno')).toEqual(['n1']);
      expect(matchIds(db, 'diseño')).toEqual(['n1']);
      expect(matchIds(db, 'topologia')).toEqual(['n1']);
      expect(matchIds(db, 'memoria')).toEqual(['n1']);
      expect(matchIds(db, '計画')).toEqual(['n2']);
      expect(matchIds(db, 'diseno memoria')).toEqual(['n1']);

      expect(matchIds(db, buildFtsMatchQuery('diseno')!)).toEqual(['n1']);
      expect(matchIds(db, buildFtsMatchQuery('DISEÑO')!)).toEqual(['n1']);
      expect(matchIds(db, buildFtsMatchQuery('topologia')!)).toEqual(['n1']);
      expect(matchIds(db, buildFtsMatchQuery('relación')!)).toEqual(['n3']);
      expect(matchIds(db, buildFtsMatchQuery('arboles ñandu')!)).toEqual(['n2']);
      expect(matchIds(db, buildFtsMatchQuery('mem')!)).toEqual(['n1']);
      expect(matchIds(db, buildFtsMatchQuery('memoria topologia')!)).toEqual(['n1']);
      expect(matchIds(db, buildFtsMatchQuery('memoria inexistente')!)).toEqual([]);
    } finally {
      db.close();
    }
  });

  test('las columnas UNINDEXED no participan en MATCH', () => {
    const db = openTestDatabase();
    try {
      insertFts(db, 'notauno', 'espacioalfa', 'contenido buscable');
      expect(matchIds(db, 'notauno')).toEqual([]);
      expect(matchIds(db, 'espacioalfa')).toEqual([]);
      expect(matchIds(db, 'buscable')).toEqual(['notauno']);
    } finally {
      db.close();
    }
  });

  test('la tabla FTS no impone unicidad por nota: el patrón delete+insert evita duplicados', () => {
    const db = openTestDatabase();
    try {
      insertFts(db, 'n1', 'w', 'memoria');
      insertFts(db, 'n1', 'w', 'memoria');
      expect(countRows(db, 'notes_fts', 'note_id = ?', 'n1')).toBe(2);
      expect(matchIds(db, buildFtsMatchQuery('memoria')!)).toEqual(['n1', 'n1']);

      // Igual que replaceNoteFts en database.ts.
      db.prepare('DELETE FROM notes_fts WHERE note_id = ?').run('n1');
      const searchable = 'memoria actualizada';
      if (searchable.trim()) insertFts(db, 'n1', 'w', searchable);
      expect(countRows(db, 'notes_fts', 'note_id = ?', 'n1')).toBe(1);
      expect(matchIds(db, buildFtsMatchQuery('actualizada')!)).toEqual(['n1']);
      expect(matchIds(db, buildFtsMatchQuery('memoria')!)).toEqual(['n1']);
    } finally {
      db.close();
    }
  });

  test('una nota eliminada deja de aparecer en la búsqueda FTS del grafo aunque su fila siga en notes_fts', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w', 'memoria viva');
      addNote(db, 'n2', 'w', 'memoria eliminada');
      insertFts(db, 'n1', 'w', 'memoria viva');
      insertFts(db, 'n2', 'w', 'memoria eliminada');
      db.prepare("UPDATE notes SET deleted_at = ? WHERE id = 'n2'").run(DEFAULT_TIMESTAMP);

      const match = buildFtsMatchQuery('memoria')!;
      const rows = db.query(
        `SELECT f.note_id FROM notes_fts f
         JOIN notes n ON n.id = f.note_id AND n.workspace_id = f.workspace_id
         WHERE notes_fts MATCH ? AND f.workspace_id = ? AND n.deleted_at IS NULL
         ORDER BY f.note_id`,
      ).all(match, 'w') as { note_id: string }[];
      expect(rows.map((row) => row.note_id)).toEqual(['n1']);
      // La fila huérfana sigue existiendo hasta que el repositorio la limpia.
      expect(countRows(db, 'notes_fts', 'note_id = ?', 'n2')).toBe(1);
    } finally {
      db.close();
    }
  });
});

describe('constructores de consultas', () => {
  test('buildFtsMatchQuery normaliza, deduplica y limita a 8 tokens', () => {
    expect(buildFtsMatchQuery('')).toBeNull();
    expect(buildFtsMatchQuery('   --- !!! ')).toBeNull();
    expect(buildFtsMatchQuery('  Diseño  diseño  TOPOLOGÍA ')).toBe('"diseno"* AND "topologia"*');
    expect(buildFtsMatchQuery('uno dos tres cuatro cinco seis siete ocho nueve diez')).toBe(
      '"uno"* AND "dos"* AND "tres"* AND "cuatro"* AND "cinco"* AND "seis"* AND "siete"* AND "ocho"*',
    );
  });

  test('buildFtsMatchQuery neutraliza operadores y filtros de columna', () => {
    const db = openTestDatabase();
    try {
      insertFts(db, 'n1', 'w', 'memoria diseños topologia');
      insertFts(db, 'n2', 'w', 'solo memoria');

      expect(() => db.query('SELECT note_id FROM notes_fts WHERE notes_fts MATCH ?').all('not a valid query !!!')).toThrow();

      const hostile = buildFtsMatchQuery('" OR 1=1 --')!;
      expect(matchIds(db, hostile)).toEqual([]);

      const columnFilter = buildFtsMatchQuery('body:memoria')!;
      expect(columnFilter).toBe('"body"* AND "memoria"*');
      expect(matchIds(db, columnFilter)).toEqual([]);

      expect(buildFtsMatchQuery('memoria OR diseños')).toBe('"memoria"* AND "or"* AND "disenos"*');
      expect(matchIds(db, buildFtsMatchQuery('memoria OR diseños')!)).toEqual([]);
      expect(matchIds(db, buildFtsMatchQuery('memoria diseños')!)).toEqual(['n1']);
    } finally {
      db.close();
    }
  });

  test('buildAnyTermFtsQuery normaliza, deduplica y limita a 12 términos', () => {
    expect(buildAnyTermFtsQuery([])).toBeNull();
    expect(buildAnyTermFtsQuery(['---', ' ', ''])).toBeNull();
    expect(buildAnyTermFtsQuery(['Memoria', 'memoria', 'diseño!', 'topología', ''])).toBe(
      '"memoria" OR "diseno" OR "topologia"',
    );
    const terms = Array.from({ length: 15 }, (_, index) => `Término${index + 1}`);
    const query = buildAnyTermFtsQuery(terms)!;
    const parts = query.split(' OR ');
    expect(parts).toHaveLength(12);
    expect(parts[0]).toBe('"termino1"');
    expect(parts[11]).toBe('"termino12"');
  });

  test('buildLikePattern escapa comodines y lower(n.body) LIKE ... ESCAPE funciona literal', () => {
    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w', '100% listo');
      addNote(db, 'n2', 'w', '100X listo');
      addNote(db, 'n3', 'w', '100_ listo');
      addNote(db, 'n4', 'w', '100! listo');
      addNote(db, 'n5', 'w', 'OTRA COSA');
      addNote(db, 'n6', 'w', 'contenido 100% real');

      const like = (query: string) =>
        (db.query("SELECT id FROM notes WHERE lower(body) LIKE ? ESCAPE '!' ORDER BY id").all(buildLikePattern(query)) as { id: string }[])
          .map((row) => row.id);

      expect(buildLikePattern('100%')).toBe('%100!%%');
      expect(buildLikePattern('100_')).toBe('%100!_%');
      expect(buildLikePattern('100!')).toBe('%100!!%');
      expect(buildLikePattern('LISTO')).toBe('%listo%');

      expect(like('100%')).toEqual(['n1', 'n6']);
      expect(like('100X')).toEqual(['n2']);
      expect(like('100_')).toEqual(['n3']);
      expect(like('100!')).toEqual(['n4']);
      expect(like('listo')).toEqual(['n1', 'n2', 'n3', 'n4']);
      expect(like('otra cosa')).toEqual(['n5']);
    } finally {
      db.close();
    }
  });

  test('tagRowsForBody normaliza etiquetas y omite código, URLs y encabezados', () => {
    const body = '# Título\n\n#Árbol #diseño_2 #diseño-2 #計画\n`#codigo` https://a.com/#url [[#referencia]]\n~~~\n#bloque\n~~~';
    const rows = tagRowsForBody(body);
    expect(rows).toEqual([
      { key: '#arbol', label: '#Árbol' },
      { key: '#diseno_2', label: '#diseño_2' },
      { key: '#diseno-2', label: '#diseño-2' },
      { key: '#計画', label: '#計画' },
      { key: '#referencia', label: '#referencia' },
    ]);

    const db = openTestDatabase();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w', body);
      for (const row of rows) addTag(db, 'w', 'n', row.key, row.label);
      const stored = db.query('SELECT tag_key, tag_label FROM note_tags WHERE note_id = ? ORDER BY tag_key').all('n');
      expect(stored).toHaveLength(5);
    } finally {
      db.close();
    }
  });
});
