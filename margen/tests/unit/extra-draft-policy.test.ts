import { describe, expect, test } from 'bun:test';
import { shouldDiscardDraft } from '../../src/features/editor/draftPolicy';

describe('shouldDiscardDraft extra boundaries', () => {
  test('discards an empty or whitespace-only new draft without attachments', () => {
    for (const body of ['', ' ', '\n\t\r', '  　', '﻿']) {
      expect(shouldDiscardDraft(body, 0, false)).toBe(true);
    }
  });

  test('keeps a new draft whenever non-whitespace content exists', () => {
    for (const body of ['0', 'a', '.', '# Título', '![margen](adjunto://att_1)', '- [ ] tarea']) {
      expect(shouldDiscardDraft(body, 0, false)).toBe(false);
    }
  });

  test('keeps a new draft with any attachment count', () => {
    expect(shouldDiscardDraft('', 1, false)).toBe(false);
    expect(shouldDiscardDraft('   \n', 1, false)).toBe(false);
    expect(shouldDiscardDraft('', 2, false)).toBe(false);
    expect(shouldDiscardDraft('texto', 5, false)).toBe(false);
  });

  test('never discards a persisted note regardless of content or attachments', () => {
    for (const body of ['', ' \n ', 'texto', '![margen](adjunto://a)']) {
      for (const attachmentCount of [0, 1, 3]) {
        expect(shouldDiscardDraft(body, attachmentCount, true)).toBe(false);
      }
    }
  });

  test('is deterministic for repeated calls', () => {
    expect(shouldDiscardDraft(' \t', 0, false)).toBe(true);
    expect(shouldDiscardDraft(' \t', 0, false)).toBe(true);
    expect(shouldDiscardDraft('texto', 0, false)).toBe(false);
    expect(shouldDiscardDraft(' \t', 0, true)).toBe(false);
  });
});
