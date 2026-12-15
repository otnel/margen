import { describe, expect, test } from 'bun:test';
import { shouldDiscardDraft } from '../../src/features/editor/draftPolicy';

describe('safe editor dismissal', () => {
  test('discards only a blank, never-persisted draft without attachments', () => {
    expect(shouldDiscardDraft(' \n ', 0, false)).toBe(true);
    expect(shouldDiscardDraft('Idea', 0, false)).toBe(false);
    expect(shouldDiscardDraft('', 1, false)).toBe(false);
  });

  test('keeps existing notes even when text is empty', () => {
    expect(shouldDiscardDraft('', 0, true)).toBe(false);
    expect(shouldDiscardDraft('  ', 1, true)).toBe(false);
    expect(shouldDiscardDraft('Texto', 0, true)).toBe(false);
  });
});
