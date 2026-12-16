import React, { useCallback, useMemo, useRef } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { useToast } from '@/components/Toast';
import { useDialog } from '@/components/Dialog';
import { BusyOverlay } from '@/components/BusyOverlay';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { outlineFromBody } from '@/domain/knowledge';
import { SearchSheet } from '@/features/search/SearchSheet';
import { ConnectSheet } from '@/features/graph/ConnectSheet';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { editorToolbarMode } from '@/features/editor/toolbarPolicy';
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
    // La pantalla encadena prioridades propias para el back físico Android.
    handleHardwareBack: false,
  });
  const editorRef = useRef<InlineEditorHandle>(null);
  const inputRef = useRef<EditorInputHandle>(null);
  const ui = useEditorUiState();
  const media = useNoteMedia({
    noteId, doc, loaded: doc.loaded, previewMode: ui.previewMode, sourceMode: ui.sourceMode,
    editorRef, closeSheets: ui.closeSheets, onCloseFormat: ui.closeFormat,
    sheetOpen: !!ui.sheet,
  });
  const { bottomInset } = useEditorKeyboard(insets.bottom, ui.closeFormat);
  const { trigger, dismiss: dismissTrigger } = useWritingTrigger({
    body: doc.body, cursor: doc.cursor,
    // La barra de formato o de medios tiene prioridad sobre las sugerencias de
    // escritura: no se activa el disparador mientras sustituyen a la fila contextual.
    enabled: ui.inputFocused && !ui.previewMode && !ui.sheet && !ui.tag
      && !ui.formatOpen && !media.selectedMedia,
  });
  const actions = useNoteEditorHandlers({
    noteId, doc, media, ui, editorRef, inputRef, router, dialog, showToast,
    sheetOpen: !!ui.sheet || !!ui.tag,
  });
  const outlineHeadings = useMemo(() => outlineFromBody(doc.body), [doc.body]);

  const {
    sheet, tag, formatOpen, previewMode, sourceMode,
    closeSheets, closeFormat, setTag, setPreviewMode, setSourceMode,
  } = ui;
  const { previewAttachment, closePreview, selectedMedia, clearSelected } = media;
  const handleBack = doc.handleBack;
  const loaded = doc.loaded;
  // Fila contextual realmente visible, igual que la decide EditorFooterBar.
  const toolbarMode = editorToolbarMode({
    preview: previewMode,
    selectedMedia: !!selectedMedia,
    format: formatOpen,
    writing: ui.inputFocused,
  });

  // Atrás físico Android: primero cierra la UI contextual y solo al final sale.
  // El hook es solo Android y se registra mientras la pantalla tiene foco.
  const handleHardwareBack = useCallback((): boolean => {
    if (!loaded) return false;
    if (sheet) { closeSheets(); return true; }
    if (tag) { setTag(null); return true; }
    // La barra de escritura se pinta por delante de cualquier barra de herramientas.
    if (trigger) { dismissTrigger(); return true; }
    if (previewAttachment) { closePreview(); return true; }
    // Solo consumir formatOpen cuando la barra de formato es la superficie visible;
    // nunca un estado oculto por la vista previa o un medio seleccionado.
    if (formatOpen && toolbarMode === 'format') { closeFormat(); return true; }
    if (selectedMedia) { clearSelected(); return true; }
    if (previewMode) { setPreviewMode(false); return true; }
    if (sourceMode) { setSourceMode(false); return true; }
    // Sin UI contextual pendiente: vaciar guardado y volver (el retry queda en pantalla si falla).
    void handleBack();
    return true;
  }, [
    loaded, sheet, tag, trigger, dismissTrigger, previewAttachment, closePreview, formatOpen,
    toolbarMode, selectedMedia, clearSelected, previewMode, setPreviewMode, sourceMode,
    setSourceMode, handleBack, closeSheets, closeFormat, setTag,
  ]);
  useHardwareBack(handleHardwareBack, loaded);

  if (!loaded) {
    return <EditorLoading loadError={doc.loadError} onBack={doc.leaveScreen} onRetry={doc.retryLoad} />;
  }

  const isNewDraft = paramValue(params.nuevo) === '1' || !doc.existingNote;
  const backIcon = Platform.OS === 'ios' ? (params.origen ? 'chevron-left' : 'chevron-down') : 'arrow-left';
  const backLabel = params.origen ? 'Volver a la nota' : 'Volver al lienzo';
  return (
    <KeyboardAvoidingView style={[styles.root, { backgroundColor: c.canvas }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <BusyOverlay busyLabel={media.busyLabel}>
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
            onConnect={() => void actions.openConnect()}
          />
          <EditorFooterBar
            noteId={noteId} doc={doc} media={media} ui={ui} actions={actions} theme={theme}
            bottomInset={bottomInset} trigger={trigger} onDismissTrigger={dismissTrigger}
          />
        </View>
      </BusyOverlay>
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
        onSheetHidden={ui.onSheetHidden}
      />
      <NoteOutlineSheet
        visible={ui.sheet === 'outline'} headings={outlineHeadings} onClose={ui.closeSheets}
        onSheetHidden={ui.onSheetHidden}
      />
      <NoteInfoSheet
        visible={ui.sheet === 'note-info'} body={doc.body} noteId={noteId} workspaceId={doc.workspaceId}
        onClose={ui.closeSheets} onSheetHidden={ui.onSheetHidden}
        onOpenNote={(targetId) => { ui.closeSheets(); void actions.openLink('note', targetId); }}
      />
      <ConnectSheet
        visible={ui.sheet === 'connect' && !!actions.connectState} onClose={ui.closeSheets}
        workspaceId={doc.workspaceId} sourceId={actions.connectState?.sourceId ?? noteId}
        notes={actions.connectData.notes} edges={actions.connectData.edges}
        onConnected={() => showToast('Conexión guardada.')}
      />
      <ImageViewer attachment={media.previewAttachment} onClose={media.closePreview} onShare={(att) => void media.shareAttachment(att)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
