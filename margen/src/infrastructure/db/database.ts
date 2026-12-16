import * as SQLite from 'expo-sqlite';
import { stripMediaTokens } from '@/domain/mediaTokens';
import {
  FTS_INDEX_VERSION,
  FTS_SQL,
  NOTE_TAGS_INDEX_VERSION,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_V4_SQL,
  SCHEMA_VERSION,
  ftsIndexCountsMatch,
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
const NOTE_BATCH = 100;
const FTS_BATCH = 200;
const TAG_INSERT_BATCH = 25;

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
  const rows = tagRowsForBody(body);
  for (let offset = 0; offset < rows.length; offset += TAG_INSERT_BATCH) {
    const chunk = rows.slice(offset, offset + TAG_INSERT_BATCH);
    const placeholders = chunk.map(() => '(?, ?, ?, ?)').join(', ');
    const params: string[] = [];
    for (const row of chunk) params.push(workspaceId, noteId, row.key, row.label);
    await txn.runAsync(
      `INSERT OR REPLACE INTO note_tags (workspace_id, note_id, tag_key, tag_label) VALUES ${placeholders}`,
      params,
    );
  }
}

/**
 * Mantiene el índice FTS de una nota sincronizado dentro de la transacción del llamador.
 * `existed` evita borrar filas inexistentes al insertar notas nuevas.
 */
export async function replaceNoteFts(
  txn: SQLite.SQLiteDatabase,
  workspaceId: string,
  noteId: string,
  body: string,
  existed = true,
): Promise<void> {
  if (!ftsTableAvailable) return;
  if (existed) {
    const mapped = await txn.getFirstAsync<{ fts_rowid: number }>(
      'SELECT fts_rowid FROM notes_fts_map WHERE note_id = ?',
      [noteId],
    );
    if (mapped) {
      await txn.runAsync('DELETE FROM notes_fts WHERE rowid = ?', [mapped.fts_rowid]);
    } else {
      // Fila anterior al mapa (actualización en curso o estado legado): limpieza puntual.
      await txn.runAsync('DELETE FROM notes_fts WHERE note_id = ?', [noteId]);
    }
    await txn.runAsync('DELETE FROM notes_fts_map WHERE note_id = ?', [noteId]);
  }
  // Se indexa también el cuerpo vacío: así las filas de `notes_fts` y `notes` se pueden comparar por conteo.
  const searchable = stripMediaTokens(body);
  const inserted = await txn.runAsync(
    'INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)',
    [noteId, workspaceId, searchable],
  );
  await txn.runAsync(
    'INSERT OR REPLACE INTO notes_fts_map (note_id, workspace_id, fts_rowid) VALUES (?, ?, ?)',
    [noteId, workspaceId, inserted.lastInsertRowId],
  );
}

async function insertFtsEntry(
  conn: SQLite.SQLiteDatabase,
  note: { id: string; workspace_id: string; body: string },
): Promise<void> {
  const searchable = stripMediaTokens(note.body);
  const inserted = await conn.runAsync(
    'INSERT INTO notes_fts (note_id, workspace_id, body) VALUES (?, ?, ?)',
    [note.id, note.workspace_id, searchable],
  );
  await conn.runAsync(
    'INSERT OR REPLACE INTO notes_fts_map (note_id, workspace_id, fts_rowid) VALUES (?, ?, ?)',
    [note.id, note.workspace_id, inserted.lastInsertRowId],
  );
}

interface FtsCounts {
  notes_count: number;
  fts_count: number;
  map_count: number;
}

async function readFtsCounts(conn: SQLite.SQLiteDatabase): Promise<FtsCounts> {
  const row = await conn.getFirstAsync<FtsCounts>(
    `SELECT (SELECT COUNT(*) FROM notes) AS notes_count,
            (SELECT COUNT(*) FROM notes_fts) AS fts_count,
            (SELECT COUNT(*) FROM notes_fts_map) AS map_count`,
  );
  return {
    notes_count: row?.notes_count ?? 0,
    fts_count: row?.fts_count ?? 0,
    map_count: row?.map_count ?? 0,
  };
}

async function isFtsIndexCurrent(conn: SQLite.SQLiteDatabase): Promise<boolean> {
  if ((await readMarker(conn, FTS_MARKER)) !== FTS_INDEX_VERSION) return false;
  // Conteos baratos en tablas ordinarias: evita recorrer la tabla virtual FTS en cada arranque.
  // La igualdad de filas FTS se comprueba dentro de la reparación (solo si algo no cuadra).
  const counts = await conn.getFirstAsync<{ notes_count: number; map_count: number }>(
    `SELECT (SELECT COUNT(*) FROM notes) AS notes_count,
            (SELECT COUNT(*) FROM notes_fts_map) AS map_count`,
  );
  return counts !== null && counts.notes_count === counts.map_count;
}

async function rebuildFts(conn: SQLite.SQLiteDatabase): Promise<void> {
  await conn.runAsync('DELETE FROM app_settings WHERE key = ?', [FTS_MARKER]);
  await beginTransaction(conn, async () => {
    await conn.runAsync('DELETE FROM notes_fts_map');
    await conn.runAsync('DELETE FROM notes_fts');
  });
  let afterRowId = 0;
  for (;;) {
    const batch = await conn.getAllAsync<{ rowid: number; id: string; workspace_id: string; body: string }>(
      'SELECT rowid, id, workspace_id, body FROM notes WHERE rowid > ? ORDER BY rowid ASC LIMIT ?',
      [afterRowId, FTS_BATCH],
    );
    if (!batch.length) break;
    afterRowId = batch[batch.length - 1].rowid;
    await beginTransaction(conn, async () => {
      for (const note of batch) await insertFtsEntry(conn, note);
    });
  }
  await writeMarker(conn, FTS_MARKER, FTS_INDEX_VERSION);
}

/**
 * Reparación acotada y por lotes del índice FTS y su mapa de rowids.
 * Solo toca las notas que faltan o cambiaron de espacio; si detecta duplicados
 * o filas huérfanas sin mapa reconstruye el índice completo en segundo plano.
 */
async function repairFts(conn: SQLite.SQLiteDatabase): Promise<void> {
  const marker = await readMarker(conn, FTS_MARKER);
  if (marker !== FTS_INDEX_VERSION) {
    // Adopta las filas FTS existentes (p. ej. migración desde la versión sin mapa) sin leer cuerpos.
    await beginTransaction(conn, async () => {
      await conn.runAsync('DELETE FROM notes_fts_map');
      await conn.runAsync(
        `INSERT OR IGNORE INTO notes_fts_map (note_id, workspace_id, fts_rowid)
         SELECT f.note_id, f.workspace_id, f.rowid
         FROM notes_fts f
         JOIN notes n ON n.id = f.note_id
         JOIN workspaces w ON w.id = f.workspace_id`,
      );
    });
  }
  await conn.runAsync('DELETE FROM app_settings WHERE key = ?', [FTS_MARKER]);

  const counts = await readFtsCounts(conn);
  if (counts.fts_count !== counts.map_count) {
    // Duplicados o filas sin mapear: reconstrucción limpia.
    await rebuildFts(conn);
    return;
  }

  // Entradas del mapa cuyo `note_id` ya no existe (borrado externo o legado).
  for (;;) {
    const orphans = await conn.getAllAsync<{ note_id: string; fts_rowid: number }>(
      `SELECT m.note_id, m.fts_rowid
       FROM notes_fts_map m LEFT JOIN notes n ON n.id = m.note_id
       WHERE n.id IS NULL
       LIMIT ?`,
      [FTS_BATCH],
    );
    if (!orphans.length) break;
    await beginTransaction(conn, async () => {
      for (const orphan of orphans) {
        await conn.runAsync('DELETE FROM notes_fts WHERE rowid = ?', [orphan.fts_rowid]);
        await conn.runAsync('DELETE FROM notes_fts_map WHERE note_id = ?', [orphan.note_id]);
      }
    });
  }

  // Notas sin fila FTS o con espacio distinto, recorridas por rowid en lotes acotados.
  let afterRowId = 0;
  for (;;) {
    const batch = await conn.getAllAsync<{
      rowid: number;
      id: string;
      workspace_id: string;
      body: string;
      fts_rowid: number | null;
    }>(
      `SELECT n.rowid, n.id, n.workspace_id, n.body, m.fts_rowid
       FROM notes n LEFT JOIN notes_fts_map m ON m.note_id = n.id
       WHERE n.rowid > ? AND (m.note_id IS NULL OR m.workspace_id <> n.workspace_id)
       ORDER BY n.rowid ASC
       LIMIT ?`,
      [afterRowId, FTS_BATCH],
    );
    if (!batch.length) break;
    afterRowId = batch[batch.length - 1].rowid;
    await beginTransaction(conn, async () => {
      for (const note of batch) {
        if (note.fts_rowid != null) {
          await conn.runAsync('DELETE FROM notes_fts WHERE rowid = ?', [note.fts_rowid]);
          await conn.runAsync('DELETE FROM notes_fts_map WHERE note_id = ?', [note.id]);
        }
        await insertFtsEntry(conn, note);
      }
    });
  }

  const finalCounts = await readFtsCounts(conn);
  if (!ftsIndexCountsMatch(finalCounts.notes_count, finalCounts.fts_count, finalCounts.map_count)) {
    await rebuildFts(conn);
    return;
  }
  await writeMarker(conn, FTS_MARKER, FTS_INDEX_VERSION);
}

async function backfillNoteTags(conn: SQLite.SQLiteDatabase): Promise<void> {
  if ((await readMarker(conn, NOTE_TAGS_MARKER)) === NOTE_TAGS_INDEX_VERSION) return;
  let afterRowId = 0;
  for (;;) {
    const batch = await conn.getAllAsync<{ rowid: number; id: string; workspace_id: string; body: string }>(
      'SELECT rowid, id, workspace_id, body FROM notes WHERE rowid > ? ORDER BY rowid ASC LIMIT ?',
      [afterRowId, NOTE_BATCH],
    );
    if (!batch.length) break;
    afterRowId = batch[batch.length - 1].rowid;
    await beginTransaction(conn, async () => {
      for (const note of batch) await replaceNoteTags(conn, note.workspace_id, note.id, note.body);
    });
  }
  await writeMarker(conn, NOTE_TAGS_MARKER, NOTE_TAGS_INDEX_VERSION);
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
        if (version < 4) await write.execAsync(SCHEMA_V4_SQL);
        await write.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      });
    }

    const readDb = await SQLite.openDatabaseAsync('margen.db');
    read = readDb;
    await configureConnection(readDb);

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

    let ftsNeedsRepair = false;
    if (ftsTableAvailable) {
      try {
        ftsNeedsRepair = !(await isFtsIndexCurrent(write));
      } catch (error) {
        ftsNeedsRepair = true;
        console.warn('No se pudo verificar el índice de búsqueda; se usará búsqueda por subcadena.', error);
      }
      ftsReady = !ftsNeedsRepair;
    }

    let tagsNeedBackfill = false;
    try {
      tagsNeedBackfill = (await readMarker(write, NOTE_TAGS_MARKER)) !== NOTE_TAGS_INDEX_VERSION;
    } catch (error) {
      tagsNeedBackfill = true;
      console.warn('No se pudo comprobar el índice de etiquetas; se reconstruirá.', error);
    }
    noteTagsReady = !tagsNeedBackfill;

    writeDb = write;
    db = readDb;

    const scheduleBackground = (
      failureMessage: string,
      task: (conn: SQLite.SQLiteDatabase) => Promise<void>,
      onSuccess: () => void,
    ) => {
      // Se difiere para que el primer guardado no espere una reconstrucción única; la cola serializa escrituras.
      setTimeout(() => {
        const run = writeQueue.then(async () => {
          try {
            await task(write);
            onSuccess();
          } catch (error) {
            console.warn(failureMessage, error);
          }
        });
        writeQueue = run.then(() => undefined, () => undefined);
      }, 0);
    };

    if (ftsTableAvailable && ftsNeedsRepair) {
      scheduleBackground(
        'No se pudo verificar el índice de búsqueda; se usará búsqueda por subcadena.',
        async (conn) => {
          await repairFts(conn);
        },
        () => {
          ftsReady = true;
        },
      );
    }
    if (tagsNeedBackfill) {
      scheduleBackground(
        'No se completó la indexación de etiquetas; se reintentará al iniciar.',
        async (conn) => {
          await backfillNoteTags(conn);
        },
        () => {
          noteTagsReady = true;
        },
      );
    }

    return readDb;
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
