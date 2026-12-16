import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Theme } from '@/design/theme';
import { spacing } from '@/design/tokens';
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
import { DetachActionBar } from './DetachActionBar';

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
  /** Texto seleccionado vigente para desprender; null si no hay selección visible. */
  selectionFragment?: string | null;
  /** Evita dobles envíos mientras se crea la nota desprendida. */
  detaching?: boolean;
  onDetachSelection?: () => void;
}

/**
 * Fila contextual: sugerencias de escritura, herramientas de formato/medios y,
 * cuando hay selección en edición en vivo, la acción de desprender encima.
 */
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
  selectionFragment,
  detaching = false,
  onDetachSelection,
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
      <View style={[styles.footer, { paddingBottom: bottomInset }]}>
        <WritingBar
          key={writingBarKey(noteId, trigger)}
          trigger={trigger}
          body={doc.body}
          workspaceId={doc.workspaceId}
          noteId={noteId}
          bottomInset={0}
          onDismiss={onDismissTrigger}
          onApply={actions.applyWritingEdit}
        />
      </View>
    );
  }
  // Desprender pertenece solo a la edición en vivo y cede ante cualquier otra
  // superficie contextual (formato, medio, hojas, etiquetas o sugerencias).
  const showDetach = !!selectionFragment && !!selectionFragment.trim() && !!onDetachSelection
    && !ui.previewMode && !ui.sourceMode && !ui.sheet && !ui.tag
    && !trigger && !ui.formatOpen && !media.selectedMedia;
  const detachBar = showDetach && selectionFragment && onDetachSelection ? (
    <DetachActionBar fragment={selectionFragment} busy={detaching} onDetach={onDetachSelection} />
  ) : null;
  const showToolbar = toolbarMode !== 'hidden' && !ui.sheet;
  if (!showToolbar && !detachBar) return null;
  return (
    <View style={[styles.footer, { paddingBottom: bottomInset }]}>
      {detachBar}
      {showToolbar ? (
        <EditorToolbar
          mode={toolbarMode}
          theme={theme}
          bottomInset={0}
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
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // La barra flotante se apoya sobre el lienzo; el inset inferior se aplica
  // aquí para que la píldora no incluya el área segura en su superficie.
  footer: {
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
});
