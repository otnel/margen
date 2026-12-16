import { describe, expect, test } from 'bun:test';
import { editorToolbarMode, type EditorToolbarMode } from '../../src/features/editor/toolbarPolicy';

const toolbarModes: EditorToolbarMode[] = ['hidden', 'writing', 'format', 'media'];

describe('editorToolbarMode precedence matrix', () => {
  test('maps all 16 boolean combinations according to precedence', () => {
    let combinations = 0;
    for (const preview of [false, true]) {
      for (const selectedMedia of [false, true]) {
        for (const format of [false, true]) {
          for (const writing of [false, true]) {
            const expected: EditorToolbarMode = preview
              ? 'hidden'
              : selectedMedia
                ? 'media'
                : format
                  ? 'format'
                  : writing
                    ? 'writing'
                    : 'hidden';
            const actual = editorToolbarMode({ preview, selectedMedia, format, writing });
            expect(actual).toBe(expected);
            expect(toolbarModes).toContain(actual);
            combinations++;
          }
        }
      }
    }
    expect(combinations).toBe(16);
  });

  test('preview wins over every combination of the other flags', () => {
    for (const selectedMedia of [false, true]) {
      for (const format of [false, true]) {
        for (const writing of [false, true]) {
          expect(editorToolbarMode({ preview: true, selectedMedia, format, writing })).toBe('hidden');
        }
      }
    }
  });

  test('media selection wins over formatting and writing but not preview', () => {
    for (const format of [false, true]) {
      for (const writing of [false, true]) {
        expect(editorToolbarMode({ preview: false, selectedMedia: true, format, writing })).toBe('media');
        expect(editorToolbarMode({ preview: true, selectedMedia: true, format, writing })).toBe('hidden');
      }
    }
  });

  test('format wins over writing but not media or preview', () => {
    for (const selectedMedia of [false, true]) {
      for (const writing of [false, true]) {
        const expected: EditorToolbarMode = selectedMedia ? 'media' : 'format';
        expect(editorToolbarMode({ preview: false, selectedMedia, format: true, writing })).toBe(expected);
      }
    }
    for (const writing of [false, true]) {
      expect(editorToolbarMode({ preview: true, selectedMedia: false, format: true, writing })).toBe('hidden');
    }
  });

  test('writing only surfaces when no higher-priority mode is active', () => {
    expect(editorToolbarMode({ preview: false, selectedMedia: false, format: false, writing: true })).toBe('writing');
    expect(editorToolbarMode({ preview: false, selectedMedia: false, format: false, writing: false })).toBe('hidden');
  });

  test('does not mutate the state object', () => {
    const state = Object.freeze({ preview: false, selectedMedia: false, format: true, writing: true });
    expect(editorToolbarMode(state)).toBe('format');
    expect(state).toEqual({ preview: false, selectedMedia: false, format: true, writing: true });
  });
});
