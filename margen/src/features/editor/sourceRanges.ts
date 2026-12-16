import { documentNewline, scanDocumentLines } from '../../domain/mediaTokens';

/** Source ranges keep Markdown and line endings intact. Formatting is never serialized from a preview. */
export interface SourceRange { start: number; end: number }

export function markdownRanges(source: string): SourceRange[] {
  if (!source.length) return [{ start: 0, end: 0 }];
  const ranges: SourceRange[] = [];
  let start = 0, lastContentEnd = 0;
  scanDocumentLines(source, item => {
    if (item.kind === 'text' && !item.line.trim()) {
      if (lastContentEnd > start) ranges.push({ start, end: lastContentEnd });
      start = item.end;
      lastContentEnd = start;
    } else {
      lastContentEnd = item.end - item.newline.length;
    }
  });
  if (lastContentEnd > start) ranges.push({ start, end: lastContentEnd });
  return ranges.length ? ranges : [{ start: 0, end: source.length }];
}

export function replaceSourceRange(source: string, range: SourceRange, text: string): string {
  if (range.start < 0 || range.end < range.start || range.end > source.length) throw new RangeError('Invalid Markdown range');
  return source.slice(0, range.start) + text + source.slice(range.end);
}

export function rangeFromAnchors(source: string, prefix: string, suffix: string): SourceRange | null {
  if (prefix.length + suffix.length > source.length || !source.startsWith(prefix) || !source.endsWith(suffix)) return null;
  return { start: prefix.length, end: source.length - suffix.length };
}

/** Insert a paragraph only when the user types, preserving existing bytes and newline convention. */
export function paragraphInsertion(source: string, offset: number, text: string): { source: string; range: SourceRange } {
  const at = Math.max(0, Math.min(source.length, offset));
  const before = source.slice(0, at), after = source.slice(at);
  const newline = documentNewline(source);
  const prefix = !before || before.endsWith(newline+newline) ? '' : before.endsWith(newline) ? newline : newline+newline;
  const suffix = !after || after.startsWith(newline+newline) ? '' : after.startsWith(newline) ? newline : newline+newline;
  const start = at + prefix.length;
  return {source: before+prefix+text+suffix+after, range:{start,end:start+text.length}};
}

/** A new edit after undo/redo must fork history even within the typing interval. */
export function shouldStartUndoGroup(now: number, lastPush: number, undoCount: number, hasRedo: boolean): boolean {
  return hasRedo || undoCount === 0 || lastPush === 0 || now-lastPush > 700;
}
