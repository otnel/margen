import { describe, expect, test } from 'bun:test';
import { applyDocumentChange, documentChange } from '../../src/domain/documentOperations';

const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;
const splitsPairAt = (text: string, at: number) =>
  at > 0 && at < text.length && isHigh(text.charCodeAt(at - 1)) && isLow(text.charCodeAt(at));

describe('documentChange branches', () => {
  test('identical inputs including empty produce null', () => {
    expect(documentChange('', '')).toBeNull();
    expect(documentChange('texto', 'texto')).toBeNull();
    expect(documentChange('😀\r\n', '😀\r\n')).toBeNull();
  });

  test('pure insertions and deletions trim to the exact boundary', () => {
    expect(documentChange('', 'abc')).toEqual({ start: 0, removed: '', inserted: 'abc' });
    expect(documentChange('abc', '')).toEqual({ start: 0, removed: 'abc', inserted: '' });
    expect(documentChange('abc', 'Xabc')).toEqual({ start: 0, removed: '', inserted: 'X' });
    expect(documentChange('abc', 'abcX')).toEqual({ start: 3, removed: '', inserted: 'X' });
    expect(documentChange('abc', 'bc')).toEqual({ start: 0, removed: 'a', inserted: '' });
    expect(documentChange('abc', 'ab')).toEqual({ start: 2, removed: 'c', inserted: '' });
    expect(documentChange('abc', 'abXc')).toEqual({ start: 2, removed: '', inserted: 'X' });
  });

  test('keeps the shared prefix and suffix around a replacement', () => {
    expect(documentChange('cabz', 'cxyz')).toEqual({ start: 1, removed: 'ab', inserted: 'xy' });
    expect(documentChange('prefix-OLD-suffix', 'prefix-NEW-suffix')).toEqual({
      start: 7,
      removed: 'OLD',
      inserted: 'NEW',
    });
    expect(documentChange('a\r\nb', 'a\nb')).toEqual({ start: 1, removed: '\r', inserted: '' });
  });

  test('widens to whole surrogate pairs when the prefix touches a pair', () => {
    // Both strings share the high surrogate at index 1; the common prefix stops
    // inside the pair and must move back to index 0.
    expect(documentChange('😀a', '😁a')).toEqual({ start: 0, removed: '😀', inserted: '😁' });
    expect(documentChange('a😀b', 'a😁b')).toEqual({ start: 1, removed: '😀', inserted: '😁' });
    // '😀' and '🠀' share the low surrogate DE00; the suffix walk stops inside
    // the pair and must move forward past the full pair.
    expect(documentChange('😀', '🠀')).toEqual({ start: 0, removed: '😀', inserted: '🠀' });
    expect(documentChange('x😀', 'x🠀')).toEqual({ start: 1, removed: '😀', inserted: '🠀' });
    expect(documentChange('a😀b', 'a🠀b')).toEqual({ start: 1, removed: '😀', inserted: '🠀' });
  });

  test('insertions and deletions adjacent to surrogate pairs stay on pair boundaries', () => {
    expect(documentChange('a😀b', 'a😀😁b')).toEqual({ start: 3, removed: '', inserted: '😁' });
    expect(documentChange('a😀b', 'ab')).toEqual({ start: 1, removed: '😀', inserted: '' });
    expect(documentChange('😀', '😀😀')).toEqual({ start: 2, removed: '', inserted: '😀' });
    expect(documentChange('😀', '😁😀')).toEqual({ start: 0, removed: '', inserted: '😁' });
  });

  test('every corpus pair round-trips with pair-safe shortest bounds', () => {
    const corpus = [
      '', 'a', 'ab', 'abc', 'x', '😀', '😁', '🠀', 'a😀', '😀b', 'a😀b', '😀😀',
      'x😁y', '👩🏽‍💻', 'line\r\nline', '![margen](adjunto://a?w=0.75)', '~~~\ncode\n~~~\n',
    ];
    for (const before of corpus) {
      for (const after of corpus) {
        const delta = documentChange(before, after);
        if (before === after) {
          expect(delta).toBeNull();
          continue;
        }
        expect(delta).not.toBeNull();
        if (!delta) continue;
        const beforeEnd = delta.start + delta.removed.length;
        const afterEnd = delta.start + delta.inserted.length;
        expect(Number.isInteger(delta.start)).toBe(true);
        expect(delta.start).toBeGreaterThanOrEqual(0);
        expect(beforeEnd).toBeLessThanOrEqual(before.length);
        expect(afterEnd).toBeLessThanOrEqual(after.length);
        expect(before.slice(delta.start, beforeEnd)).toBe(delta.removed);
        expect(after.slice(delta.start, afterEnd)).toBe(delta.inserted);
        expect(splitsPairAt(before, delta.start)).toBe(false);
        expect(splitsPairAt(before, beforeEnd)).toBe(false);
        expect(splitsPairAt(after, delta.start)).toBe(false);
        expect(splitsPairAt(after, afterEnd)).toBe(false);
        expect(applyDocumentChange(before, delta)).toBe(after);
        expect(applyDocumentChange(after, delta, true)).toBe(before);
      }
    }
  });
});

describe('applyDocumentChange validation and edges', () => {
  const replacement = { start: 1, removed: 'b', inserted: 'B' };

  test('applies forward and reverse replacements without touching other bytes', () => {
    expect(applyDocumentChange('abc', replacement)).toBe('aBc');
    expect(applyDocumentChange('aBc', replacement, true)).toBe('abc');
    expect(applyDocumentChange('a😀bc', { start: 3, removed: 'b', inserted: 'B' })).toBe('a😀Bc');
  });

  test('rejects non-integer, negative and out-of-range starts', () => {
    const invalidStarts = [-1, 4, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const start of invalidStarts) {
      expect(applyDocumentChange('abc', { start, removed: '', inserted: 'x' })).toBeNull();
    }
    expect(applyDocumentChange('abc', { start: 4, removed: 'c', inserted: 'C' })).toBeNull();
  });

  test('rejects removed text that mismatches the source or overruns it', () => {
    expect(applyDocumentChange('axc', replacement)).toBeNull();
    expect(applyDocumentChange('abc', { start: 0, removed: 'z', inserted: '' })).toBeNull();
    expect(applyDocumentChange('abc', { start: 2, removed: 'bc', inserted: 'x' })).toBeNull();
    expect(applyDocumentChange('abc', { start: 3, removed: 'x', inserted: 'X' })).toBeNull();
  });

  test('reverse verifies the inserted span is present before removing it', () => {
    expect(applyDocumentChange('abc', replacement, true)).toBeNull();
    expect(applyDocumentChange('aXx', replacement, true)).toBeNull();
    expect(applyDocumentChange('aBx', replacement, true)).toBe('abx');
    expect(applyDocumentChange('aBc', replacement, true)).toBe('abc');
  });

  test('supports empty spans at every valid boundary and whole-document spans', () => {
    for (let start = 0; start <= 3; start++) {
      expect(applyDocumentChange('abc', { start, removed: '', inserted: '' })).toBe('abc');
    }
    expect(applyDocumentChange('abc', { start: 0, removed: '', inserted: 'X' })).toBe('Xabc');
    expect(applyDocumentChange('abc', { start: 3, removed: '', inserted: 'X' })).toBe('abcX');
    expect(applyDocumentChange('abc', { start: 0, removed: 'abc', inserted: '' })).toBe('');
    expect(applyDocumentChange('abc', { start: 0, removed: 'abc', inserted: 'xyz' })).toBe('xyz');
  });

  test('reverse works for pure insertions and pure deletions', () => {
    const insertion = { start: 2, removed: '', inserted: 'XY' };
    expect(applyDocumentChange('ab', insertion)).toBe('abXY');
    expect(applyDocumentChange('abXY', insertion, true)).toBe('ab');
    const deletion = { start: 1, removed: 'bc', inserted: '' };
    expect(applyDocumentChange('abcd', deletion)).toBe('ad');
    expect(applyDocumentChange('ad', deletion, true)).toBe('abcd');
  });

  test('uses UTF-16 offsets for surrogate pairs', () => {
    const source = '😀x';
    const inserted = applyDocumentChange(source, { start: 2, removed: '', inserted: '😁' });
    expect(inserted).toBe('😀😁x');
    const removed = applyDocumentChange(inserted!, { start: 0, removed: '😀', inserted: '' });
    expect(removed).toBe('😁x');
  });
});
