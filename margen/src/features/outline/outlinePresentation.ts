// Datos derivados y paginación de la lista accesible. Funciones puras.
import type { CanvasEdge } from '../../domain/knowledge';
import { deriveSummary, normalizeText } from '../../domain/text';
import type { NoteWithPlacement } from '../../domain/types';

export const OUTLINE_PAGE_SIZE = 60;
export const OUTLINE_EDGE_PAGE_SIZE = 60;

export interface OutlineEntry {
  title: string;
  excerpt: string;
  connectionCount: number;
}

/** Precalcula título, extracto y conexiones por nota una sola vez por apertura. */
export function buildOutlineEntries(
  notes: readonly NoteWithPlacement[],
  edges: readonly CanvasEdge[],
): Map<string, OutlineEntry> {
  const counts = new Map<string, number>();
  for (const edge of edges) {
    counts.set(edge.sourceId, (counts.get(edge.sourceId) ?? 0) + 1);
    counts.set(edge.targetId, (counts.get(edge.targetId) ?? 0) + 1);
  }
  const entries = new Map<string, OutlineEntry>();
  for (const note of notes) {
    const summary = deriveSummary(note.body);
    entries.set(note.id, {
      title: summary.title,
      excerpt: summary.excerpt,
      connectionCount: counts.get(note.id) ?? 0,
    });
  }
  return entries;
}

/** Mapa de títulos para describir conexiones sin volver a derivar resúmenes. */
export function buildTitleMap(entries: ReadonlyMap<string, OutlineEntry>): Map<string, string> {
  const titles = new Map<string, string>();
  entries.forEach((entry, id) => titles.set(id, entry.title));
  return titles;
}

/** Orden alfabético estable por título normalizado; los empates conservan el orden recibido. */
export function sortNotesByTitle(
  notes: readonly NoteWithPlacement[],
  entries: ReadonlyMap<string, OutlineEntry>,
): NoteWithPlacement[] {
  return notes
    .map((note, index) => ({
      note,
      index,
      key: normalizeText(entries.get(note.id)?.title ?? ''),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.index - b.index))
    .map((item) => item.note);
}

/** Siguiente límite visible al pedir más filas; siempre acotado al total. */
export function nextPagedCount(current: number, total: number, pageSize = OUTLINE_PAGE_SIZE): number {
  const safeTotal = Math.max(0, total);
  const safePage = Math.max(1, pageSize);
  const base = Number.isFinite(current) && current > 0 ? current : 0;
  return Math.min(safeTotal, base + safePage);
}

export function formatConnectionCount(count: number): string {
  return `${count} ${count === 1 ? 'conexión' : 'conexiones'}`;
}

export function noteRowAccessibilityLabel(entry: OutlineEntry, attachmentCount = 0): string {
  const attachments = attachmentCount > 0
    ? ` ${attachmentCount} ${attachmentCount === 1 ? 'adjunto' : 'adjuntos'}.`
    : '';
  return `${entry.title}. ${formatConnectionCount(entry.connectionCount)}.${attachments}`;
}

/** Confirmación al quitar una conexión: aclara que las notas no se eliminan. */
export function edgeRemovalConfirmMessage(description: string): string {
  return `¿Quitar "${description}"? Las notas no se eliminan; solo se retira la conexión.`;
}

function errorDetail(error: unknown): string {
  if (!(error instanceof Error)) return '';
  return error.message.trim().replace(/[.\s]+$/, '');
}

/** Error persistente del diálogo cuando el repositorio no pudo quitar la conexión. */
export function edgeRemovalErrorMessage(error: unknown): string {
  const detail = errorDetail(error);
  return detail
    ? `No se pudo quitar la conexión: ${detail}. Intenta de nuevo.`
    : 'No se pudo quitar la conexión. Intenta de nuevo.';
}

/** Error cuando la conexión ya se quitó pero la lista no pudo refrescarse. */
export function edgeRefreshErrorMessage(error: unknown): string {
  const detail = errorDetail(error);
  return detail
    ? `La conexión se quitó, pero no se pudo actualizar la lista: ${detail}. Intenta de nuevo.`
    : 'La conexión se quitó, pero no se pudo actualizar la lista. Intenta de nuevo.';
}
