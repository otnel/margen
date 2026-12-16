import { parseMarkdown } from './markdown';
import { visitDocumentLines } from './mediaTokens';
import { deriveTitle, normalizeText, truncate } from './text';
import type { Edge, Note } from './types';

export function noteLinks(body: string) {
  const tags = new Map<string, string>();
  const targets = new Set<string>();
  if (body.includes('#') || body.includes('nota://')) {
    for (const block of parseMarkdown(body)) {
      const spans = block.type === 'list' ? block.items.flat() : 'spans' in block ? block.spans : [];
      for (const span of spans) {
        if (span.tag) tags.set(normalizeText(span.tag), span.tag);
        if (span.noteId) targets.add(span.noteId);
      }
    }
  }
  return { tags, targets };
}

export function noteLink(note: Pick<Note, 'body' | 'id'>): string {
  const title = truncate(deriveTitle(note.body), 52).replace(/[[\]\x60*_]/g, '').trim() || 'Nota';
  return '[' + title + '](nota://' + note.id + ')';
}

/** A pack assigns new IDs. Leave code examples and references outside the pack untouched. */
export function remapNoteLinks(body: string, ids: ReadonlyMap<string, string>): string {
  let result = '', cursor = 0;
  visitDocumentLines(body, (line, start, end, newline) => {
    result += body.slice(cursor, start) + line.replace(
      /\x60[^\x60]*\x60|\[([^\]]+)\]\(nota:\/\/([\w-]+)\)/g,
      (token, label, id) => ids.has(id) ? '[' + label + '](nota://' + ids.get(id) + ')' : token,
    ) + newline;
    cursor = end;
  });
  return result + body.slice(cursor);
}

/** View-only metadata. References are edited in the note and never written to the edge table. */
export interface CanvasEdge extends Edge {
  reference?: 'single' | 'mutual';
}

export function canvasEdges(notes: readonly Note[], manual: readonly Edge[]): CanvasEdge[] {
  const byId = new Map(notes.map(n => [n.id, n]));
  const pair = (a: string, b: string) => a < b ? a + ':' + b : b + ':' + a;
  const occupied = new Set(manual.map(e => pair(e.sourceId, e.targetId)));
  const references = new Map<string, CanvasEdge>();
  for (const note of notes) {
    if (!note.body.includes('nota://')) continue;
    for (const targetId of noteLinks(note.body).targets) {
      if (targetId === note.id || byId.get(targetId)?.workspaceId !== note.workspaceId) continue;
      const key = pair(note.id, targetId);
      if (occupied.has(key)) continue;
      const existing = references.get(key);
      if (existing) {
        existing.reference = 'mutual';
        // Stable orientation keeps ports in place when the most recently edited note changes.
        if (existing.sourceId > existing.targetId) {
          [existing.sourceId, existing.targetId] = [existing.targetId, existing.sourceId];
          existing.createdAt = note.createdAt;
        }
        continue;
      }
      references.set(key, {
        id: 'ref:' + key, workspaceId: note.workspaceId, sourceId: note.id, targetId,
        type: 'relacionada', directed: true, provenance: 'manual', createdAt: note.createdAt, reference: 'single',
      });
    }
  }
  return [...manual, ...references.values()];
}
