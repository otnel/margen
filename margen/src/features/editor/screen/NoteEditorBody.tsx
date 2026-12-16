import React, { type ComponentRef, type RefObject } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { Theme } from '@/design/theme';
import { layout, spacing } from '@/design/tokens';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { InlineMarkdownEditor } from '@/features/editor/InlineMarkdownEditor';
import { MarkdownPreview } from '@/features/editor/MarkdownPreview';
import type { NoteDocumentApi } from './useNoteDocument';
import type { NoteMediaApi } from './useNoteMedia';
import type { EditorUiState } from './useEditorUiState';
import type { NoteEditorHandlers } from './useNoteEditorHandlers';
import { RelationLink } from './RelationLink';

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
  /** Abre la hoja de conexiones desde el enlace posterior al contenido. */
  onConnect?: () => void;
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
  onConnect,
}: NoteEditorBodyProps) {
  const c = theme.colors;
  // El enlace para relacionar pensamientos pertenece a la edición en vivo:
  // se omite en vista previa, Markdown fuente, hojas abiertas o notas vacías.
  const showRelation = !!onConnect && !ui.previewMode && !ui.sourceMode
    && !ui.sheet && !ui.tag && doc.body.trim().length > 0;
  const liveEditor = (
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
  );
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
        <>
          <View style={showRelation ? styles.liveFlow : styles.liveFlowFill}>{liveEditor}</View>
          {showRelation && onConnect ? <RelationLink onPress={onConnect} /> : null}
        </>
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
  editorInner: {
    maxWidth: layout.maxReadingColumn,
    width: '100%',
    flexGrow: 1,
    alignSelf: 'center',
    paddingHorizontal: layout.editorPadding,
    paddingTop: spacing.md,
  },
  liveFlow: { width: '100%' },
  // Sin enlace de relación se conserva el área táctil amplia para seguir escribiendo.
  liveFlowFill: { flexGrow: 1, width: '100%' },
  noteInput: { minHeight: 240, padding: 0 },
});
