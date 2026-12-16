import { findMediaRanges } from '../../domain/mediaTokens';
import { markdownRanges } from './sourceRanges';

export interface FlowBlock {
  key: string;
  kind: 'text' | 'media';
  start: number;
  end: number;
  markdown?: string;
  attachmentId?: string;
  widthScale?: number;
}

/**
 * Flujo estable del documento: los bloques de texto usan su ordinal (no sus
 * offsets) y los medios su identidad con ocurrencia, para no remontar bloques
 * posteriores cuando crece el texto anterior.
 */
export function buildFlow(value: string): FlowBlock[] {
  const media = findMediaRanges(value);
  const blocks: FlowBlock[] = [];
  let textOrdinal = 0;
  const pushText = (start: number, end: number) => {
    if (end <= start) return;
    const chunk = value.slice(start, end);
    if (!chunk.trim()) return;
    for (const r of markdownRanges(chunk)) {
      if (r.end <= r.start) continue;
      blocks.push({
        key: `t:${textOrdinal}`,
        kind: 'text',
        start: start + r.start,
        end: start + r.end,
        markdown: chunk.slice(r.start, r.end),
      });
      textOrdinal += 1;
    }
  };
  let cursor = 0;
  const occurrences = new Map<string, number>();
  for (const m of media) {
    const occurrence = occurrences.get(m.attachmentId) ?? 0;
    occurrences.set(m.attachmentId, occurrence + 1);
    pushText(cursor, m.start);
    blocks.push({
      key: `m:${m.attachmentId}:${occurrence}`,
      kind: 'media',
      start: m.start,
      end: m.end,
      attachmentId: m.attachmentId,
      widthScale: m.widthScale,
    });
    cursor = m.end;
  }
  pushText(cursor, value.length);
  return blocks;
}
