import { getDb, isFtsAvailable, isNoteTagsReady } from '../database';
import {
  GRAPH_NOTE_SELECT,
  buildFtsMatchQuery,
  buildLikePattern,
  ftsGraphSearchQuery,
  graphScopeParams,
  likeGraphSearchQuery,
  tagGraphSearchQuery,
} from '../schema';
import { noteLinks } from '@/domain/knowledge';
import { normalizeText } from '@/domain/text';
import type { Note, NoteWithPlacement } from '@/domain/types';
import { mapGraphNote, type GraphNoteRow } from './internal';

export interface SearchPage {
  items: NoteWithPlacement[];
  hasMore: boolean;
}

export function listWritingCandidates(workspaceId: string, excludeId: string): AsyncIterable<Pick<Note, 'id' | 'body'>> {
  return (async function* () {
    const db = getDb();
    const statement = await db.prepareAsync(
      'SELECT id, body FROM notes WHERE workspace_id = ? AND id <> ? AND deleted_at IS NULL ORDER BY updated_at DESC, id',
    );
    try {
      const result = await statement.executeAsync<Pick<Note, 'id' | 'body'>>([workspaceId, excludeId]);
      for await (const row of result) yield { id: row.id, body: row.body };
    } finally {
      await statement.finalizeAsync();
    }
  })();
}

async function legacyTagSearch(db: ReturnType<typeof getDb>, workspaceId: string, key: string, safeLimit: number, safeOffset: number): Promise<SearchPage> {
  const ids: string[] = [];
  let found = 0;
  for await (const row of db.getEachAsync<Pick<Note, 'id' | 'body'>>(
    "SELECT id, body FROM notes WHERE workspace_id = ? AND deleted_at IS NULL AND instr(body, '#') > 0 ORDER BY updated_at DESC, id",
    [workspaceId],
  )) {
    if (!noteLinks(row.body).tags.has(key) || found++ < safeOffset) continue;
    ids.push(row.id);
    if (ids.length > safeLimit) break;
  }
  if (!ids.length) return { items: [], hasMore: false };
  const page = ids.slice(0, safeLimit);
  const rows = await db.getAllAsync<GraphNoteRow>(
    `${GRAPH_NOTE_SELECT} WHERE n.workspace_id = ? AND n.deleted_at IS NULL AND n.id IN (${page.map(() => '?').join(',')}) ORDER BY n.updated_at DESC, n.id`,
    [...graphScopeParams(workspaceId), workspaceId, ...page],
  );
  return { items: rows.map(mapGraphNote), hasMore: ids.length > safeLimit };
}

export async function searchNotes(workspaceId: string, query: string, limit = 20, offset = 0): Promise<SearchPage> {
  const trimmed = query.trim();
  if (!trimmed) return { items: [], hasMore: false };
  const db = getDb();
  const safeLimit = Math.min(50, Math.max(1, limit));
  const safeOffset = Math.max(0, offset);
  // Las etiquetas se buscan en note_tags (código y URLs ya quedaron fuera al indexar).
  if (/^#[\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*$/u.test(trimmed)) {
    const key = normalizeText(trimmed);
    if (!isNoteTagsReady()) return legacyTagSearch(db, workspaceId, key, safeLimit, safeOffset);
    const rows = await db.getAllAsync<GraphNoteRow>(
      tagGraphSearchQuery(),
      [...graphScopeParams(workspaceId), workspaceId, key, workspaceId, safeLimit + 1, safeOffset],
    );
    const hasMore = rows.length > safeLimit;
    return { items: rows.slice(0, safeLimit).map(mapGraphNote), hasMore };
  }
  if (isFtsAvailable()) {
    const match = buildFtsMatchQuery(trimmed);
    if (!match) return { items: [], hasMore: false };
    try {
      const rows = await db.getAllAsync<GraphNoteRow>(
        ftsGraphSearchQuery(),
        [...graphScopeParams(workspaceId), match, workspaceId, workspaceId, safeLimit + 1, safeOffset],
      );
      const hasMore = rows.length > safeLimit;
      return { items: rows.slice(0, safeLimit).map(mapGraphNote), hasMore };
    } catch (error) {
      console.warn('Búsqueda FTS falló; usando respaldo.', error);
    }
  }
  const like = buildLikePattern(trimmed);
  const rows = await db.getAllAsync<GraphNoteRow>(
    likeGraphSearchQuery(),
    [...graphScopeParams(workspaceId), workspaceId, like, safeLimit + 1, safeOffset],
  );
  const hasMore = rows.length > safeLimit;
  return { items: rows.slice(0, safeLimit).map(mapGraphNote), hasMore };
}
