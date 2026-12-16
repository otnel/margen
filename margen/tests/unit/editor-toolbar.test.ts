import { expect, test } from 'bun:test';
import { editorToolbarMode } from '../../src/features/editor/toolbarPolicy';

test('reading and inactive paper never show tools', () => {
  expect(editorToolbarMode({ preview:true, selectedMedia:true, format:true, writing:true })).toBe('hidden');
  expect(editorToolbarMode({ preview:false, selectedMedia:false, format:false, writing:false })).toBe('hidden');
});
test('media selection takes precedence over stale keyboard and formatting state', () => {
  expect(editorToolbarMode({ preview:false, selectedMedia:true, format:true, writing:true })).toBe('media');
  expect(editorToolbarMode({ preview:false, selectedMedia:true, format:false, writing:false })).toBe('media');
});
test('format replaces writing tools instead of stacking another row', () => {
  expect(editorToolbarMode({ preview:false, selectedMedia:false, format:true, writing:true })).toBe('format');
  expect(editorToolbarMode({ preview:false, selectedMedia:false, format:false, writing:true })).toBe('writing');
});
