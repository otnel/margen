export type EditorToolbarMode = 'hidden' | 'writing' | 'format' | 'media';

/** Only one tool surface can be active; reading always wins. */
export function editorToolbarMode(state: {
  preview: boolean; selectedMedia: boolean; format: boolean; writing: boolean;
}): EditorToolbarMode {
  if (state.preview) return 'hidden';
  if (state.selectedMedia) return 'media';
  if (state.format) return 'format';
  return state.writing ? 'writing' : 'hidden';
}
