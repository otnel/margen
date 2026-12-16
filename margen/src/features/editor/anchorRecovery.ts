import { findMediaRanges } from '../../domain/mediaTokens';
import { markdownRanges, rangeFromAnchors, type SourceRange } from './sourceRanges';

export interface EditorAnchors {
  prefix: string;
  suffix: string;
}

export interface AnchorResolution {
  range: SourceRange;
  anchors: EditorAnchors;
  /** Los anclajes originales ya no coinciden; el bloque se recuperó desde la selección. */
  recovered: boolean;
}

function clampRange(source: string, range: SourceRange): SourceRange {
  const start = Math.max(0, Math.min(source.length, Math.min(range.start, range.end)));
  const end = Math.max(start, Math.min(source.length, Math.max(range.start, range.end)));
  return { start, end };
}

export function anchorsForRange(source: string, range: SourceRange): EditorAnchors {
  const safe = clampRange(source, range);
  return { prefix: source.slice(0, safe.start), suffix: source.slice(safe.end) };
}

/** Bloques de texto editables delimitados por líneas en blanco, sin tokens de medio. */
export function editableTextRanges(source: string): SourceRange[] {
  const media = findMediaRanges(source);
  return markdownRanges(source).filter(
    range => !media.some(item => range.start >= item.start && range.end <= item.end),
  );
}

/** Bloque editable que contiene la selección (o el más cercano si cae en un separador). */
export function blockRangeAt(source: string, selection: SourceRange): SourceRange | null {
  const ranges = editableTextRanges(source);
  if (!ranges.length) return null;
  const at = clampRange(source, selection).start;
  const direct = ranges.find(range => at >= range.start && at <= range.end);
  if (direct) return direct;
  let best = ranges[0];
  let bestDistance = Infinity;
  for (const range of ranges) {
    const distance = at < range.start ? range.start - at : at > range.end ? at - range.end : 0;
    if (distance < bestDistance) {
      best = range;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Resuelve el bloque activo desde sus anclajes. Si un deshacer, rehacer o edición
 * externa invalida los anclajes, recupera el bloque que contiene la selección vigente
 * sin remontar el campo de edición. Los índices son siempre UTF-16.
 */
export function resolveAnchorBlock(
  source: string,
  anchors: EditorAnchors | null,
  selection?: SourceRange | null,
): AnchorResolution | null {
  if (!anchors) return null;
  const direct = rangeFromAnchors(source, anchors.prefix, anchors.suffix);
  if (direct) return { range: direct, anchors, recovered: false };
  if (!selection) return null;
  const block = blockRangeAt(source, selection);
  if (!block) return null;
  return { range: block, anchors: anchorsForRange(source, block), recovered: true };
}
