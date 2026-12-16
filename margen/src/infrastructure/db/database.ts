import * as SQLite from 'expo-sqlite';
import { stripMediaTokens } from '@/domain/mediaTokens';
import {
  FTS_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_VERSION,
  tagRowsForBody,
} from './schema';

let db: SQLite.SQLiteDatabase | null = null;
let writeDb: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let ftsTableAvailable = false;
let ftsReady = false;
let noteTagsReady = false;

/** Cola que serializa todas las escrituras en la conexión dedicada. */
let writeQueue: Promise<unknown> = Promise.resolve();

const NOTE_TAGS_MARKER = 'schema_v3_note_tags';
const FTS_MARKER = 'schema_v3_fts';

async function configureConnection(database: SQLite.SQLiteDatabase): Promise<void> {
  await database.execAsync('PRAGMA journal_mode = WAL;');
  await database.execAsync('PRAGMA foreign_keys = ON;');
  await database.execAsync('PRAGMA busy_timeout = 4000;');
}

async function beginTransaction<T>(conn: SQLite.SQLiteDatabase, task: (txn: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  await conn.execAsync('BEGIN IMMEDIATE');
  try {
    const result = await task(conn);
    await conn.execAsync('COMMIT');
    return result;
  } catch (error) {
    try {
      await conn.execAsync('ROLLBACK');
    } catch {
      // SQLite may already have rolled back; preserve the original error.
    }
    throw error;
  }
}

function requireWriteDb(): SQLite.SQLiteDatabase {
  if (!writeDb) throw new Error('El almacenamiento local aún no está listo.');
  return writeDb;
}

function enqueueWrite<T>(task: (database: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = writeQueue.then(() => task(requireWriteDb()));
  // A failed write must not block later writes.
  writeQueue = run.then(() => undefined, () => undefined);
  return run;
}

/** Ejecuta una transacción de escritura exclusiva en la conexión dedicada (con PRAGMAs y FK activos). */
export function withWriteTransaction<T>(task: (txn: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  return enqueueWrite((conn) => beginTransaction(conn, task));
}

/** Ejecuta una operación o lectura consistente serializada con las escrituras. */
export function runWrite<T>(task: (database: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  return enqueueWrite(task);
}

async function readMarker(conn: SQLite.SQLiteDatabase, key: string): Promise<string | null> {
  const row = await conn.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
  return row?.value ?? null;
}

async function writeMarker(conn: SQLite.SQLiteDatabase, key: string, value: string): Promise<void> {
  await conn.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

/** Mantiene las etiquetas de una nota sincronizadas dentro de la transacción del llamador. */
export async function replaceNoteTags(
  txn: SQLite.SQLiteDatabase,
  workspaceId: string,
  noteId: string,
  body: string,
): Promise<void> {
  await txn.runAsync('DELETE FROM note_tags WHERE note_id = ?', [noteId]);
  for (const tag of tagRowsForBody(body)) {
    await txn.runAsync(
      'INSERT OR REPLACE INTO note_tags (workspace_id, note_id, tag_key, tag_label) VALUES (?, ?, ?, ?)',
      [workspaceId, noteId, tag.key, tag.label],
    );
  }
}

/** Mantiene el índice FTS de una nota sincronizado dentro de la transacción del llamador. */
export async function replaceNoteFts(
  txn: SQLite.SQLiteDatabase,
  workspaceId: string,
  noteId: string,
  body: string,
): Promise<void> {
  if (!ftsTableAvailable) return;
  await txn.runAsync('DELETE FROM notes_fts WHERE note_id = ?', [noteId]);
  const searchable = stripMediaTokens(body);
  if (searchable.trim()) {
    await txn.runAsync('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)', [noteId, workspaceId, searchable]);
  }
}

async function insertFtsRow(conn: SQLite.SQLiteDatabase, note: { id: string; workspace_id: string; body: string }): Promise<void> {
  const searchable = stripMediaTokens(note.body);
  if (searchable.trim()) {
    await conn.runAsync('INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)', [note.id, note.workspace_id, searchable]);
  }
}

async function rebuildFts(conn: SQLite.SQLiteDatabase): Promise<void> {
  await conn.runAsync('DELETE FROM app_settings WHERE key = ?', [FTS_MARKER]);
  await conn.execAsync('DELETE FROM notes_fts');
  let afterRowId = 0;
  for (;;) {
    const batch = await conn.getAllAsync<{ rowid: number; id: string; workspace_id: string; body: string }>(
      'SELECT rowid, id, workspace_id, body FROM notes WHERE rowid > ? ORDER BY rowid ASC LIMIT 100',
      [afterRowId],
    );
    if (!batch.length) break;
    afterRowId = batch[batch.length - 1].rowid;
    await beginTransaction(conn, async () => {
      for (const note of batch) await insertFtsRow(conn, note);
    });
  }
  await writeMarker(conn, FTS_MARKER, '3');
}

async function verifyAndBackfillFts(conn: SQLite.SQLiteDatabase): Promise<void> {
  const marker = await readMarker(conn, FTS_MARKER);
  if (marker !== '3') {
    await rebuildFts(conn);
    return;
  }

  const ftsRows = await conn.getAllAsync<{ note_id: string; workspace_id: string }>(
    'SELECT note_id, workspace_id FROM notes_fts',
  );
  const ftsByNote = new Map<string, string>();
  for (const row of ftsRows) ftsByNote.set(row.note_id, row.workspace_id);
  if (ftsRows.length !== ftsByNote.size) {
    await rebuildFts(conn);
    return;
  }

  const validIds = new Set<string>();
  const missing: { id: string; workspace_id: string }[] = [];
  let afterRowId = 0;
  for (;;) {
    const batch = await conn.getAllAsync<{ rowid: number; id: string; workspace_id: string }>(
      'SELECT rowid, id, workspace_id FROM notes WHERE rowid > ? ORDER BY rowid ASC LIMIT 500',
      [afterRowId],
    );
    if (!batch.length) break;
    afterRowId = batch[batch.length - 1].rowid;
    for (const note of batch) {
      validIds.add(note.id);
      if (ftsByNote.get(note.id) !== note.workspace_id) missing.push(note);
    }
  }
  const orphanIds = ftsRows.filter((row) => !validIds.has(row.note_id)).map((row) => row.note_id);
  if (!missing.length && !orphanIds.length) return;
  if (missing.length + orphanIds.length > 100) {
    await rebuildFts(conn);
    return;
  }

  await beginTransaction(conn, async () => {
    for (const noteId of orphanIds) await conn.runAsync('DELETE FROM notes_fts WHERE note_id = ?', [noteId]);
    for (const note of missing) {
      await conn.runAsync('DELETE FROM notes_fts WHERE note_id = ?', [note.id]);
      const row = await conn.getFirstAsync<{ body: string }>('SELECT body FROM notes WHERE id = ?', [note.id]);
      if (row) await insertFtsRow(conn, { id: note.id, workspace_id: note.workspace_id, body: row.body });
    }
  });
}

async function backfillNoteTags(conn: SQLite.SQLiteDatabase): Promise<void> {
  if ((await readMarker(conn, NOTE_TAGS_MARKER)) === '3') return;
  let afterRowId = 0;
  for (;;) {
    const batch = await conn.getAllAsync<{ rowid: number; id: string; workspace_id: string; body: string }>(
      'SELECT rowid, id, workspace_id, body FROM notes WHERE rowid > ? ORDER BY rowid ASC LIMIT 100',
      [afterRowId],
    );
    if (!batch.length) break;
    afterRowId = batch[batch.length - 1].rowid;
    await beginTransaction(conn, async () => {
      for (const note of batch) await replaceNoteTags(conn, note.workspace_id, note.id, note.body);
    });
  }
  await writeMarker(conn, NOTE_TAGS_MARKER, '3');
}

async function openAndMigrate(): Promise<SQLite.SQLiteDatabase> {
  // La conexión de `withExclusiveTransactionAsync` de expo-sqlite no hereda PRAGMAs
  // (foreign_keys quedaría desactivado). Usamos una conexión de escritura propia y serializada.
  const write = await SQLite.openDatabaseAsync('margen.db', { useNewConnection: true });
  let read: SQLite.SQLiteDatabase | null = null;
  try {
    await configureConnection(write);

    const row = await write.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    const version = row?.user_version ?? 0;
    if (version > SCHEMA_VERSION) throw new Error('Esta base de datos requiere una versión más reciente de Margen.');
    if (version < SCHEMA_VERSION) {
      await beginTransaction(write, async () => {
        if (version < 1) await write.execAsync(SCHEMA_V1_SQL);
        if (version < 2) await write.execAsync(SCHEMA_V2_SQL);
        if (version < 3) await write.execAsync(SCHEMA_V3_SQL);
        await write.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      });
    }

    read = await SQLite.openDatabaseAsync('margen.db');
    await configureConnection(read);

    ftsTableAvailable = false;
    ftsReady = false;
    try {
      await write.execAsync(FTS_SQL);
      const check = await write.getFirstAsync<{ ok: number }>(
        "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'notes_fts'",
      );
      ftsTableAvailable = check?.ok === 1;
    } catch (error) {
      // FTS5 no está compilado en algunas builds: la búsqueda usa LIKE como respaldo.
      ftsTableAvailable = false;
      console.warn('FTS5 no disponible; se usará búsqueda por subcadena.', error);
    }
    if (ftsTableAvailable) {
      try {
        await verifyAndBackfillFts(write);
        ftsReady = true;
      } catch (error) {
        ftsReady = false;
        console.warn('No se pudo verificar el índice de búsqueda; se usará búsqueda por subcadena.', error);
      }
    }

    noteTagsReady = false;
    try {
      await backfillNoteTags(write);
      noteTagsReady = true;
    } catch (error) {
      noteTagsReady = false;
      console.warn('No se completó la indexación de etiquetas; se reintentará al iniciar.', error);
    }

    writeDb = write;
    db = read;
    return read;
  } catch (error) {
    if (read) await read.closeAsync().catch(() => {});
    await write.closeAsync().catch(() => {});
    throw error;
  }
}

/** Abre la base local una sola vez y aplica migraciones. */
export async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (db) return db;
  if (!initPromise) {
    initPromise = openAndMigrate().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

export function getDb(): SQLite.SQLiteDatabase {
  if (!db) throw new Error('El almacenamiento local aún no está listo.');
  return db;
}

/** Indica si la búsqueda FTS está verificada y lista para usarse. */
export function isFtsAvailable(): boolean {
  return ftsReady;
}

/** Indica si la tabla FTS existe (aunque la verificación haya fallado en esta sesión). */
export function hasFtsTable(): boolean {
  return ftsTableAvailable;
}

/** Indica si la tabla `note_tags` refleja todas las notas existentes. */
export function isNoteTagsReady(): boolean {
  return noteTagsReady;
}
