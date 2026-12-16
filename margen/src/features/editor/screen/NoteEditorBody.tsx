import React, { type ComponentRef, type RefObject } from 'react';
import { ScrollView, StyleSheet, TextInput } from 'react-native';
import type { Theme } from '@/design/theme';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { InlineMarkdownEditor } from '@/features/editor/InlineMarkdownEditor';
import { MarkdownPreview } from '@/features/editor/MarkdownPreview';
import type { NoteDocumentApi } from './useNoteDocument';
import type { NoteMediaApi } from './useNoteMedia';
import type { EditorUiState } from './useEditorUiState';
import type { NoteEditorHandlers } from './useNoteEditorHandlers';

export type EditorInputHandle = ComponentRef<typeof TextInput>;
export type EditorInputRef = RefObject<EditorInputHandle | null>;

export interface NoteEditorBodyProps {
  doc: NoteDocumentApi;
  media: NoteMediaApi;
  ui: EditorUiState;
  actions: NoteEditorHandlers;
  theme: Theme;
  editorRef: RefObject<InlineEditorHandle | null>;
  inputRef: EditorInputRef;
  insetsBottom: number;
  isNewDraft: boolean;
}

/** Superficie de lectura/edición: vista previa, bloques en vivo o Markdown completo. */
export function NoteEditorBody({
  doc,
  media,
  ui,
  actions,
  theme,
  editorRef,
  inputRef,
  insetsBottom,
  isNewDraft,
}: NoteEditorBodyProps) {
  const c = theme.colors;
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.editorInner, { paddingBottom: Math.max(insetsBottom, 24) + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      {ui.previewMode ? (
        <MarkdownPreview
          markdown={doc.body}
          theme={theme}
          openLink={actions.openLink}
          onToggleTask={actions.toggleTask}
          renderMedia={media.renderMediaReadOnly}
        />
      ) : !ui.sourceMode ? (
        <InlineMarkdownEditor
          ref={editorRef}
          value={doc.body}
          theme={theme}
          autoFocus={isNewDraft && !doc.body}
          openLink={actions.openLink}
          onToggleTask={actions.toggleTask}
          onEdit={doc.applyDocumentEdit}
          selection={doc.forcedSelection ?? undefined}
          onChange={doc.handleChangeText}
          onSelection={doc.handleSelection}
          renderMedia={media.renderMedia}
          onFocus={actions.handleEditorFocus}
          onBlur={actions.handleEditorBlur}
        />
      ) : (
        <TextInput
          ref={inputRef}
          multiline
          value={doc.body}
          onChangeText={doc.handleChangeText}
          onFocus={actions.handleEditorFocus}
          onBlur={actions.handleEditorBlur}
          onSelectionChange={(e) => doc.handleSelection(e.nativeEvent.selection)}
          selection={doc.forcedSelection ?? undefined}
          placeholder="Escribe o usa / para ver comandos"
          placeholderTextColor={c.muted}
          style={[theme.typography.noteBody, styles.noteInput, { color: c.text, flexGrow: 1 }]}
          autoFocus={isNewDraft && !doc.body}
          scrollEnabled={false}
          textAlignVertical="top"
          accessibilityLabel="Contenido de la nota"
          accessibilityHint="Escribe en Markdown. Los cambios se guardan automáticamente."
          testID="editor-input"
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  editorInner: { maxWidth: 720, width: '100%', flexGrow: 1, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 24 },
  noteInput: { minHeight: 240, padding: 0 },
});
