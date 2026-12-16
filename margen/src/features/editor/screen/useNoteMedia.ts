import React, { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Keyboard, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '@/design/theme';
import { useToast } from '@/components/Toast';
import { useDialog } from '@/components/Dialog';
import { NativeMediaBlock } from '@/features/editor/NativeMediaBlock';
import type { InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { moveMediaBlock, type MediaMoveDirection } from '@/features/editor/mediaInteraction';
import type { Attachment, SketchDocument } from '@/domain/types';
import { pendingAttachmentTokens } from '@/domain/documentHistory';
import {
  appendMissingAttachmentTokens,
  findMediaRanges,
  insertMediaTokenAt,
  referencedAttachmentIds,
  removeAttachmentToken,
  updateMediaTokenWidth,
} from '@/domain/mediaTokens';
import { getSketchRecord, listAttachments } from '@/infrastructure/db/repository';
import { relativeToUri } from '@/infrastructure/files/fileStore';
import {
  addPickedAttachment,
  loadSketchForEdit,
  removeAttachment,
} from '@/application/attachments';
import type { NoteDocumentApi } from './useNoteDocument';
import { afterSheetClose } from './sheetTransition';

export interface UseNoteMediaOptions {
  noteId: string;
  doc: NoteDocumentApi;
  loaded: boolean;
  previewMode: boolean;
  sourceMode: boolean;
  editorRef: RefObject<InlineEditorHandle | null>;
  closeSheets: () => void;
  onCloseFormat: () => void;
  /** Indica si hay una hoja abierta para esperar su salida antes de abrir UI nativa. */
  sheetOpen?: boolean;
}

export interface NoteMediaApi {
  attachments: Attachment[];
  sketchDocs: Record<string, SketchDocument>;
  retainedMedia: Attachment[];
  previewAttachment: Attachment | null;
  closePreview: () => void;
  selectedMediaId: string | null;
  selectedMedia: Attachment | null;
  clearSelected: () => void;
  actionError: string | null;
  clearActionError: () => void;
  busyLabel: string | null;
  refreshAttachments: () => Promise<void>;
  handleAttachImage: () => Promise<void>;
  handleAttachFile: () => Promise<void>;
  shareAttachment: (att: Attachment) => Promise<void>;
  detachMedia: (att: Attachment) => void;
  recoverMedia: (att: Attachment) => void;
  purgeMedia: (att: Attachment) => void;
  openAttachment: (att: Attachment) => void;
  handleMediaSelect: (id: string) => void;
  continueAfterMedia: (id: string) => void;
  changeMediaWidth: (attachmentId: string, scale: number) => void;
  moveMedia: (attachmentId: string, direction: MediaMoveDirection) => void;
  openNewSketch: () => Promise<void>;
  renderMedia: (attachmentId: string, widthScale: number) => React.ReactNode;
  renderMediaReadOnly: (attachmentId: string, widthScale: number) => React.ReactNode;
}

/** Adjuntos, bocetos en caché, inserción/retirada de medios, vista previa y compartición. */
export function useNoteMedia({
  noteId,
  doc,
  loaded,
  previewMode,
  sourceMode,
  editorRef,
  closeSheets,
  onCloseFormat,
  sheetOpen = false,
}: UseNoteMediaOptions): NoteMediaApi {
  const router = useRouter();
  const sheetOpenRef = useRef(sheetOpen);
  sheetOpenRef.current = sheetOpen;
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const mediaWidth = Math.max(1, Math.min(720, screenWidth) - 48);
  const { showToast } = useToast();
  const dialog = useDialog();

  const {
    body,
    bodyRef,
    workspaceIdRef,
    flushSave,
    prepareForAttachment,
    applyDocumentEdit,
    rememberMedia,
    getKnownMediaIds,
    forgetMedia,
    clearHistory,
    setAttachmentsCount,
    getAttachmentsCount,
    markMediaMutation,
    isMediaMutation,
    getInsertionOffset,
    getSelection,
    getPlacement,
  } = doc;

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sketchDocs, setSketchDocs] = useState<Record<string, SketchDocument>>({});
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  const unmountedRef = useRef(false);
  const refreshSeqRef = useRef(0);
  const sketchCacheRef = useRef(new Map<string, { sketchUpdatedAt: string; doc: SketchDocument }>());
  const pendingSketchRef = useRef<{ offset: number; existing: Set<string> } | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => { unmountedRef.current = true; };
  }, []);

  const retainedMedia = useMemo(() => {
    const refs = referencedAttachmentIds(body);
    return attachments.filter(a => !refs.has(a.id));
  }, [attachments, body]);

  const selectedMedia = useMemo(() => {
    if (previewMode || sourceMode || !selectedMediaId) return null;
    if (!referencedAttachmentIds(body).has(selectedMediaId)) return null;
    return attachments.find(a => a.id === selectedMediaId) ?? null;
  }, [previewMode, sourceMode, selectedMediaId, body, attachments]);

  const refreshAttachments = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    try {
      const list = await listAttachments(noteId);
      if (unmountedRef.current || seq !== refreshSeqRef.current) return;
      setAttachments(list);
      setAttachmentsCount(list.length);

      const sketches = list.filter(a => a.kind === 'sketch');
      // Metadatos en paralelo; los bocetos sin cambios conservan su documento en caché.
      const metas = await Promise.all(sketches.map(async a => {
        try {
          const rec = await getSketchRecord(a.id);
          return { id: a.id, sketchUpdatedAt: rec?.meta.updatedAt ?? null };
        } catch {
          return { id: a.id, sketchUpdatedAt: null };
        }
      }));
      if (unmountedRef.current || seq !== refreshSeqRef.current) return;
      const docsList = await Promise.all(metas.map(async ({ id, sketchUpdatedAt }) => {
        if (sketchUpdatedAt === null) {
          sketchCacheRef.current.delete(id);
          return [id, undefined] as const;
        }
        const cached = sketchCacheRef.current.get(id);
        if (cached && cached.sketchUpdatedAt === sketchUpdatedAt) return [id, cached.doc] as const;
        try {
          const rec = await loadSketchForEdit(id);
          if (!rec) {
            sketchCacheRef.current.delete(id);
            return [id, undefined] as const;
          }
          sketchCacheRef.current.set(id, { sketchUpdatedAt, doc: rec.doc });
          return [id, rec.doc] as const;
        } catch {
          // El estado de vista previa ausente es explícito y el resto de medios sigue disponible.
          sketchCacheRef.current.delete(id);
          return [id, undefined] as const;
        }
      }));
      if (unmountedRef.current || seq !== refreshSeqRef.current) return;

      const live = new Set(sketches.map(a => a.id));
      for (const id of [...sketchCacheRef.current.keys()]) {
        if (!live.has(id)) sketchCacheRef.current.delete(id);
      }
      const docs: Record<string, SketchDocument> = {};
      for (const [id, d] of docsList) if (d) docs[id] = d;
      setSketchDocs(docs);

      const current = bodyRef.current;
      rememberMedia(current);
      const pending = pendingSketchRef.current;
      let positioned = current;
      if (pending) {
        pendingSketchRef.current = null;
        const created = list.find(a => a.kind === 'sketch' && !pending.existing.has(a.id));
        if (created) positioned = insertMediaTokenAt(current, pending.offset, created.id).text;
      }
      const withTokens = appendMissingAttachmentTokens(positioned, pendingAttachmentTokens(list, getKnownMediaIds()));
      if (withTokens !== current) {
        // Record automatic recovery too: no changes to canonical source bypass history.
        applyDocumentEdit(withTokens, { start: withTokens.length, end: withTokens.length });
      }
    } catch {
      // se reintenta en el siguiente foco
    }
  }, [noteId, setAttachmentsCount, bodyRef, rememberMedia, getKnownMediaIds, applyDocumentEdit]);

  useFocusEffect(useCallback(() => {
    if (!loaded) return;
    void refreshAttachments();
  }, [loaded, refreshAttachments]));

  const clearSelected = useCallback(() => setSelectedMediaId(null), []);
  const clearActionError = useCallback(() => setActionError(null), []);
  const closePreview = useCallback(() => setPreviewAttachment(null), []);

  const shareAttachment = useCallback(async (att: Attachment) => {
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        showToast('Compartir no está disponible en este dispositivo.');
        return;
      }
      await Sharing.shareAsync(relativeToUri(att.localUri), { mimeType: att.mime, dialogTitle: att.name });
    } catch {
      showToast('No se pudo abrir el archivo.');
    }
  }, [showToast]);

  const handleAttachImage = useCallback(async () => {
    if (isMediaMutation()) return;
    const hadSheet = sheetOpenRef.current;
    markMediaMutation(true);
    closeSheets();
    setActionError(null);
    const at = getInsertionOffset();
    if (!sourceMode) editorRef.current?.finish();
    Keyboard.dismiss();
    setSelectedMediaId(null);
    try {
      await afterSheetClose(hadSheet);
      if (unmountedRef.current) return;
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setBusyLabel('Guardando imagen…');
      const ready = await prepareForAttachment();
      if (!ready) return;
      const wid = workspaceIdRef.current;
      if (!wid) return;
      const mime = asset.mimeType || 'image/jpeg';
      const ext = (mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'jpg';
      const name = asset.fileName || `imagen-${Date.now()}.${ext}`;
      const created = await addPickedAttachment(wid, noteId, { uri: asset.uri, name, mime, size: asset.fileSize ?? null }, 'image');
      const inserted = insertMediaTokenAt(bodyRef.current, Math.min(at, bodyRef.current.length), created.id);
      applyDocumentEdit(inserted.text, { start: inserted.tokenEnd, end: inserted.tokenEnd });
      setSelectedMediaId(created.id);
      await refreshAttachments();
      showToast('Imagen insertada en el documento.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo insertar la imagen.';
      setActionError(message);
      showToast(message);
    } finally {
      markMediaMutation(false);
      setBusyLabel(null);
    }
  }, [
    isMediaMutation, markMediaMutation, closeSheets, getInsertionOffset, sourceMode, editorRef,
    prepareForAttachment, workspaceIdRef, noteId, bodyRef, applyDocumentEdit, refreshAttachments, showToast,
  ]);

  const handleAttachFile = useCallback(async () => {
    if (isMediaMutation()) return;
    const hadSheet = sheetOpenRef.current;
    markMediaMutation(true);
    closeSheets();
    setActionError(null);
    const at = getInsertionOffset();
    if (!sourceMode) editorRef.current?.finish();
    Keyboard.dismiss();
    setSelectedMediaId(null);
    try {
      await afterSheetClose(hadSheet);
      if (unmountedRef.current) return;
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setBusyLabel('Guardando archivo…');
      const ready = await prepareForAttachment();
      if (!ready) return;
      const wid = workspaceIdRef.current;
      if (!wid) return;
      const mime = asset.mimeType || 'application/octet-stream';
      const kind: 'image' | 'file' = mime.startsWith('image/') ? 'image' : 'file';
      const created = await addPickedAttachment(wid, noteId, { uri: asset.uri, name: asset.name || 'Archivo', mime, size: asset.size ?? null }, kind);
      const inserted = insertMediaTokenAt(bodyRef.current, Math.min(at, bodyRef.current.length), created.id);
      applyDocumentEdit(inserted.text, { start: inserted.tokenEnd, end: inserted.tokenEnd });
      setSelectedMediaId(created.id);
      await refreshAttachments();
      showToast(kind === 'image' ? 'Imagen insertada en el documento.' : 'Archivo insertado en el documento.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo insertar el archivo.';
      setActionError(message);
      showToast(message);
    } finally {
      markMediaMutation(false);
      setBusyLabel(null);
    }
  }, [
    isMediaMutation, markMediaMutation, closeSheets, getInsertionOffset, sourceMode, editorRef,
    prepareForAttachment, workspaceIdRef, noteId, bodyRef, applyDocumentEdit, refreshAttachments, showToast,
  ]);

  const detachMedia = useCallback((att: Attachment) => {
    if (isMediaMutation()) return;
    editorRef.current?.finish();
    const previous = bodyRef.current;
    const next = removeAttachmentToken(previous, att.id);
    if (next === previous) return;
    const offset = Math.min(getSelection().end, next.length);
    applyDocumentEdit(next, { start: offset, end: offset });
    setSelectedMediaId(null);
    showToast('Medio retirado. Puedes deshacerlo.');
  }, [isMediaMutation, editorRef, bodyRef, getSelection, applyDocumentEdit, showToast]);

  const recoverMedia = useCallback((att: Attachment) => {
    if (isMediaMutation() || referencedAttachmentIds(bodyRef.current).has(att.id)) return;
    const previous = bodyRef.current;
    const inserted = insertMediaTokenAt(previous, previous.length, att.id);
    applyDocumentEdit(inserted.text, { start: inserted.tokenEnd, end: inserted.tokenEnd });
    closeSheets();
    setSelectedMediaId(att.id);
    showToast('Medio recuperado al final de la nota.');
  }, [isMediaMutation, bodyRef, applyDocumentEdit, closeSheets, showToast]);

  const purgeMedia = useCallback((att: Attachment) => {
    const hadSheet = sheetOpenRef.current;
    closeSheets();
    const openConfirm = () => {
      if (unmountedRef.current) return;
      dialog.confirm({
        title: 'Eliminar definitivamente',
        message: 'Se eliminará el archivo y se reiniciará el historial de esta nota. Esta acción no se puede deshacer.',
        confirmLabel: 'Eliminar',
        cancelLabel: 'Cancelar',
        destructive: true,
        onConfirm: async () => {
          if (isMediaMutation() || referencedAttachmentIds(bodyRef.current).has(att.id)) return;
          const wid = workspaceIdRef.current;
          if (!wid) throw new Error('No se encontró el espacio de la nota.');
          markMediaMutation(true);
          setBusyLabel('Eliminando archivo…');
          closeSheets();
          try {
            if (!await flushSave()) throw new Error('Guarda la nota antes de eliminar el medio.');
            const expectedBody = bodyRef.current;
            await removeAttachment(att.id, wid, { noteId, expectedBody });
            clearHistory();
            forgetMedia(att.id);
            setAttachments(current => current.filter(a => a.id !== att.id));
            setAttachmentsCount(Math.max(0, getAttachmentsCount() - 1));
            await refreshAttachments();
            showToast('Archivo eliminado.');
          } catch (error) {
            throw new Error(error instanceof Error ? error.message : 'Intenta de nuevo.');
          } finally {
            markMediaMutation(false);
            setBusyLabel(null);
          }
        },
      });
    };
    if (hadSheet) void afterSheetClose(true).then(openConfirm);
    else openConfirm();
  }, [
    dialog, isMediaMutation, bodyRef, workspaceIdRef, markMediaMutation, closeSheets, flushSave,
    noteId, clearHistory, forgetMedia, setAttachmentsCount, getAttachmentsCount, refreshAttachments, showToast,
  ]);

  const openAttachment = useCallback((att: Attachment) => {
    if (att.kind === 'sketch') {
      editorRef.current?.finish();
      setSelectedMediaId(null);
      router.push({ pathname: '/boceto/[id]', params: { id: att.id, from: 'nota' } });
      return;
    }
    if (att.kind === 'image') {
      setPreviewAttachment(att);
      return;
    }
    void shareAttachment(att);
  }, [editorRef, router, shareAttachment]);

  const handleMediaSelect = useCallback((id: string) => {
    editorRef.current?.finish();
    Keyboard.dismiss();
    onCloseFormat();
    setSelectedMediaId(id);
  }, [editorRef, onCloseFormat]);

  const continueAfterMedia = useCallback((id: string) => {
    const range = findMediaRanges(bodyRef.current).find(r => r.attachmentId === id);
    if (!range) return;
    setSelectedMediaId(null);
    editorRef.current?.insertParagraphAfter(range.end);
  }, [bodyRef, editorRef]);

  const changeMediaWidth = useCallback((attachmentId: string, scale: number) => {
    if (isMediaMutation()) return;
    const next = updateMediaTokenWidth(bodyRef.current, attachmentId, scale);
    if (next === bodyRef.current) return;
    const limit = next.length;
    const sel = getSelection();
    applyDocumentEdit(next, { start: Math.min(sel.start, limit), end: Math.min(sel.end, limit) });
  }, [isMediaMutation, bodyRef, getSelection, applyDocumentEdit]);

  const moveMedia = useCallback((attachmentId: string, direction: MediaMoveDirection) => {
    if (isMediaMutation()) return;
    const previous = bodyRef.current;
    const next = moveMediaBlock(previous, attachmentId, direction);
    if (next === previous) return;
    const range = findMediaRanges(next).find(r => r.attachmentId === attachmentId);
    if (!range) return;
    applyDocumentEdit(next, { start: range.end, end: range.end });
  }, [isMediaMutation, bodyRef, applyDocumentEdit]);

  const openNewSketch = useCallback(async () => {
    const hadSheet = sheetOpenRef.current;
    closeSheets();
    setActionError(null);
    const ok = await flushSave();
    if (!ok) return;
    const wid = workspaceIdRef.current;
    if (!wid) return;
    // Remember the insertion point across the sketch route, not the keyboard state.
    pendingSketchRef.current = {
      offset: getInsertionOffset(),
      existing: new Set(attachments.map(a => a.id)),
    };
    editorRef.current?.finish();
    Keyboard.dismiss();
    await afterSheetClose(hadSheet);
    if (unmountedRef.current) return;
    const placement = getPlacement();
    router.push({
      pathname: '/boceto/[id]',
      params: {
        id: 'nuevo',
        workspaceId: wid,
        noteId,
        from: 'nota',
        x: placement ? String(placement.x) : '',
        y: placement ? String(placement.y) : '',
      },
    });
  }, [closeSheets, flushSave, workspaceIdRef, getInsertionOffset, attachments, editorRef, getPlacement, router, noteId]);

  const renderMedia = useCallback((attachmentId: string, widthScale: number) => {
    const att = attachments.find(a => a.id === attachmentId);
    if (!att) return null;
    return React.createElement(NativeMediaBlock, {
      key: att.id,
      attachment: att,
      sketchDoc: att.kind === 'sketch' ? sketchDocs[att.id] : undefined,
      widthScale,
      mediaWidth,
      theme,
      selected: selectedMediaId === att.id,
      onSelect: () => handleMediaSelect(att.id),
      onOpen: () => openAttachment(att),
      onRemove: () => detachMedia(att),
      onWidthChange: (scale: number) => changeMediaWidth(att.id, scale),
    });
  }, [attachments, sketchDocs, mediaWidth, theme, selectedMediaId, handleMediaSelect, openAttachment, detachMedia, changeMediaWidth]);

  const renderMediaReadOnly = useCallback((attachmentId: string, widthScale: number) => {
    const att = attachments.find(a => a.id === attachmentId);
    if (!att) return null;
    return React.createElement(NativeMediaBlock, {
      key: `ro-${att.id}`,
      attachment: att,
      sketchDoc: att.kind === 'sketch' ? sketchDocs[att.id] : undefined,
      widthScale,
      mediaWidth,
      theme,
      selected: false,
      readOnly: true,
    });
  }, [attachments, sketchDocs, mediaWidth, theme]);

  return {
    attachments,
    sketchDocs,
    retainedMedia,
    previewAttachment,
    closePreview,
    selectedMediaId,
    selectedMedia,
    clearSelected,
    actionError,
    clearActionError,
    busyLabel,
    refreshAttachments,
    handleAttachImage,
    handleAttachFile,
    shareAttachment,
    detachMedia,
    recoverMedia,
    purgeMedia,
    openAttachment,
    handleMediaSelect,
    continueAfterMedia,
    changeMediaWidth,
    moveMedia,
    openNewSketch,
    renderMedia,
    renderMediaReadOnly,
  };
}
