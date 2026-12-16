import { describe, expect, test } from 'bun:test';
import { anchorsForRange, blockRangeAt, resolveAnchorBlock } from '../../src/features/editor/anchorRecovery';
import { buildFlow } from '../../src/features/editor/editorFlow';
import {
  MARKDOWN_PARSE_CACHE_LIMIT,
  clearMarkdownCache,
  markdownCacheSize,
  parseMarkdownCached,
} from '../../src/features/editor/markdownCache';

describe('stable flow keys', () => {
  test('growing earlier text keeps later text block keys stable', () => {
    const before = buildFlow('Uno\n\nDos');
    const after = buildFlow('Uno con más texto\n\nDos');
    expect(before.map(b => b.key)).toEqual(['t:0', 't:1']);
    expect(after.map(b => b.key)).toEqual(['t:0', 't:1']);
    expect(before[1].markdown).toBe('Dos');
    expect(after[1].markdown).toBe('Dos');
    expect(after[1].start).toBeGreaterThan(before[1].start);
  });

  test('media keys use identity and occurrence and survive offset changes', () => {
    const media = (id: string) => `![margen](adjunto://${id})`;
    const source = `A\n\n${media('img')}\n\nB\n\n${media('img')}`;
    const flow = buildFlow(source);
    expect(flow.map(b => b.kind)).toEqual(['text', 'media', 'text', 'media']);
    expect(flow.map(b => b.key)).toEqual(['t:0', `m:img:0`, 't:1', 'm:img:1']);
    const grown = buildFlow(`A más largo\n\n${media('img')}\n\nB\n\n${media('img')}`);
    expect(grown.map(b => b.key)).toEqual(['t:0', `m:img:0`, 't:1', 'm:img:1']);
    expect(grown[1].start).toBeGreaterThan(flow[1].start);
  });
});

describe('anchor recovery after undo or external edits', () => {
  test('valid anchors resolve directly without recovery', () => {
    const anchors = { prefix: 'Hola ', suffix: '' };
    expect(resolveAnchorBlock('Hola mundo', anchors, { start: 0, end: 0 }))
      .toEqual({ range: { start: 5, end: 10 }, anchors, recovered: false });
  });

  test('invalid anchors recover the editable block containing the selection', () => {
    const before = 'Primero\n\nSegundo bloque';
    const anchors = anchorsForRange(before, { start: 9, end: before.length });
    const after = 'Primero cambió 🌎\n\nSegundo bloque';
    const caret = after.indexOf('Segundo') + 3;
    const result = resolveAnchorBlock(after, anchors, { start: caret, end: caret });
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start: after.indexOf('Segundo'), end: after.length });
    expect(result?.anchors).toEqual(anchorsForRange(after, result!.range));
  });

  test('UTF-16 offsets with emoji are preserved', () => {
    const source = '😀 intro\n\n🌎 fin';
    const start = source.indexOf('🌎');
    const selection = { start: start + 2, end: start + 2 };
    const result = resolveAnchorBlock(source, { prefix: 'otro', suffix: '' }, selection);
    expect(result?.recovered).toBe(true);
    expect(result?.range).toEqual({ start, end: source.length });
    expect(result?.range.start).toBe(source.length - '🌎 fin'.length);
  });

  test('selecting inside a gap picks the nearest editable block', () => {
    const source = 'A\n\nB';
    expect(blockRangeAt(source, { start: 2, end: 2 })).toEqual({ start: 0, end: 1 });
    expect(blockRangeAt(source, { start: 4, end: 4 })).toEqual({ start: 3, end: 4 });
  });

  test('media tokens are never recovered as editable text blocks', () => {
    const token = '![margen](adjunto://a)';
    expect(blockRangeAt(token, { start: 0, end: 0 })).toBeNull();
    const doc = `${token}\n\nHola`;
    const block = blockRangeAt(doc, { start: doc.indexOf('Hola') + 1, end: doc.indexOf('Hola') + 1 });
    expect(doc.slice(block!.start, block!.end)).toBe('Hola');
  });

  test('an empty document recovers an empty block', () => {
    const result = resolveAnchorBlock('', { prefix: 'antes', suffix: 'después' }, { start: 0, end: 0 });
    expect(result).toEqual({
      range: { start: 0, end: 0 },
      anchors: { prefix: '', suffix: '' },
      recovered: true,
    });
  });
});

describe('markdown parse cache', () => {
  test('reuses parsed blocks and bounds memory with LRU eviction', () => {
    clearMarkdownCache();
    const first = parseMarkdownCached('# Uno');
    expect(parseMarkdownCached('# Uno')).toBe(first);
    for (let i = 0; i < MARKDOWN_PARSE_CACHE_LIMIT; i++) parseMarkdownCached(`nota ${i}`);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
    expect(parseMarkdownCached('# Uno')).not.toBe(first);
    expect(markdownCacheSize()).toBe(MARKDOWN_PARSE_CACHE_LIMIT);
  });
});
