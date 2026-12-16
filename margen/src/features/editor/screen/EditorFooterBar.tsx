import React, { useMemo } from 'react';
import type { Theme } from '@/design/theme';
import { EditorToolbar } from '@/features/editor/EditorToolbar';
import { WritingBar } from '@/features/editor/WritingBar';
import type { Trigger } from '@/features/editor/commands';
import { editorToolbarMode } from '@/features/editor/toolbarPolicy';
import { moveMediaBlock } from '@/features/editor/mediaInteraction';
import type { NoteDocumentApi } from './useNoteDocument';
import type { NoteMediaApi } from './useNoteMedia';
import type { EditorUiState } from './useEditorUiState';
import type { NoteEditorHandlers } from './useNoteEditorHandlers';
import { writingBarKey } from './useWritingTrigger';

export interface EditorFooterBarProps {
  noteId: string;
  doc: NoteDocumentApi;
  media: NoteMediaApi;
  ui: EditorUiState;
  actions: NoteEditorHandlers;
  theme: Theme;
  bottomInset: number;
  trigger: Trigger | null;
  onDismissTrigger: () => void;
}

/** Fila contextual única: sugerencias de escritura o herramientas de formato/medios. */
export function EditorFooterBar({
  noteId,
  doc,
  media,
  ui,
  actions,
  theme,
  bottomInset,
  trigger,
  onDismissTrigger,
}: EditorFooterBarProps) {
  const toolbarMode = editorToolbarMode({
    preview: ui.previewMode,
    selectedMedia: !!media.selectedMedia,
    format: ui.formatOpen,
    writing: ui.inputFocused,
  });
  const selected = media.selectedMedia;
  const selectedId = selected?.id ?? null;
  // El cuerpo cambia con cada tecleo: mover un medio se calcula una vez por
  // (cuerpo, medio seleccionado) y no dos veces en cada render.
  const canMoveMedia = useMemo(() => {
    if (!selectedId) return { up: false, down: false };
    const body = doc.body;
    return {
      up: moveMediaBlock(body, selectedId, -1) !== body,
      down: moveMediaBlock(body, selectedId, 1) !== body,
    };
  }, [doc.body, selectedId]);

  if (trigger) {
    return (
      <WritingBar
        key={writingBarKey(noteId, trigger)}
        trigger={trigger}
        body={doc.body}
        workspaceId={doc.workspaceId}
        noteId={noteId}
        bottomInset={bottomInset}
        onDismiss={onDismissTrigger}
        onApply={actions.applyWritingEdit}
      />
    );
  }
  if (toolbarMode === 'hidden' || ui.sheet) return null;
  return (
    <EditorToolbar
      mode={toolbarMode}
      theme={theme}
      bottomInset={bottomInset}
      onToggleFormat={actions.toggleFormat}
      onFormat={actions.applyFormat}
      onImage={() => void media.handleAttachImage()}
      onFile={() => void media.handleAttachFile()}
      onSketch={() => void media.openNewSketch()}
      onConnect={() => void actions.openConnect()}
      onDone={actions.handleToolbarDone}
      media={selected ? {
        kind: selected.kind,
        canMoveUp: canMoveMedia.up,
        canMoveDown: canMoveMedia.down,
        onOpen: () => media.openAttachment(selected),
        onMove: (direction) => media.moveMedia(selected.id, direction),
        onContinue: () => media.continueAfterMedia(selected.id),
        onRemove: () => media.detachMedia(selected),
      } : undefined}
    />
  );
}
