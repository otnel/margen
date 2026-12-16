import React, { useMemo, useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { useToast } from '@/components/Toast';
import { useDialog } from '@/components/Dialog';
import { outlineFromBody } from '@/domain/knowledge';
import { SearchSheet } from '@/features/search/SearchSheet';
import { ConnectSheet } from '@/features/graph/ConnectSheet';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { useNoteDocument } from '@/features/editor/screen/useNoteDocument';
import { useNoteMedia } from '@/features/editor/screen/useNoteMedia';
import { useEditorUiState } from '@/features/editor/screen/useEditorUiState';
import { useEditorKeyboard } from '@/features/editor/screen/useEditorKeyboard';
import { useWritingTrigger } from '@/features/editor/screen/useWritingTrigger';
import { useNoteEditorHandlers } from '@/features/editor/screen/useNoteEditorHandlers';
import { EditorHeader } from '@/features/editor/screen/EditorHeader';
import { EditorBanners } from '@/features/editor/screen/EditorBanners';
import { EditorLoading } from '@/features/editor/screen/EditorLoading';
import { NoteEditorBody, type EditorInputHandle } from '@/features/editor/screen/NoteEditorBody';
import { EditorFooterBar } from '@/features/editor/screen/EditorFooterBar';
import { NoteMenuSheet } from '@/features/editor/screen/NoteMenuSheet';
import { NoteInfoSheet } from '@/features/editor/screen/NoteInfoSheet';
import { NoteOutlineSheet } from '@/features/editor/screen/NoteOutlineSheet';
import { ImageViewer } from '@/features/editor/screen/ImageViewer';
function paramValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default function NoteEditorScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme(); const c = theme.colors;
  const { showToast } = useToast();
  const dialog = useDialog();
  const params = useLocalSearchParams<{ id: string; workspaceId?: string; nuevo?: string; origen?: string; x?: string; y?: string }>();
  const noteId = paramValue(params.id) ?? '';
  const doc = useNoteDocument({
    noteId,
    workspaceIdParam: paramValue(params.workspaceId) ?? '',
    xParam: paramValue(params.x),
    yParam: paramValue(params.y),
  });
  const editorRef = useRef<InlineEditorHandle>(null);
  const inputRef = useRef<EditorInputHandle>(null);
  const ui = useEditorUiState();
  const media = useNoteMedia({
    noteId, doc, loaded: doc.loaded, previewMode: ui.previewMode, sourceMode: ui.sourceMode,
    editorRef, closeSheets: ui.closeSheets, onCloseFormat: ui.closeFormat,
  });
  const { bottomInset } = useEditorKeyboard(insets.bottom, ui.closeFormat);
  const { trigger, dismiss: dismissTrigger } = useWritingTrigger({
    body: doc.body, cursor: doc.cursor,
    enabled: ui.inputFocused && !ui.previewMode && !ui.sheet && !ui.tag,
  });
  const actions = useNoteEditorHandlers({ noteId, doc, media, ui, editorRef, inputRef, router, dialog, showToast });
  const outlineHeadings = useMemo(() => outlineFromBody(doc.body), [doc.body]);
  if (!doc.loaded) return <EditorLoading loadError={doc.loadError} onBack={doc.leaveScreen} />;

  const isNewDraft = paramValue(params.nuevo) === '1' || !doc.existingNote;
  const backIcon = Platform.OS === 'ios' ? (params.origen ? 'chevron-left' : 'chevron-down') : 'arrow-left';
  const backLabel = params.origen ? 'Volver a la nota' : 'Volver al lienzo';
  return (
    <KeyboardAvoidingView style={[styles.root, { backgroundColor: c.canvas }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={{ paddingTop: insets.top + 4, paddingLeft: insets.left, paddingRight: insets.right, flex: 1 }}>
        <EditorHeader
          previewMode={ui.previewMode} backIcon={backIcon} backLabel={backLabel} onBack={() => void doc.handleBack()}
          saveState={doc.saveState} canUndo={doc.canUndo} canRedo={doc.canRedo}
          onUndo={doc.performUndo} onRedo={doc.performRedo}
          onExitPreview={() => ui.setPreviewMode(false)} onOpenMenu={() => ui.setSheet('menu')}
        />
        <EditorBanners
          saveError={doc.saveError} actionError={media.actionError}
          onRetry={() => void doc.kickSave()} onDismissAction={media.clearActionError}
        />
        <NoteEditorBody
          doc={doc} media={media} ui={ui} actions={actions} theme={theme}
          editorRef={editorRef} inputRef={inputRef} insetsBottom={insets.bottom} isNewDraft={isNewDraft}
        />
        <EditorFooterBar
          noteId={noteId} doc={doc} media={media} ui={ui} actions={actions} theme={theme}
          bottomInset={bottomInset} trigger={trigger} onDismissTrigger={dismissTrigger}
        />
      </View>
      <SearchSheet
        visible={!!ui.tag} initialTag={ui.tag ?? undefined} workspaceId={doc.workspaceId}
        onClose={() => ui.setTag(null)} onPick={note => void actions.openLink('note', note.id)}
      />
      <NoteMenuSheet
        sheet={ui.sheet} previewMode={ui.previewMode} sourceMode={ui.sourceMode}
        canUndo={doc.canUndo} canRedo={doc.canRedo} retainedMedia={media.retainedMedia} onClose={ui.closeSheets}
        onTogglePreview={actions.togglePreview} onFormat={actions.openFormat} onToggleSource={actions.toggleSource}
        onFinishBlock={actions.finishBlock} onImage={() => void media.handleAttachImage()} onFile={() => void media.handleAttachFile()}
        onSketch={() => void media.openNewSketch()} onConnect={() => void actions.openConnect()}
        onUndo={() => { doc.performUndo(); ui.closeSheets(); }} onRedo={() => { doc.performRedo(); ui.closeSheets(); }} onOpenRetained={() => ui.setSheet('retained-media')}
        onDelete={actions.requestDeleteNote} onRecover={media.recoverMedia} onPurge={media.purgeMedia}
        outlineHeadings={outlineHeadings}
        onOpenTemplates={actions.openTemplates} onOpenInfo={actions.openNoteInfo} onOpenOutline={actions.openOutline}
        onInsertTemplate={actions.applyTemplate} onCopyMarkdown={() => void actions.copyMarkdown()}
        onInsertDate={actions.insertTodayDate} onDuplicate={() => void actions.duplicateNote()}
      />
      <NoteOutlineSheet
        visible={ui.sheet === 'outline'} headings={outlineHeadings} onClose={ui.closeSheets}
      />
      <NoteInfoSheet
        visible={ui.sheet === 'note-info'} body={doc.body} noteId={noteId} workspaceId={doc.workspaceId}
        onClose={ui.closeSheets}
        onOpenNote={(targetId) => { ui.closeSheets(); void actions.openLink('note', targetId); }}
      />
      <ConnectSheet
        visible={ui.sheet === 'connect' && !!actions.connectState} onClose={ui.closeSheets}
        workspaceId={doc.workspaceId} sourceId={actions.connectState?.sourceId ?? noteId}
        notes={actions.connectData.notes} edges={actions.connectData.edges}
        onConnected={() => showToast('Conexión guardada.')}
      />
      <ImageViewer attachment={media.previewAttachment} onClose={media.closePreview} onShare={(att) => void media.shareAttachment(att)} />
      {media.busyLabel ? (
        <View style={[styles.busyOverlay, { backgroundColor: c.backdrop }]}>
          <View style={[styles.busyCard, { backgroundColor: c.surface, borderColor: c.divider }]} accessibilityLiveRegion="polite">
            <ActivityIndicator color={c.muted} />
            <Text style={[theme.typography.label, { color: c.text, marginTop: 10 }]}>{media.busyLabel}</Text>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  busyOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  busyCard: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 20, alignItems: 'center', minWidth: 200 },
});
