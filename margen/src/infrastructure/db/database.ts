import * as SQLite from 'expo-sqlite';
import { FTS_SQL, SCHEMA_V1_SQL, SCHEMA_V2_SQL, SCHEMA_VERSION } from './schema';

let db: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let ftsAvailable = false;

async function openAndMigrate(): Promise<SQLite.SQLiteDatabase> {
  const database = await SQLite.openDatabaseAsync('margen.db');
  await database.execAsync('PRAGMA journal_mode = WAL;');
  await database.execAsync('PRAGMA foreign_keys = ON;');
  await database.execAsync('PRAGMA busy_timeout = 4000;');

  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version > SCHEMA_VERSION) throw new Error('Esta base de datos requiere una versión más reciente de Margen.');
  if (version < SCHEMA_VERSION) {
    await database.withExclusiveTransactionAsync(async (txn) => {
      if (version < 1) await txn.execAsync(SCHEMA_V1_SQL);
      if (version < 2) await txn.execAsync(SCHEMA_V2_SQL);
      await txn.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
    });
  }

  try {
    await database.execAsync(FTS_SQL);
    const check = await database.getFirstAsync<{ ok: number }>("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'notes_fts'");
    ftsAvailable = check?.ok === 1;
  } catch (error) {
    // FTS5 no está compilado en algunas builds: la búsqueda usa LIKE como respaldo.
    ftsAvailable = false;
    console.warn('FTS5 no disponible; se usará búsqueda por subcadena.', error);
  }

  db = database;
  return database;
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

export function isFtsAvailable(): boolean {
  return ftsAvailable;
}
