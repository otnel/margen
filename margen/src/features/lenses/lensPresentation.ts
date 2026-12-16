// Lentes de pensamiento: percepción pura sobre el lienzo. No mueven notas ni contenido.
import { canvasEdges, type CanvasEdge } from '../../domain/knowledge';
import { parseMarkdown, type InlineSpan } from '../../domain/markdown';
import type { Edge, Note, NoteWithPlacement } from '../../domain/types';
import type { IconName } from '../../components/Icon';

export type LensId = 'explorar' | 'preguntar' | 'relacionar' | 'recordar' | 'enfocar';

export const LENS_ORDER: readonly LensId[] = ['explorar', 'preguntar', 'relacionar', 'recordar', 'enfocar'];

export interface LensMeta {
  id: LensId;
  label: string;
  description: string;
  icon: IconName;
}

export const LENS_META: Record<LensId, LensMeta> = {
  explorar: { id: 'explorar', label: 'Explorar', description: 'Todas las ideas y sus relaciones', icon: 'eye' },
  preguntar: { id: 'preguntar', label: 'Preguntar', description: 'Preguntas abiertas', icon: 'search' },
  relacionar: { id: 'relacionar', label: 'Relacionar', description: 'Ideas conectadas y sus enlaces', icon: 'link' },
  recordar: { id: 'recordar', label: 'Recordar', description: 'Pensamientos antiguos', icon: 'clock' },
  enfocar: { id: 'enfocar', label: 'Enfocar', description: 'Una idea y su entorno', icon: 'fit' },
};

export interface LensInput {
  lens: LensId;
  notes: readonly NoteWithPlacement[];
  edges: readonly Edge[];
  selectedIds?: ReadonlySet<string>;
  now?: number;
}

export interface LensResult {
  lens: LensId;
  highlightedNoteIds: ReadonlySet<string>;
  highlightedEdgeIds: ReadonlySet<string>;
  /** Notas resaltadas; el total es el de notas recibidas. */
  highlightedCount: number;
  totalCount: number;
  hint: string | null;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const OLD_FRACTION = 0.25;

function plainSpans(spans: readonly InlineSpan[]): string {
  return spans.map(span => span.text).join('');
}

/** Texto visible sin contenido de código inline para no confundir preguntas con código. */
function spansWithoutCode(spans: readonly InlineSpan[]): string {
  let text = '';
  for (const span of spans) {
    if (!span.code) text += span.text;
  }
  return text;
}

function firstMeaningfulLine(spans: readonly InlineSpan[]): string {
  for (const raw of spansWithoutCode(spans).split(/\r?\n/)) {
    const line = raw.trim();
    if (line) return line;
  }
  return '';
}

/**
 * Una nota es pregunta abierta si tiene un callout `?` con texto, o si su primera
 * línea significativa (sin vallas, medios, reglas ni código inline) termina en `?`.
 * Las notas vacías o compuestas solo por código no cuentan.
 */
function isOpenQuestion(body: string): boolean {
  if (!body.trim()) return false;
  let firstLine = '';
  let hasQuestionCallout = false;
  for (const block of parseMarkdown(body)) {
    if (block.type === 'media' || block.type === 'rule' || block.type === 'code') continue;
    if (block.type === 'list') {
      for (const item of block.items) {
        if (firstLine) break;
        firstLine = firstMeaningfulLine(item);
      }
      continue;
    }
    if (block.type === 'callout') {
      if (block.mark === '?' && plainSpans(block.spans).trim()) hasQuestionCallout = true;
      if (!firstLine) firstLine = firstMeaningfulLine(block.spans);
      continue;
    }
    if (!firstLine) firstLine = firstMeaningfulLine(block.spans);
  }
  return hasQuestionCallout || firstLine.endsWith('?');
}

function noteTimestamp(note: Pick<Note, 'updatedAt' | 'createdAt'>): number {
  const updated = Date.parse(note.updatedAt);
  if (Number.isFinite(updated)) return updated;
  const created = Date.parse(note.createdAt);
  return Number.isFinite(created) ? created : 0;
}

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function edgesWithBothEnds(
  drawn: readonly CanvasEdge[],
  highlightedNoteIds: ReadonlySet<string>,
): Set<string> {
  const ids = new Set<string>();
  for (const edge of drawn) {
    if (highlightedNoteIds.has(edge.sourceId) && highlightedNoteIds.has(edge.targetId)) {
      ids.add(edge.id);
    }
  }
  return ids;
}

function makeResult(
  lens: LensId,
  highlightedNoteIds: ReadonlySet<string>,
  highlightedEdgeIds: ReadonlySet<string>,
  totalCount: number,
  hint: string | null,
): LensResult {
  return {
    lens,
    highlightedNoteIds,
    highlightedEdgeIds,
    highlightedCount: highlightedNoteIds.size,
    totalCount,
    hint,
  };
}

/**
 * Evalúa una lente sobre el grafo dibujado (relaciones manuales + referencias `nota://`).
 * Solo devuelve conjuntos de IDs a enfatizar; nunca modifica notas, aristas ni selección.
 */
export function evaluateLens(input: LensInput): LensResult {
  const { lens, notes, edges, selectedIds } = input;
  const totalCount = notes.length;
  const noteIds = new Set<string>();
  for (const note of notes) noteIds.add(note.id);

  // Las referencias se derivan una sola vez por evaluación y solo si la lente las necesita.
  let drawn: CanvasEdge[] | null = null;
  const drawnGraph = (): CanvasEdge[] => {
    if (drawn === null) drawn = canvasEdges(notes, edges);
    return drawn;
  };

  switch (lens) {
    case 'explorar': {
      const highlightedNoteIds = new Set<string>();
      for (const note of notes) highlightedNoteIds.add(note.id);
      const highlightedEdgeIds = new Set<string>();
      for (const edge of drawnGraph()) highlightedEdgeIds.add(edge.id);
      return makeResult(lens, highlightedNoteIds, highlightedEdgeIds, totalCount, null);
    }

    case 'preguntar': {
      const highlightedNoteIds = new Set<string>();
      for (const note of notes) {
        if (isOpenQuestion(note.body)) highlightedNoteIds.add(note.id);
      }
      if (!highlightedNoteIds.size) {
        return makeResult(lens, highlightedNoteIds, new Set<string>(), totalCount, 'Sin preguntas abiertas');
      }
      const highlightedEdgeIds = edgesWithBothEnds(drawnGraph(), highlightedNoteIds);
      return makeResult(lens, highlightedNoteIds, highlightedEdgeIds, totalCount, null);
    }

    case 'relacionar': {
      const drawnEdges = drawnGraph();
      const connected = new Set<string>();
      for (const edge of drawnEdges) {
        if (noteIds.has(edge.sourceId)) connected.add(edge.sourceId);
        if (noteIds.has(edge.targetId)) connected.add(edge.targetId);
      }
      const highlightedNoteIds = new Set<string>();
      for (const note of notes) {
        if (connected.has(note.id)) highlightedNoteIds.add(note.id);
      }
      if (!highlightedNoteIds.size) {
        return makeResult(lens, highlightedNoteIds, new Set<string>(), totalCount, 'Sin conexiones todavía');
      }
      const highlightedEdgeIds = new Set<string>();
      for (const edge of drawnEdges) highlightedEdgeIds.add(edge.id);
      return makeResult(lens, highlightedNoteIds, highlightedEdgeIds, totalCount, null);
    }

    case 'recordar': {
      const now = input.now ?? Date.now();
      const highlightedNoteIds = new Set<string>();
      const entries: { id: string; ts: number }[] = [];
      for (const note of notes) {
        const ts = noteTimestamp(note);
        entries.push({ id: note.id, ts });
        if (now - ts >= SEVEN_DAYS_MS) highlightedNoteIds.add(note.id);
      }
      if (!highlightedNoteIds.size && entries.length) {
        // Sin notas de más de 7 días: se resalta el cuarto más antiguo, al menos una.
        entries.sort((a, b) => a.ts - b.ts || compareId(a.id, b.id));
        const count = Math.min(entries.length, Math.max(1, Math.ceil(entries.length * OLD_FRACTION)));
        for (const entry of entries.slice(0, count)) highlightedNoteIds.add(entry.id);
      }
      const highlightedEdgeIds = highlightedNoteIds.size
        ? edgesWithBothEnds(drawnGraph(), highlightedNoteIds)
        : new Set<string>();
      const hint = highlightedNoteIds.size === 0
        ? 'Sin pensamientos antiguos'
        : highlightedNoteIds.size === 1
          ? '1 pensamiento antiguo'
          : `${highlightedNoteIds.size} pensamientos antiguos`;
      return makeResult(lens, highlightedNoteIds, highlightedEdgeIds, totalCount, hint);
    }

    case 'enfocar': {
      const selected = new Set<string>();
      if (selectedIds) {
        for (const note of notes) {
          if (selectedIds.has(note.id)) selected.add(note.id);
        }
      }
      if (!selected.size) {
        return makeResult(lens, new Set<string>(), new Set<string>(), totalCount, 'Selecciona una nota para enfocar');
      }
      const neighbors = new Set<string>();
      const highlightedEdgeIds = new Set<string>();
      for (const edge of drawnGraph()) {
        const sourceSelected = selected.has(edge.sourceId);
        const targetSelected = selected.has(edge.targetId);
        if (!sourceSelected && !targetSelected) continue;
        highlightedEdgeIds.add(edge.id);
        if (!sourceSelected && noteIds.has(edge.sourceId)) neighbors.add(edge.sourceId);
        if (!targetSelected && noteIds.has(edge.targetId)) neighbors.add(edge.targetId);
      }
      const highlightedNoteIds = new Set<string>();
      for (const note of notes) {
        if (selected.has(note.id) || neighbors.has(note.id)) highlightedNoteIds.add(note.id);
      }
      return makeResult(lens, highlightedNoteIds, highlightedEdgeIds, totalCount, null);
    }

    default: {
      const unknown: never = lens;
      throw new Error(`Lente desconocida: ${String(unknown)}`);
    }
  }
}

/** true si `result` pertenece a la lente indicada y `id` es una nota o conexión resaltada. */
export function lensActiveOn(lens: LensId, result: LensResult, id: string): boolean {
  return result.lens === lens
    && (result.highlightedNoteIds.has(id) || result.highlightedEdgeIds.has(id));
}
