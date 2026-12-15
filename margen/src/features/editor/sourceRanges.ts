/** Source ranges keep Markdown and line endings intact. Formatting is never serialized from a preview. */
export interface SourceRange { start: number; end: number }

export function markdownRanges(source: string): SourceRange[] {
  if (!source.length) return [{ start: 0, end: 0 }];
  const ranges: SourceRange[] = [];
  let start = 0, offset = 0, fence: { marker: string; count: number } | null = null;
  let lastContentEnd = 0;
  for (const line of source.match(/[^\r\n]*(?:\r\n|\n|\r|$)/g) ?? []) {
    if (!line.length) continue;
    const text = line.replace(/(?:\r\n|\n|\r)$/, '');
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (fence) {
      if (marker && marker[1][0] === fence.marker && marker[1].length >= fence.count && !marker[2].trim()) fence = null;
      lastContentEnd = offset + text.length;
    } else if (marker) {
      fence = { marker: marker[1][0], count: marker[1].length };
      lastContentEnd = offset + text.length;
    } else if (!text.trim()) {
      if (lastContentEnd > start) ranges.push({ start, end: lastContentEnd });
      start = offset + line.length;
      lastContentEnd = start;
    } else {
      lastContentEnd = offset + text.length;
    }
    offset += line.length;
  }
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
