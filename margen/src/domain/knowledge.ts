import { parseInline, parseMarkdown, type HeadingLevel, type InlineSpan } from './markdown';
import { scanDocumentLines, stripMediaTokens, visitDocumentLines } from './mediaTokens';
import { extractTerms } from './suggestions';
import { deriveTitle, normalizeText, stripMarkdownInline, truncate } from './text';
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

export interface NoteStats {
  /** Puntos de código del texto visible (sin sintaxis Markdown, medios ni vallas de código). */
  characters: number;
  /** Palabras Unicode según Intl.Segmenter (o regex Unicode como respaldo). */
  words: number;
  /** Minutos estimados a 200 palabras por minuto, redondeados hacia arriba. */
  readingMinutes: number;
  /** Estimación aproximada de tokens: 1 token ≈ 4 caracteres visibles. */
  tokens: number;
}

function spansToText(spans: InlineSpan[]): string {
  return spans.map(span => span.text).join('');
}

function visibleNoteText(body: string): string {
  const parts: string[] = [];
  for (const block of parseMarkdown(body)) {
    if (block.type === 'media' || block.type === 'rule') continue;
    if (block.type === 'code') {
      const code = block.text.trim();
      if (code) parts.push(code);
      continue;
    }
    if (block.type === 'list') {
      for (const item of block.items) {
        const text = spansToText(item).trim();
        if (text) parts.push(text);
      }
      continue;
    }
    const text = spansToText(block.spans).trim();
    if (text) parts.push(text);
  }
  return parts.join('\n');
}

interface WordSegmenter {
  segment(input: string): Iterable<{ isWordLike?: boolean }>;
}

interface WordSegmenterConstructor {
  new (locales?: string | string[], options?: { granularity: 'word' }): WordSegmenter;
}

let wordSegmenter: WordSegmenter | null | undefined;

function getWordSegmenter(): WordSegmenter | null {
  if (wordSegmenter !== undefined) return wordSegmenter;
  try {
    const ctor = (Intl as unknown as { Segmenter?: WordSegmenterConstructor }).Segmenter;
    wordSegmenter = ctor ? new ctor(undefined, { granularity: 'word' }) : null;
  } catch {
    wordSegmenter = null;
  }
  return wordSegmenter;
}

function countWords(text: string): number {
  const segmenter = getWordSegmenter();
  if (segmenter) {
    let count = 0;
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike) count += 1;
    }
    return count;
  }
  return (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_-]*/gu) ?? []).length;
}

/** Estadísticas legibles de una nota; los medios y las vallas no cuentan como texto. */
export function noteStats(body: string): NoteStats {
  const text = visibleNoteText(body);
  const characters = Array.from(text).length;
  const words = countWords(text);
  return {
    characters,
    words,
    readingMinutes: words === 0 ? 0 : Math.ceil(words / 200),
    tokens: Math.ceil(characters / 4),
  };
}

export interface TagIndexEntry {
  key: string;
  label: string;
  count: number;
  noteIds: string[];
}

/** Índice de etiquetas por nota; ordena por frecuencia descendente y luego por etiqueta. */
export function buildTagIndex(notes: readonly Pick<Note, 'id' | 'body'>[]): TagIndexEntry[] {
  const entries = new Map<string, { key: string; label: string; noteIds: Set<string> }>();
  for (const note of notes) {
    if (!note.body.includes('#')) continue;
    for (const [key, label] of noteLinks(note.body).tags) {
      let entry = entries.get(key);
      if (!entry) {
        entry = { key, label, noteIds: new Set() };
        entries.set(key, entry);
      }
      entry.noteIds.add(note.id);
    }
  }
  return [...entries.values()]
    .map(entry => ({
      key: entry.key,
      label: entry.label,
      count: entry.noteIds.size,
      noteIds: [...entry.noteIds],
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface Backlink {
  noteId: string;
  title: string;
}

/** Enlaces entrantes dentro del mismo espacio: nota destino -> notas que la enlazan. */
export function extractBacklinks(
  notes: readonly Pick<Note, 'id' | 'workspaceId' | 'body'>[],
): Map<string, Backlink[]> {
  const byId = new Map(notes.map(note => [note.id, note]));
  const backlinks = new Map<string, Backlink[]>();
  for (const note of notes) {
    if (!note.body.includes('nota://')) continue;
    const { targets } = noteLinks(note.body);
    if (!targets.size) continue;
    const title = deriveTitle(note.body);
    for (const targetId of targets) {
      if (targetId === note.id) continue;
      const target = byId.get(targetId);
      if (!target || target.workspaceId !== note.workspaceId) continue;
      const list = backlinks.get(targetId) ?? [];
      list.push({ noteId: note.id, title });
      backlinks.set(targetId, list);
    }
  }
  return backlinks;
}

export interface DuplicatePair {
  aId: string;
  bId: string;
  score: number;
}

const DEFAULT_DUPLICATE_THRESHOLD = 0.75;
const MAX_DUPLICATE_PAIRS = 20;
const MAX_DUPLICATE_POSTING_VISITS = 20000;

/** Texto plano para comparar duplicados: sin medios, reglas ni sintaxis inline. */
function duplicatePlainText(body: string): string {
  const source = stripMediaTokens(body);
  const lines: string[] = [];
  scanDocumentLines(source, item => {
    if (item.kind === 'text' && /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(item.line)) return;
    lines.push(item.line);
  });
  return stripMarkdownInline(lines.join('\n'));
}

/**
 * Pares candidatos de notas casi duplicadas dentro de un mismo espacio.
 * Usa un índice invertido de términos con presupuesto de visitas y devuelve como máximo 20 pares,
 * ordenados por similitud descendente y luego por IDs.
 */
export function findDuplicates(
  notes: readonly Pick<Note, 'id' | 'workspaceId' | 'body'>[],
  threshold = DEFAULT_DUPLICATE_THRESHOLD,
): DuplicatePair[] {
  const minimum = Number.isNaN(threshold) ? DEFAULT_DUPLICATE_THRESHOLD : threshold;
  if (minimum < 0 || minimum > 1) return [];
  interface Item {
    note: Pick<Note, 'id' | 'workspaceId' | 'body'>;
    fingerprint: string;
    terms: string[];
  }
  const items: Item[] = notes.map(note => {
    const plain = duplicatePlainText(note.body);
    return {
      note,
      fingerprint: normalizeText(plain).replace(/\s+/g, ' ').trim(),
      terms: extractTerms(plain),
    };
  });

  const exactGroups = new Map<string, number[]>();
  const termIndex = new Map<string, number[]>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.fingerprint) continue;
    const exactKey = JSON.stringify([item.note.workspaceId, item.fingerprint]);
    const exact = exactGroups.get(exactKey) ?? [];
    exact.push(i);
    exactGroups.set(exactKey, exact);
    for (const term of item.terms) {
      const termKey = JSON.stringify([item.note.workspaceId, term]);
      const postings = termIndex.get(termKey) ?? [];
      postings.push(i);
      termIndex.set(termKey, postings);
    }
  }

  interface Candidate {
    i: number;
    j: number;
    shared: number;
    exact: boolean;
  }
  const candidates = new Map<string, Candidate>();
  const pairAt = (i: number, j: number): Candidate => {
    const key = `${i}:${j}`;
    let pair = candidates.get(key);
    if (!pair) {
      pair = { i, j, shared: 0, exact: false };
      candidates.set(key, pair);
    }
    return pair;
  };
  for (const group of exactGroups.values()) {
    if (group.length < 2) continue;
    for (let a = 0; a < group.length; a++) {
      for (let b = a + 1; b < group.length; b++) {
        pairAt(group[a], group[b]).exact = true;
      }
    }
  }
  let visits = 0;
  let exhausted = false;
  for (let i = 0; i < items.length && !exhausted; i++) {
    const item = items[i];
    if (!item.fingerprint) continue;
    for (const term of item.terms) {
      const postings = termIndex.get(JSON.stringify([item.note.workspaceId, term]));
      if (!postings) continue;
      for (const j of postings) {
        if (j <= i) continue;
        visits += 1;
        if (visits > MAX_DUPLICATE_POSTING_VISITS) {
          exhausted = true;
          break;
        }
        pairAt(i, j).shared += 1;
      }
      if (exhausted) break;
    }
  }

  const pairs: DuplicatePair[] = [];
  for (const candidate of candidates.values()) {
    const left = items[candidate.i];
    const right = items[candidate.j];
    if (left.note.id === right.note.id || left.note.workspaceId !== right.note.workspaceId) continue;
    let score = 0;
    if (candidate.exact && left.fingerprint === right.fingerprint) {
      score = 1;
    } else {
      if (!left.terms.length || !right.terms.length) continue;
      score = candidate.shared / Math.sqrt(left.terms.length * right.terms.length);
    }
    if (score + 1e-9 < minimum) continue;
    const [aId, bId] = left.note.id <= right.note.id ? [left.note.id, right.note.id] : [right.note.id, left.note.id];
    pairs.push({ aId, bId, score });
  }
  pairs.sort((a, b) => b.score - a.score || a.aId.localeCompare(b.aId) || a.bId.localeCompare(b.bId));
  return pairs.slice(0, MAX_DUPLICATE_PAIRS);
}

export interface OutlineHeading {
  level: HeadingLevel;
  text: string;
  /** Desplazamiento UTF-16 del inicio de la línea del encabezado en el cuerpo. */
  offset: number;
}

/** Encabezados del documento en orden de aparición, ignorando bloques de código vallados. */
export function outlineFromBody(body: string): OutlineHeading[] {
  const headings: OutlineHeading[] = [];
  scanDocumentLines(body, item => {
    if (item.kind !== 'text') return;
    // CommonMark: closing '#' run only counts when preceded by whitespace.
    const match = /^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(item.line);
    if (!match) return;
    const text = parseInline(match[2]).map(span => span.text).join('').trim();
    if (!text) return;
    headings.push({ level: match[1].length as HeadingLevel, text, offset: item.start });
  });
  return headings;
}
