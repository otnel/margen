import { describe, expect, mock, spyOn, test } from 'bun:test';
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import { normalizeTagPrefix, tagPrefixUpperBound } from '../../src/infrastructure/db/schema';
import {
  DEFAULT_TIMESTAMP,
  addNote,
  addTag,
  addWorkspace,
  openTestDatabase,
} from '../helpers/db';

type BindValue = string | number | null;

interface FakeDb {
  getAllAsync<T>(sql: string, params?: BindValue[]): Promise<T[]>;
  getEachAsync<T>(sql: string, params?: BindValue[]): AsyncGenerator<T>;
}

let activeDb: FakeDb | null = null;
let ftsAvailable = false;
let noteTagsReady = false;

function wrapDb(sqlite: Database): FakeDb {
  return {
    async getAllAsync<T>(sql: string, params: BindValue[] = []) {
      return sqlite.query(sql).all(...params) as T[];
    },
    async *getEachAsync<T>(sql: string, params: BindValue[] = []) {
      for (const row of sqlite.query(sql).iterate(...params)) yield row as T;
    },
  };
}

// `search.ts` depende de expo-sqlite a través de `../database`; se sustituye por
// un adaptador en memoria sobre bun:sqlite para probar las consultas reales.
const databaseModule = path.resolve(import.meta.dir, '../../src/infrastructure/db/database.ts');
mock.module(databaseModule, () => ({
  getDb: () => {
    if (!activeDb) throw new Error('El almacenamiento local aún no está listo.');
    return activeDb;
  },
  isFtsAvailable: () => ftsAvailable,
  isNoteTagsReady: () => noteTagsReady,
}));

const { listTagCandidates, listWritingCandidates, searchNotes } = await import(
  '../../src/infrastructure/db/repositories/search'
);

function useDb(options: { fts?: boolean; tags?: boolean } = {}): Database {
  const db = openTestDatabase();
  activeDb = wrapDb(db);
  ftsAvailable = options.fts ?? false;
  noteTagsReady = options.tags ?? false;
  return db;
}

function releaseDb(db: Database): void {
  activeDb = null;
  ftsAvailable = false;
  noteTagsReady = false;
  db.close();
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of iterable) items.push(item);
  return items;
}

/** Clave con un carácter BMP alto (no carácter Unicode) para probar el límite del rango. */
const HIGH_TAG = '#a' + String.fromCharCode(0xffff);

describe('normalización de prefijos de etiqueta (casos límite)', () => {
  test('colapsa hashes, espacios, mayúsculas y diacríticos sin interpretar comodines', () => {
    expect(normalizeTagPrefix('')).toBe('#');
    expect(normalizeTagPrefix('   ')).toBe('#');
    expect(normalizeTagPrefix('#')).toBe('#');
    expect(normalizeTagPrefix('###')).toBe('#');
    expect(normalizeTagPrefix('  ##TAREA  ')).toBe('#tarea');
    expect(normalizeTagPrefix('#A' + String.fromCharCode(0x301) + 'RBOL')).toBe('#arbol');
    expect(normalizeTagPrefix('Árbol')).toBe('#arbol');
    expect(normalizeTagPrefix('#diseño-2')).toBe('#diseno-2');
    expect(normalizeTagPrefix('#%_!')).toBe('#%_!');
    expect(normalizeTagPrefix('## #')).toBe('# #');
  });

  test('el límite superior del rango queda por encima de cualquier sufijo del prefijo', () => {
    const bound = tagPrefixUpperBound('#ta');
    expect(bound.startsWith('#ta')).toBe(true);
    expect(bound > '#taz').toBe(true);
    expect(bound > '#ta-999').toBe(true);
    expect('#ta' < bound).toBe(true);
    expect('#tb' > bound).toBe(true);
  });
});

describe('listTagCandidates (repositorio)', () => {
  test('normaliza el prefijo, cuenta solo notas activas y ordena por frecuencia', async () => {
    const db = useDb({ tags: true });
    try {
      addWorkspace(db, 'w1');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w1');
      addNote(db, 'n2', 'w1');
      addNote(db, 'n3', 'w1', '', { deletedAt: DEFAULT_TIMESTAMP });
      addNote(db, 'n4', 'w2');
      addTag(db, 'w1', 'n1', '#arbol', '#Árbol');
      addTag(db, 'w1', 'n1', '#tarea', '#Tarea');
      addTag(db, 'w1', 'n2', '#tarea', '#Tarea');
      addTag(db, 'w1', 'n2', '#ta', '#TA');
      addTag(db, 'w1', 'n3', '#tarea', '#Tarea');
      addTag(db, 'w2', 'n4', '#tarea', '#Tarea');

      expect(await listTagCandidates('w1', '#TA')).toEqual([
        { tag: '#Tarea', count: 2 },
        { tag: '#TA', count: 1 },
      ]);
      expect(await listTagCandidates('w1', 'tarea')).toEqual([{ tag: '#Tarea', count: 2 }]);
      expect(await listTagCandidates('w1', '  #árbol  ')).toEqual([{ tag: '#Árbol', count: 1 }]);
      expect(await listTagCandidates('w1', '#A' + String.fromCharCode(0x301) + 'RB')).toEqual([{ tag: '#Árbol', count: 1 }]);
      expect(await listTagCandidates('w1', '')).toEqual([
        { tag: '#Tarea', count: 2 },
        { tag: '#Árbol', count: 1 },
        { tag: '#TA', count: 1 },
      ]);
      expect(await listTagCandidates('w1', '##')).toEqual([
        { tag: '#Tarea', count: 2 },
        { tag: '#Árbol', count: 1 },
        { tag: '#TA', count: 1 },
      ]);
      expect(await listTagCandidates('w1', '#%')).toEqual([]);
      expect(await listTagCandidates('w1', '#_')).toEqual([]);
      expect(await listTagCandidates('w2', '#ta')).toEqual([{ tag: '#Tarea', count: 1 }]);
    } finally {
      releaseDb(db);
    }
  });

  test('el rango incluye caracteres altos del prefijo y excluye el prefijo siguiente', async () => {
    const db = useDb();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w');
      addTag(db, 'w', 'n', '#a', '#a');
      addTag(db, 'w', 'n', HIGH_TAG, HIGH_TAG);
      addTag(db, 'w', 'n', '#aa', '#aa');
      addTag(db, 'w', 'n', '#b', '#b');

      expect(await listTagCandidates('w', '#a')).toEqual([
        { tag: '#a', count: 1 },
        { tag: '#aa', count: 1 },
        { tag: HIGH_TAG, count: 1 },
      ]);
    } finally {
      releaseDb(db);
    }
  });

  test('acota el límite entre 0 y 50 y usa 10 con valores no finitos', async () => {
    const db = useDb();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n', 'w');
      for (let index = 0; index < 60; index += 1) {
        addTag(db, 'w', 'n', `#tag${String(index).padStart(2, '0')}`, `#Tag${index}`);
      }

      expect(await listTagCandidates('w', '', 0)).toEqual([]);
      expect(await listTagCandidates('w', '', -4)).toEqual([]);
      expect(await listTagCandidates('w', '', 2.9)).toHaveLength(2);
      expect(await listTagCandidates('w', '', Number.NaN)).toHaveLength(10);
      expect(await listTagCandidates('w', '', Number.POSITIVE_INFINITY)).toHaveLength(10);
      expect(await listTagCandidates('w', '', 100)).toHaveLength(50);
      expect(await listTagCandidates('w', '', 50)).toHaveLength(50);
    } finally {
      releaseDb(db);
    }
  });

  test('un límite cero no consulta la base', async () => {
    activeDb = null;
    expect(await listTagCandidates('w', '#x', 0)).toEqual([]);
  });
});

describe('listWritingCandidates (repositorio)', () => {
  test('aísla espacios, excluye la nota actual y las borradas, ordena y pagina', async () => {
    const db = useDb();
    try {
      addWorkspace(db, 'w');
      addWorkspace(db, 'w2');
      addNote(db, 'a', 'w', 'A', { updatedAt: '2024-01-02' });
      addNote(db, 'b', 'w', 'B', { updatedAt: '2024-01-03' });
      addNote(db, 'c', 'w', 'C', { updatedAt: '2024-01-02' });
      addNote(db, 'd', 'w', 'D', { updatedAt: '2024-01-04', deletedAt: DEFAULT_TIMESTAMP });
      addNote(db, 'e', 'w2', 'E', { updatedAt: '2024-01-05' });

      expect(await collect(listWritingCandidates('w', 'x'))).toEqual([
        { id: 'b', body: 'B' },
        { id: 'a', body: 'A' },
        { id: 'c', body: 'C' },
      ]);
      expect(await collect(listWritingCandidates('w', 'a'))).toEqual([
        { id: 'b', body: 'B' },
        { id: 'c', body: 'C' },
      ]);
      expect(await collect(listWritingCandidates('w', 'x', 1))).toEqual([{ id: 'b', body: 'B' }]);
      expect(await collect(listWritingCandidates('w', 'x', 2.9))).toEqual([
        { id: 'b', body: 'B' },
        { id: 'a', body: 'A' },
      ]);
      expect(await collect(listWritingCandidates('w', 'x', 0))).toEqual([]);
      expect(await collect(listWritingCandidates('w', 'x', -3))).toEqual([]);
      expect(await collect(listWritingCandidates('w', 'x', Number.NaN))).toHaveLength(3);
      expect(await collect(listWritingCandidates('w', 'x', Number.POSITIVE_INFINITY))).toHaveLength(3);
    } finally {
      releaseDb(db);
    }
  });

  test('limita sin tocar la base y respeta el corte anticipado del consumidor', async () => {
    activeDb = null;
    expect(await collect(listWritingCandidates('w', 'x', 0))).toEqual([]);
    expect(await collect(listWritingCandidates('w', 'x', -1))).toEqual([]);

    const db = useDb();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'a', 'w', 'A', { updatedAt: '2024-01-02' });
      addNote(db, 'b', 'w', 'B', { updatedAt: '2024-01-01' });
      const iterator = listWritingCandidates('w', 'x')[Symbol.asyncIterator]();
      expect((await iterator.next()).value).toEqual({ id: 'a', body: 'A' });
      await iterator.return?.();
    } finally {
      releaseDb(db);
    }
  });
});

describe('searchNotes: respaldo LIKE', () => {
  test('coincide sin distinguir mayúsculas ASCII, respeta comodines y pagina', async () => {
    const db = useDb({ fts: false, tags: false });
    try {
      addWorkspace(db, 'w');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w', 'Memoria de topologia', { updatedAt: '2024-01-01' });
      addNote(db, 'n2', 'w', 'memoria breve', { updatedAt: '2024-01-03' });
      addNote(db, 'n3', 'w', 'Sin relación', { updatedAt: '2024-01-02' });
      addNote(db, 'n4', 'w', '100% listo', { updatedAt: '2024-01-04' });
      addNote(db, 'n5', 'w', '100X listo', { updatedAt: '2024-01-05' });
      addNote(db, 'n6', 'w', '100_ listo', { updatedAt: '2024-01-06' });
      addNote(db, 'n7', 'w', '100! listo', { updatedAt: '2024-01-07' });
      addNote(db, 'n8', 'w', 'memoria borrada', { updatedAt: '2024-01-08', deletedAt: DEFAULT_TIMESTAMP });
      addNote(db, 'n9', 'w2', 'memoria otro', { updatedAt: '2024-01-09' });
      addNote(db, 'n10', 'w', 'árbol', { updatedAt: '2024-01-10' });

      const first = await searchNotes('w', 'MEMORIA', 1, 0);
      expect(first.items.map((note) => note.id)).toEqual(['n2']);
      expect(first.hasMore).toBe(true);
      const second = await searchNotes('w', 'memoria', 1, 1);
      expect(second.items.map((note) => note.id)).toEqual(['n1']);
      expect(second.hasMore).toBe(false);
      const beyond = await searchNotes('w', 'memoria', 1, 2);
      expect(beyond.items).toEqual([]);
      expect(beyond.hasMore).toBe(false);

      expect((await searchNotes('w', '100%')).items.map((note) => note.id)).toEqual(['n4']);
      expect((await searchNotes('w', '100_')).items.map((note) => note.id)).toEqual(['n6']);
      expect((await searchNotes('w', '100!')).items.map((note) => note.id)).toEqual(['n7']);
      expect((await searchNotes('w', 'listo', 10)).items.map((note) => note.id)).toEqual([
        'n7',
        'n6',
        'n5',
        'n4',
      ]);
      expect((await searchNotes('w', 'ÁRBOL')).items.map((note) => note.id)).toEqual(['n10']);
      expect((await searchNotes('w', '   ')).items).toEqual([]);
    } finally {
      releaseDb(db);
    }
  });

  test('desempata por id, normaliza límite/desplazamiento y no deja que notas sin colocación consuman la página', async () => {
    const db = useDb();
    try {
      addWorkspace(db, 'w');
      addNote(db, 'b', 'w', 'página', { updatedAt: '2024-01-02' });
      addNote(db, 'a', 'w', 'página', { updatedAt: '2024-01-02' });
      addNote(db, 'orphan', 'w', 'página', { updatedAt: '2024-02-01' });
      db.prepare('DELETE FROM placements WHERE note_id = ?').run('orphan');

      const page = await searchNotes('w', 'página', 1, 0);
      expect(page.items.map((note) => note.id)).toEqual(['a']);
      expect(page.hasMore).toBe(true);
      expect(page.items[0].placement).toMatchObject({ noteId: 'a', workspaceId: 'w' });

      const all = await searchNotes('w', 'página', Number.NaN, Number.NaN);
      expect(all.items.map((note) => note.id)).toEqual(['a', 'b']);
      expect(all.hasMore).toBe(false);
      const clamped = await searchNotes('w', 'página', 0, 0);
      expect(clamped.items.map((note) => note.id)).toEqual(['a']);
      expect(clamped.hasMore).toBe(true);
    } finally {
      releaseDb(db);
    }
  });
});

describe('searchNotes: FTS y etiquetas', () => {
  test('con FTS disponible pliega diacríticos y busca por prefijo', async () => {
    const db = useDb({ fts: true });
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w', 'Diseño de topología');
      addNote(db, 'n2', 'w', 'Otra nota');
      db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run(
        'n1',
        'w',
        'Diseño de topología',
      );
      db.prepare('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)').run(
        'n2',
        'w',
        'Otra nota',
      );

      const page = await searchNotes('w', 'diseno');
      expect(page.items.map((note) => note.id)).toEqual(['n1']);
      expect(page.hasMore).toBe(false);
    } finally {
      releaseDb(db);
    }
  });

  test('si FTS falla, cae al respaldo LIKE', async () => {
    const db = useDb({ fts: true });
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w', 'memoria viva');
      db.exec('DROP TABLE notes_fts');

      const page = await searchNotes('w', 'memoria');
      expect(page.items.map((note) => note.id)).toEqual(['n1']);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      releaseDb(db);
    }
  });

  test('con note_tags listo busca por clave normalizada y excluye borradas', async () => {
    const db = useDb({ tags: true });
    try {
      addWorkspace(db, 'w');
      addNote(db, 'n1', 'w', '#Diseño\nHola', { updatedAt: '2024-01-01' });
      addNote(db, 'n2', 'w', '#diseño\nMás', { updatedAt: '2024-01-02' });
      addNote(db, 'n3', 'w', '#diseño\nBorrada', { updatedAt: '2024-01-03', deletedAt: DEFAULT_TIMESTAMP });
      addTag(db, 'w', 'n1', '#diseno', '#Diseño');
      addTag(db, 'w', 'n2', '#diseno', '#diseño');
      addTag(db, 'w', 'n3', '#diseno', '#diseño');

      const page = await searchNotes('w', '#DISEÑO', 10, 0);
      expect(page.items.map((note) => note.id)).toEqual(['n2', 'n1']);
      expect(page.hasMore).toBe(false);
    } finally {
      releaseDb(db);
    }
  });

  test('sin note_tags listo usa el recorrido heredado sobre el cuerpo', async () => {
    const db = useDb({ tags: false });
    try {
      addWorkspace(db, 'w');
      addWorkspace(db, 'w2');
      addNote(db, 'n1', 'w', '#Viaje\n\nTexto', { updatedAt: '2024-01-01' });
      addNote(db, 'n2', 'w', 'Nota #viaje y #otro', { updatedAt: '2024-01-02' });
      addNote(db, 'n3', 'w', '`#viaje` en código', { updatedAt: '2024-01-03' });
      addNote(db, 'n4', 'w', '#viaje\n\nBorrada', { updatedAt: '2024-01-04', deletedAt: DEFAULT_TIMESTAMP });
      addNote(db, 'n5', 'w2', '#viaje\n\nOtro espacio', { updatedAt: '2024-01-05' });

      const first = await searchNotes('w', '#viaje', 1, 0);
      expect(first.items.map((note) => note.id)).toEqual(['n2']);
      expect(first.hasMore).toBe(true);
      const second = await searchNotes('w', '#viaje', 1, 1);
      expect(second.items.map((note) => note.id)).toEqual(['n1']);
      expect(second.hasMore).toBe(false);
    } finally {
      releaseDb(db);
    }
  });
});
