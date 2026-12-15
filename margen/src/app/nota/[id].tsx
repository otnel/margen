import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, type Theme } from '@/design/theme';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import { Button, IconButton, RowAction } from '@/components/buttons';
import { Icon, type IconName } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { applyMarkdownFormat, type MarkdownFormatAction } from '@/domain/markdown';
import type { Attachment, Edge, Note, NoteWithPlacement, SketchDocument } from '@/domain/types';
import {
  deleteNote,
  getNoteWithPlacement,
  listAttachments,
  loadWorkspaceGraph,
  noteExists,
  saveNote,
} from '@/infrastructure/db/repository';
import { deleteRelativeFiles, relativeToUri } from '@/infrastructure/files/fileStore';
import {
  addPickedAttachment,
  loadSketchForEdit,
  removeAttachment,
} from '@/application/attachments';
import { ConnectSheet } from '@/features/graph/ConnectSheet';
import { MarkdownPreview } from '@/features/editor/MarkdownPreview';
import { InlineMarkdownEditor, type InlineEditorHandle } from '@/features/editor/InlineMarkdownEditor';
import { pendingAttachmentTokens } from '@/domain/documentHistory';
import { shouldStartUndoGroup } from '@/features/editor/sourceRanges';
import { moveMediaBlock, type MediaMoveDirection } from '@/features/editor/mediaInteraction';
import { NativeMediaBlock } from '@/features/editor/NativeMediaBlock';
import { shouldDiscardDraft } from '@/features/editor/draftPolicy';
import {
  appendMissingAttachmentTokens,
  findMediaRanges,
  insertMediaTokenAt,
  referencedAttachmentIds,
  removeAttachmentToken,
  updateMediaTokenWidth,
} from '@/domain/mediaTokens';

type SheetName = 'menu' | 'connect' | 'retained-media' | null;
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
interface TextSelection { start: number; end: number }
interface HistoryEntry { text: string; sel: TextSelection }

function paramValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default function NoteEditorScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const mediaWidth = Math.max(1, Math.min(720, screenWidth) - 48);
  const theme = useTheme();
  const c = theme.colors;
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ id: string; workspaceId?: string; nuevo?: string; x?: string; y?: string }>();
  const noteId = paramValue(params.id) ?? '';
  const workspaceIdParam = paramValue(params.workspaceId) ?? '';
  const isNewParam = paramValue(params.nuevo) === '1';
  const xParam = paramValue(params.x);
  const yParam = paramValue(params.y);

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workspaceId, setWorkspaceId] = useState(workspaceIdParam);
  const [existingNote, setExistingNote] = useState<Note | null>(null);
  const [body, setBody] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [sourceMode, setSourceMode] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [forcedSelection, setForcedSelection] = useState<TextSelection | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const retainedMedia = useMemo(() => {
    const refs = referencedAttachmentIds(body);
    return attachments.filter(a => !refs.has(a.id));
  }, [attachments,body]);
  const [sketchDocs, setSketchDocs] = useState<Record<string, SketchDocument>>({});
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [connectState, setConnectState] = useState<{ sourceId: string } | null>(null);
  const [connectData, setConnectData] = useState<{ notes: NoteWithPlacement[]; edges: Edge[] }>({ notes: [], edges: [] });

  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const blockEditorRef = useRef<InlineEditorHandle>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const workspaceIdRef = useRef(workspaceIdParam);
  const bodyRef = useRef('');
  const savedBodyRef = useRef('');
  const desiredRef = useRef('');
  const desiredDirtyRef = useRef(false);
  const savedExistsRef = useRef(false);
  const attachmentsCountRef = useRef(0);
  const knownMediaRef = useRef(new Set<string>());
  const unpublishedMediaRef = useRef(new Set<string>());
  const placementRef = useRef<{ x: number; y: number } | null>(null);
  const workerRef = useRef<Promise<boolean> | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leavingRef = useRef(false);
  const mediaMutationRef = useRef(false);
  const deletedRef = useRef(false);
  const unmountedRef = useRef(false);
  const selRef = useRef<TextSelection>({ start: 0, end: 0 });
  const hasSelectionRef = useRef(false);
  const pendingSketchRef = useRef<{ offset: number; existing: Set<string> } | null>(null);
  const forcedPendingRef = useRef(false);
  const undoStackRef = useRef<HistoryEntry[]>([]);
  const redoStackRef = useRef<HistoryEntry[]>([]);
  const lastPushRef = useRef(0);

  // -------------------------------------------------------------------------
  // Carga inicial
  // -------------------------------------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const record = await getNoteWithPlacement(noteId);
        if (!alive) return;
        if (record) {
          workspaceIdRef.current = record.note.workspaceId;
          setWorkspaceId(record.note.workspaceId);
          setExistingNote(record.note);
          knownMediaRef.current = referencedAttachmentIds(record.note.body);
          unpublishedMediaRef.current.clear();
          bodyRef.current = record.note.body;
          savedBodyRef.current = record.note.body;
          desiredRef.current = record.note.body;
          savedExistsRef.current = true;
          setBody(record.note.body);
          setSaveState('saved');
        } else {
          const px = Number(xParam);
          const py = Number(yParam);
          placementRef.current = xParam !== undefined && yParam !== undefined && Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
          savedExistsRef.current = false;
          knownMediaRef.current.clear();
          unpublishedMediaRef.current.clear();
          bodyRef.current = '';
          savedBodyRef.current = '';
          desiredRef.current = '';
          setBody('');
          setSaveState('idle');
        }
        setLoaded(true);
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'No se pudo abrir la nota.');
      }
    })();
    return () => { alive = false; };
  }, [noteId, xParam, yParam]);

  // -------------------------------------------------------------------------
  // Guardado durable con debounce, serialización y reintento
  // -------------------------------------------------------------------------
  const kickSave = useCallback((): Promise<boolean> => {
    if (workerRef.current) return workerRef.current;
    const run = async (): Promise<boolean> => {
      while (desiredDirtyRef.current && !deletedRef.current) {
        desiredDirtyRef.current = false;
        const textToSave = desiredRef.current;
        const wid = workspaceIdRef.current;
        if (!wid) {
          desiredDirtyRef.current = true;
          setSaveError('No se encontró el espacio de la nota.');
          setSaveState('error');
          return false;
        }
        if (!savedExistsRef.current && !textToSave.trim() && attachmentsCountRef.current === 0) {
          setSaveState('idle');
          continue;
        }
        if (!unmountedRef.current) {
          setSaveState('saving');
          setSaveError(null);
        }
        try {
          const initialPlacement = !savedExistsRef.current && placementRef.current
            ? { x: placementRef.current.x, y: placementRef.current.y, width: 208, height: 104 }
            : undefined;
          const managedMediaIds = [...unpublishedMediaRef.current];
          await saveNote({ id: noteId, workspaceId: wid, body: textToSave, initialPlacement, managedMediaIds });
          for (const id of managedMediaIds) unpublishedMediaRef.current.delete(id);
          savedExistsRef.current = true;
          savedBodyRef.current = textToSave;
          if (!unmountedRef.current && desiredRef.current === textToSave) {
            setSaveError(null);
            setSaveState('saved');
          }
        } catch (e) {
          desiredDirtyRef.current = true;
          if (!unmountedRef.current) {
            setSaveError(e instanceof Error ? e.message : 'No se pudo guardar la nota. Tu texto sigue aquí.');
            setSaveState('error');
          }
          return false;
        }
      }
      return true;
    };
    let p: Promise<boolean>;
    p = run().finally(() => { if (workerRef.current === p) workerRef.current = null; });
    workerRef.current = p;
    return p;
  }, [noteId]);

  const scheduleSave = useCallback((text: string) => {
    desiredRef.current = text;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const equalsSaved = text === savedBodyRef.current;
    if (equalsSaved && !workerRef.current && unpublishedMediaRef.current.size === 0) {
      desiredDirtyRef.current = false;
      setSaveError(null);
      setSaveState(savedExistsRef.current ? 'saved' : 'idle');
      return;
    }
    desiredDirtyRef.current = true;
    setSaveError(null);
    setSaveState('saving');
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      if (!deletedRef.current) void kickSave();
    }, 260);
  }, [kickSave]);

  const flushSave = useCallback(async (): Promise<boolean> => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const current = bodyRef.current;
    desiredRef.current = current;
    if (shouldDiscardDraft(current, attachmentsCountRef.current, savedExistsRef.current)) {
      desiredDirtyRef.current = false;
      return true;
    }
    if (current !== savedBodyRef.current || !savedExistsRef.current || unpublishedMediaRef.current.size > 0) desiredDirtyRef.current = true;
    if (desiredDirtyRef.current || workerRef.current) return await kickSave();
    return true;
  }, [kickSave]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') void flushSave();
    });
    return () => sub.remove();
  }, [flushSave]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (!deletedRef.current) {
        if (bodyRef.current !== savedBodyRef.current || unpublishedMediaRef.current.size > 0) {
          desiredRef.current = bodyRef.current;
          desiredDirtyRef.current = true;
        }
        if (desiredDirtyRef.current && !workerRef.current) void kickSave();
      }
    };
  }, [kickSave]);

  // -------------------------------------------------------------------------
  // Historial: deshacer / rehacer
  // -------------------------------------------------------------------------
  const updateHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const pushUndo = useCallback((text: string, sel: TextSelection) => {
    undoStackRef.current.push({ text, sel });
    if (undoStackRef.current.length > 100) undoStackRef.current.shift();
    lastPushRef.current = Date.now();
  }, []);

  const rememberMedia = useCallback((text:string) => {
    for (const id of referencedAttachmentIds(text)) {
      if (!knownMediaRef.current.has(id)) {
        knownMediaRef.current.add(id);
        unpublishedMediaRef.current.add(id);
      }
    }
  }, []);

  const commitExternalText = useCallback((nextText: string, nextSel: TextSelection) => {
    rememberMedia(nextText);
    bodyRef.current = nextText;
    selRef.current = nextSel;
    forcedPendingRef.current = true;
    setForcedSelection(nextSel);
    setBody(nextText);
    scheduleSave(nextText);
  }, [rememberMedia, scheduleSave]);

  const handleChangeText = useCallback((text: string) => {
    if (mediaMutationRef.current) return;
    const prev = bodyRef.current;
    if (text === prev) return;
    const hadRedo = redoStackRef.current.length > 0;
    if (shouldStartUndoGroup(Date.now(), lastPushRef.current, undoStackRef.current.length, hadRedo)) {
      pushUndo(prev, selRef.current);
      updateHistoryFlags();
    }
    if (hadRedo) { redoStackRef.current = []; updateHistoryFlags(); }
    rememberMedia(text);
    bodyRef.current = text;
    setBody(text);
    scheduleSave(text);
  }, [pushUndo, rememberMedia, scheduleSave, updateHistoryFlags]);

  const performUndo = useCallback(() => {
    if (mediaMutationRef.current) return;
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    redoStackRef.current.push({ text: bodyRef.current, sel: selRef.current });
    updateHistoryFlags();
    lastPushRef.current = 0;
    commitExternalText(entry.text, entry.sel);
  }, [commitExternalText, updateHistoryFlags]);

  const performRedo = useCallback(() => {
    if (mediaMutationRef.current) return;
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    undoStackRef.current.push({ text: bodyRef.current, sel: selRef.current });
    updateHistoryFlags();
    lastPushRef.current = 0;
    commitExternalText(entry.text, entry.sel);
  }, [commitExternalText, updateHistoryFlags]);

  const applyFormat = useCallback((action: MarkdownFormatAction) => {
    if (mediaMutationRef.current) return;
    const sel = selRef.current;
    const current = bodyRef.current;
    const result = applyMarkdownFormat(action, current, sel.start, sel.end);
    if (result.text === current) return;
    pushUndo(current, sel);
    redoStackRef.current = [];
    updateHistoryFlags();
    lastPushRef.current = 0;
    commitExternalText(result.text, result.selection);
    if (sourceMode) inputRef.current?.focus(); else blockEditorRef.current?.focus();
  }, [commitExternalText, pushUndo, updateHistoryFlags, sourceMode]);

  // -------------------------------------------------------------------------
  // Adjuntos
  // -------------------------------------------------------------------------
  const refreshAttachments = useCallback(async () => {
    try {
      const list = await listAttachments(noteId);
      if (unmountedRef.current) return;
      setAttachments(list);
      attachmentsCountRef.current = list.length;
      const docs: Record<string, SketchDocument> = {};
      for (const a of list) {
        if (a.kind === 'sketch') {
          try {
            const rec = await loadSketchForEdit(a.id);
            if (rec) docs[a.id] = rec.doc;
          } catch {
            // The missing-preview state is explicit and other media remain available.
          }
        }
      }
      if (!unmountedRef.current) setSketchDocs(docs);
      if (unmountedRef.current) return;
      const current = bodyRef.current;
      rememberMedia(current);
      const pending = pendingSketchRef.current;
      let positioned = current;
      if (pending) {
        pendingSketchRef.current = null;
        const created = list.find(a => a.kind === 'sketch' && !pending.existing.has(a.id));
        if (created) {
          positioned = insertMediaTokenAt(current, pending.offset, created.id).text;
        }
      }
      const withTokens = appendMissingAttachmentTokens(positioned, pendingAttachmentTokens(list,knownMediaRef.current));
      if (withTokens !== current) {
        // New sketch creation participates in history; legacy recovery is not a user edit.
        if (positioned !== current) {
          pushUndo(current,selRef.current);
          redoStackRef.current=[];
          updateHistoryFlags();
          lastPushRef.current=0;
        }
        commitExternalText(withTokens,{start:withTokens.length,end:withTokens.length});
      }
    } catch {
      // se reintenta en el siguiente foco
    }
  }, [noteId, rememberMedia, pushUndo, updateHistoryFlags, commitExternalText]);

  useFocusEffect(
    useCallback(() => {
      if (!loaded) return;
      void refreshAttachments();
    }, [loaded, refreshAttachments]),
  );

  const ensureNoteRow = useCallback(async (): Promise<boolean> => {
    const wid = workspaceIdRef.current;
    if (!wid) return false;
    if (savedExistsRef.current) return true;
    if (await noteExists(noteId)) {
      savedExistsRef.current = true;
      return true;
    }
    const placement = placementRef.current ? { x: placementRef.current.x, y: placementRef.current.y, width: 208, height: 104 } : undefined;
    await saveNote({ id: noteId, workspaceId: wid, body: bodyRef.current, initialPlacement: placement });
    savedExistsRef.current = true;
    savedBodyRef.current = bodyRef.current;
    desiredRef.current = bodyRef.current;
    desiredDirtyRef.current = false;
    if (!unmountedRef.current) {
      setSaveState('saved');
      setSaveError(null);
    }
    return true;
  }, [noteId]);

  const prepareForAttachment = useCallback(async (): Promise<boolean> => {
    const ok = await flushSave();
    if (!ok) return false;
    return await ensureNoteRow();
  }, [flushSave, ensureNoteRow]);

  const handleAttachImage = useCallback(async () => {
    if (mediaMutationRef.current) return;
    mediaMutationRef.current=true;
    setSheet(null);
    setActionError(null);
    const at = hasSelectionRef.current ? Math.min(selRef.current.end, bodyRef.current.length) : bodyRef.current.length;
    if (!sourceMode) blockEditorRef.current?.finish();
    Keyboard.dismiss();
    setSelectedMediaId(null);
    try {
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
      pushUndo(bodyRef.current,selRef.current);
      redoStackRef.current=[];
      updateHistoryFlags();
      lastPushRef.current=0;
      commitExternalText(inserted.text,{start:inserted.tokenEnd,end:inserted.tokenEnd});
      setSelectedMediaId(created.id);
      await refreshAttachments();
      showToast('Imagen insertada en el documento.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo insertar la imagen.';
      setActionError(message);
      showToast(message);
    } finally {
      mediaMutationRef.current=false;
      setBusyLabel(null);
    }
  }, [sourceMode, noteId, prepareForAttachment, refreshAttachments, commitExternalText, pushUndo, updateHistoryFlags, showToast]);

  const handleAttachFile = useCallback(async () => {
    if (mediaMutationRef.current) return;
    mediaMutationRef.current=true;
    setSheet(null);
    setActionError(null);
    const at = hasSelectionRef.current ? Math.min(selRef.current.end, bodyRef.current.length) : bodyRef.current.length;
    if (!sourceMode) blockEditorRef.current?.finish();
    Keyboard.dismiss();
    setSelectedMediaId(null);
    try {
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
      pushUndo(bodyRef.current,selRef.current);
      redoStackRef.current=[];
      updateHistoryFlags();
      lastPushRef.current=0;
      commitExternalText(inserted.text,{start:inserted.tokenEnd,end:inserted.tokenEnd});
      setSelectedMediaId(created.id);
      await refreshAttachments();
      showToast(kind === 'image' ? 'Imagen insertada en el documento.' : 'Archivo insertado en el documento.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo insertar el archivo.';
      setActionError(message);
      showToast(message);
    } finally {
      mediaMutationRef.current=false;
      setBusyLabel(null);
    }
  }, [sourceMode, noteId, prepareForAttachment, refreshAttachments, commitExternalText, pushUndo, updateHistoryFlags, showToast]);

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

  const detachMedia = useCallback((att:Attachment) => {
    if (mediaMutationRef.current) return;
    blockEditorRef.current?.finish();
    const previous=bodyRef.current;
    const next=removeAttachmentToken(previous,att.id);
    if (next===previous) return;
    pushUndo(previous,selRef.current);
    redoStackRef.current=[];
    updateHistoryFlags();
    lastPushRef.current=0;
    const offset=Math.min(selRef.current.end,next.length);
    commitExternalText(next,{start:offset,end:offset});
    setSelectedMediaId(null);
    showToast('Medio retirado. Puedes deshacerlo.');
  },[commitExternalText,pushUndo,updateHistoryFlags,showToast]);

  const recoverMedia = useCallback((att:Attachment) => {
    if (mediaMutationRef.current || referencedAttachmentIds(bodyRef.current).has(att.id)) return;
    const previous=bodyRef.current;
    const inserted=insertMediaTokenAt(previous,previous.length,att.id);
    pushUndo(previous,selRef.current);
    redoStackRef.current=[];
    updateHistoryFlags();
    lastPushRef.current=0;
    commitExternalText(inserted.text,{start:inserted.tokenEnd,end:inserted.tokenEnd});
    setSheet(null);
    setSelectedMediaId(att.id);
    showToast('Medio recuperado al final de la nota.');
  },[commitExternalText,pushUndo,updateHistoryFlags,showToast]);

  const purgeMedia = useCallback((att:Attachment) => {
    Alert.alert('Eliminar definitivamente', 'Se eliminará el archivo y se reiniciará el historial de esta nota. Esta acción no se puede deshacer.', [
      {text:'Cancelar',style:'cancel'},
      {text:'Eliminar',style:'destructive',onPress:async()=>{
        if (mediaMutationRef.current || referencedAttachmentIds(bodyRef.current).has(att.id)) return;
        const wid=workspaceIdRef.current;
        if (!wid) return;
        mediaMutationRef.current=true;
        setBusyLabel('Eliminando archivo…');
        setSheet(null);
        try {
          if (!await flushSave()) throw new Error('Guarda la nota antes de eliminar el medio.');
          const expectedBody=bodyRef.current;
          await removeAttachment(att.id,wid,{noteId,expectedBody});
          undoStackRef.current=[];
          redoStackRef.current=[];
          knownMediaRef.current.delete(att.id);
          unpublishedMediaRef.current.delete(att.id);
          updateHistoryFlags();
          setAttachments(current=>current.filter(a=>a.id!==att.id));
          attachmentsCountRef.current=Math.max(0,attachmentsCountRef.current-1);
          await refreshAttachments();
          showToast('Archivo eliminado.');
        } catch(error) {
          Alert.alert('No se pudo eliminar',error instanceof Error?error.message:'Intenta de nuevo.');
        } finally {
          mediaMutationRef.current=false;
          setBusyLabel(null);
        }
      }},
    ]);
  },[flushSave,noteId,refreshAttachments,showToast,updateHistoryFlags]);

  const openAttachment = useCallback((att: Attachment) => {
    if (att.kind === 'sketch') {
      blockEditorRef.current?.finish();
      setSelectedMediaId(null);
      router.push({ pathname: '/boceto/[id]', params: { id: att.id } });
      return;
    }
    if (att.kind === 'image') {
      setPreviewAttachment(att);
      return;
    }
    void shareAttachment(att);
  }, [router, shareAttachment]);

  const handleMediaSelect = useCallback((id: string) => {
    blockEditorRef.current?.finish();
    setSelectedMediaId(id);
  }, []);

  const continueAfterMedia = useCallback((id: string) => {
    const range = findMediaRanges(bodyRef.current).find(r => r.attachmentId === id);
    if (!range) return;
    setSelectedMediaId(null);
    blockEditorRef.current?.insertParagraphAfter(range.end);
  }, []);

  const changeMediaWidth = useCallback((attachmentId: string, scale: number) => {
    if (mediaMutationRef.current) return;
    const next = updateMediaTokenWidth(bodyRef.current, attachmentId, scale);
    if (next === bodyRef.current) return;
    pushUndo(bodyRef.current, selRef.current);
    redoStackRef.current = [];
    updateHistoryFlags();
    lastPushRef.current = 0;
    commitExternalText(next, selRef.current);
  }, [commitExternalText, pushUndo, updateHistoryFlags]);

  const moveMedia = useCallback((attachmentId:string, direction:MediaMoveDirection) => {
    if (mediaMutationRef.current) return;
    const previous=bodyRef.current;
    const next=moveMediaBlock(previous,attachmentId,direction);
    if (next===previous) return;
    const range=findMediaRanges(next).find(r=>r.attachmentId===attachmentId);
    if (!range) return;
    pushUndo(previous,selRef.current);
    redoStackRef.current=[];
    updateHistoryFlags();
    lastPushRef.current = 0;
    commitExternalText(next,{start:range.end,end:range.end});
  },[commitExternalText,pushUndo,updateHistoryFlags]);

  const renderMedia = useCallback((attachmentId: string, widthScale: number) => {
    const att = attachments.find((a) => a.id === attachmentId);
    if (!att) return null;
    return (
      <NativeMediaBlock
        key={att.id}
        attachment={att}
        sketchDoc={att.kind === 'sketch' ? sketchDocs[att.id] : undefined}
        widthScale={widthScale}
        mediaWidth={mediaWidth}
        theme={theme}
        selected={selectedMediaId === att.id}
        onSelect={() => handleMediaSelect(att.id)}
        onOpen={() => openAttachment(att)}
        onWidthChange={(scale) => changeMediaWidth(att.id, scale)}
        onContinue={() => continueAfterMedia(att.id)}
        onMove={direction => moveMedia(att.id,direction)}
        canMoveUp={selectedMediaId === att.id && moveMediaBlock(body,att.id,-1)!==body}
        canMoveDown={selectedMediaId === att.id && moveMediaBlock(body,att.id,1)!==body}
        onRemove={() => detachMedia(att)}
      />
    );
  }, [attachments, sketchDocs, mediaWidth, theme, selectedMediaId, handleMediaSelect, openAttachment, changeMediaWidth, detachMedia, continueAfterMedia, body, moveMedia]);

  const renderMediaReadOnly = useCallback((attachmentId: string, widthScale: number) => {
    const att = attachments.find((a) => a.id === attachmentId);
    if (!att) return null;
    return (
      <NativeMediaBlock
        key={`ro-${att.id}`}
        attachment={att}
        sketchDoc={att.kind === 'sketch' ? sketchDocs[att.id] : undefined}
        widthScale={widthScale}
        mediaWidth={mediaWidth}
        theme={theme}
        selected={false}
        readOnly
      />
    );
  }, [attachments, sketchDocs, mediaWidth, theme]);

  // -------------------------------------------------------------------------
  // Dibujar, conectar y salir
  // -------------------------------------------------------------------------
  const openNewSketch = useCallback(async () => {
    setSheet(null);
    setActionError(null);
    const ok = await flushSave();
    if (!ok) return;
    const wid = workspaceIdRef.current;
    if (!wid) return;
    // Remember the insertion point across the sketch route, not the keyboard state.
    pendingSketchRef.current = { offset: hasSelectionRef.current ? selRef.current.end : bodyRef.current.length, existing: new Set(attachments.map(a => a.id)) };
    blockEditorRef.current?.finish();
    Keyboard.dismiss();
    // Si la nota es un borrador vacío, la fila se crea solo cuando el boceto tenga contenido.
    router.push({
      pathname: '/boceto/[id]',
      params: {
        id: 'nuevo',
        workspaceId: wid,
        noteId,
        x: placementRef.current ? String(placementRef.current.x) : '',
        y: placementRef.current ? String(placementRef.current.y) : '',
      },
    });
  }, [attachments, flushSave, noteId, router]);

  const openConnect = useCallback(async () => {
    setSheet(null);
    setActionError(null);
    try {
      if (!bodyRef.current.trim() && attachmentsCountRef.current === 0) {
        showToast('Escribe algo primero en la nota.');
        return;
      }
      const ok = await flushSave();
      if (!ok) return;
      const ensured = await ensureNoteRow();
      if (!ensured) return;
      const wid = workspaceIdRef.current;
      if (!wid) return;
      const graph = await loadWorkspaceGraph(wid);
      setConnectData({ notes: graph.notes, edges: graph.edges });
      setConnectState({ sourceId: noteId });
      setSheet('connect');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo abrir las conexiones.');
    }
  }, [ensureNoteRow, flushSave, noteId, showToast]);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardVisible(true);
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
      setFormatOpen(false);
    });
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const handleBack = useCallback(async () => {
    if (leavingRef.current || mediaMutationRef.current) return;
    leavingRef.current = true;
    try {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      // A blank, never-persisted draft can be discarded. Existing notes may
      // have edges or attachments even when their text is empty.
      if (workerRef.current) await workerRef.current.catch(() => false);
      if (!savedExistsRef.current && await noteExists(noteId)) savedExistsRef.current = true;
      const current = bodyRef.current;
      if (!savedExistsRef.current && !current.trim() && attachmentsCountRef.current === 0) {
        desiredDirtyRef.current = false;
        deletedRef.current = true; // Prevent unmount cleanup from recreating this draft.
        leaveScreen();
        return;
      }
      const ok = await flushSave();
      if (!ok) {
        leavingRef.current = false;
        return;
      }
      leaveScreen();
    } catch (e) {
      leavingRef.current = false;
      setSaveError(e instanceof Error ? e.message : 'No se pudo guardar la nota.');
      setSaveState('error');
    }
  }, [flushSave, noteId, leaveScreen]);

  useFocusEffect(useCallback(() => {
    if (!loaded) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, loaded]));

  const handleDeleteFromEditor = useCallback(() => {
    Alert.alert('Eliminar nota', '¿Eliminar esta nota? Se quitarán sus conexiones y adjuntos. Esta acción no se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          const wid = workspaceIdRef.current;
          if (!wid) return;
          deletedRef.current = true;
          if (debounceRef.current) {
            clearTimeout(debounceRef.current);
            debounceRef.current = null;
          }
          desiredDirtyRef.current = false;
          try {
            if (workerRef.current) await workerRef.current.catch(() => false);
            if (savedExistsRef.current || (await noteExists(noteId))) {
              const res = await deleteNote(noteId, wid);
              deleteRelativeFiles(res.localUris);
            }
            setSheet(null);
            leaveScreen();
          } catch (e) {
            deletedRef.current = false;
            Alert.alert('No se pudo eliminar', e instanceof Error ? e.message : 'Intenta de nuevo.');
          }
        },
      },
    ]);
  }, [noteId, leaveScreen]);

  const handleSelection = (selection: TextSelection) => {
    hasSelectionRef.current = true;
    selRef.current = selection;
    if (forcedPendingRef.current) {
      forcedPendingRef.current = false;
      setForcedSelection(null);
    }
  };
  const toolsVisible = formatOpen || (inputFocused && (Platform.OS === 'web' || keyboardVisible));
  const savedLabel = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'No se guardó' : '';
  const savedColor = saveState === 'error' ? c.danger : c.muted;
  const isNewDraft = isNewParam || !existingNote;

  const formatButtons = useMemo<{ action: MarkdownFormatAction; label: string; a11y: string; textStyle?: object }[]>(() => [
    { action: 'heading', label: 'H2', a11y: 'Encabezado de nivel 2' },
    { action: 'bold', label: 'B', a11y: 'Negrita', textStyle: { fontWeight: '700' } },
    { action: 'italic', label: 'I', a11y: 'Cursiva', textStyle: { fontStyle: 'italic' } },
    { action: 'list', label: '• Lista', a11y: 'Lista con viñetas' },
    { action: 'quote', label: '❝ Cita', a11y: 'Cita' },
    { action: 'code', label: '</> Código', a11y: 'Código en línea' },
    { action: 'link', label: 'Enlace', a11y: 'Insertar enlace' },
  ], []);

  if (!loaded) {
    return (
      <View style={[styles.center, { backgroundColor: c.canvas }]}>
        {loadError ? (
          <>
            <Text style={[theme.typography.noteHeading, { color: c.text, fontSize: 20, textAlign: 'center', marginBottom: 8 }]}>No se pudo abrir la nota</Text>
            <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: 16 }]}>{loadError}</Text>
            <Button label="Volver al lienzo" variant="primary" onPress={() => leaveScreen()} />
          </>
        ) : (
          <ActivityIndicator color={c.muted} />
        )}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={[styles.root, { backgroundColor: c.canvas }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 6, flex: 1 }}>
        <View style={styles.header}>
          <IconButton icon="chevron-down" label="Volver al lienzo" variant="filled" onPress={() => void handleBack()} testID="editor-back" />
          <View style={{ flex: 1 }} />
          {savedLabel ? (
            <Text style={[theme.typography.metadata, { color: savedColor, marginRight: 4 }]} accessibilityLiveRegion="polite">
              {savedLabel}
            </Text>
          ) : null}
          {previewMode ? (
            <IconButton icon="edit" label="Volver a edición" onPress={() => setPreviewMode(false)} testID="edit-note" />
          ) : null}
          <IconButton icon="more" label="Acciones de nota" onPress={() => setSheet('menu')} testID="editor-menu" />
        </View>

        {saveError ? (
          <View style={[styles.banner, { borderColor: c.danger, backgroundColor: c.surface }]} accessibilityLiveRegion="assertive">
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.label, { color: c.danger }]}>No se pudo guardar</Text>
              <Text style={[theme.typography.metadata, { color: c.text, marginTop: 2 }]}>{saveError} Tu texto sigue en el editor.</Text>
            </View>
            <Button label="Reintentar" onPress={() => void kickSave()} />
          </View>
        ) : null}

        {actionError ? (
          <View style={[styles.banner, { borderColor: c.danger, backgroundColor: c.surface }]} accessibilityLiveRegion="assertive">
            <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>{actionError}</Text>
            <Button label="Cerrar" variant="ghost" onPress={() => setActionError(null)} />
          </View>
        ) : null}

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={[styles.editorInner, { paddingBottom: Math.max(insets.bottom, 24) + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          {previewMode ? <MarkdownPreview markdown={body} theme={theme} renderMedia={renderMediaReadOnly} /> : !sourceMode ? (
            <InlineMarkdownEditor ref={blockEditorRef} value={body} theme={theme} autoFocus={isNewDraft && !body}
              selection={forcedSelection ?? undefined} onChange={handleChangeText} onSelection={handleSelection}
              renderMedia={renderMedia}
              onFocus={() => { setInputFocused(true); setSelectedMediaId(null); }}
              onBlur={() => { lastPushRef.current = 0; setInputFocused(false); setFormatOpen(false); }} />
          ) : (
            <TextInput
              ref={inputRef}
              multiline
              value={body}
              onChangeText={handleChangeText}
              onFocus={() => { setInputFocused(true); setSelectedMediaId(null); }}
              onBlur={() => { lastPushRef.current = 0; setInputFocused(false); setFormatOpen(false); }}
              onSelectionChange={(e) => handleSelection(e.nativeEvent.selection)}
              selection={forcedSelection ?? undefined}
              placeholder="Escribe…"
              placeholderTextColor={c.muted}
              style={[theme.typography.noteBody, styles.noteInput, { color: c.text, flexGrow: 1 }]}
              autoFocus={isNewDraft && !body}
              scrollEnabled={false}
              textAlignVertical="top"
              accessibilityLabel="Contenido de la nota"
              accessibilityHint="Escribe en Markdown. Los cambios se guardan automáticamente."
              testID="editor-input"
            />
          )}

        </ScrollView>

        {!previewMode && toolsVisible && !sheet ? (
          <View style={{ borderTopColor: c.divider, borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: keyboardVisible && keyboardHeight > 120 ? 4 : Math.max(insets.bottom, 8) + 4 }}>
            {formatOpen ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.formatBar} keyboardShouldPersistTaps="always">
                {formatButtons.map((item) => (
                  <Pressable
                    key={item.action}
                    accessibilityRole="button"
                    accessibilityLabel={item.a11y}
                    onPress={() => applyFormat(item.action)}
                    style={({ pressed }) => [styles.formatChip, { borderColor: c.divider, backgroundColor: pressed ? c.subtle : c.surface }]}
                  >
                    <Text style={[theme.typography.label, { color: c.text }, item.textStyle]}>{item.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.toolbar}
              style={{ flexGrow: 0 }}
            >
              <ToolButton label="Aa" active={formatOpen} onPress={() => setFormatOpen((v) => !v)} theme={theme} testID="format-toggle" a11yLabel="Formato de texto" />
              <ToolButton label="Imagen" icon="image" onPress={() => void handleAttachImage()} theme={theme} testID="image-button" />
              <ToolButton label="Archivo" icon="file" onPress={() => void handleAttachFile()} theme={theme} testID="file-button" />
              <ToolButton label="Dibujar" icon="sketch" onPress={() => void openNewSketch()} theme={theme} testID="draw-button" />
              <ToolButton label="Conectar" icon="link" onPress={() => void openConnect()} theme={theme} testID="connect-button" />
              {!sourceMode ? <ToolButton label="Listo" icon="check" onPress={() => blockEditorRef.current?.finish()} theme={theme} /> : null}
            </ScrollView>
          </View>
        ) : null}
      </View>

      {/* Menú de nota */}
      <Sheet visible={sheet === 'menu'} title="Nota" onClose={() => setSheet(null)}>
        <View>
          <RowAction
            icon="eye"
            label={previewMode ? 'Volver a edición' : 'Vista previa'}
            description={previewMode ? 'Seguir escribiendo en Markdown' : 'Leer la nota con formato renderizado'}
            onPress={() => { Keyboard.dismiss(); setFormatOpen(false); setPreviewMode((v) => !v); setSheet(null); }}
          />
          {!previewMode ? (
            <>
              <RowAction label="Formato de texto" description="Encabezados, listas, énfasis y enlaces" onPress={() => { setSheet(null); if (!sourceMode) blockEditorRef.current?.focus(); setFormatOpen(true); }} />
              <RowAction icon="edit" label={sourceMode ? "Edición por bloques" : "Editar Markdown completo"} description="Conserva el texto original y su sintaxis" onPress={() => { Keyboard.dismiss(); setInputFocused(false); setFormatOpen(false); setSourceMode(v => !v); setSheet(null); }} />
              {!sourceMode ? <RowAction icon="check" label="Finalizar edición de bloque" onPress={() => { blockEditorRef.current?.finish(); setSheet(null); }} /> : null}
              <RowAction icon="image" label="Insertar imagen" onPress={() => { setSheet(null); void handleAttachImage(); }} />
              <RowAction icon="file" label="Insertar archivo" onPress={() => { setSheet(null); void handleAttachFile(); }} />
              <RowAction icon="sketch" label="Dibujar" onPress={() => void openNewSketch()} />
              <RowAction icon="link" label="Conectar" onPress={() => void openConnect()} />
            </>
          ) : null}
          <RowAction icon="undo" label="Deshacer" description="Revierte el último cambio del documento" disabled={!canUndo} onPress={() => { performUndo(); setSheet(null); }} />
          <RowAction icon="redo" label="Rehacer" description="Reaplica el último cambio deshecho" disabled={!canRedo} onPress={() => { performRedo(); setSheet(null); }} />
          {retainedMedia.length > 0 ? <RowAction icon="file" label="Medios retirados" description={`${retainedMedia.length} · Recuperar o eliminar definitivamente`} onPress={()=>setSheet('retained-media')} /> : null}
          <RowAction icon="trash" label="Eliminar nota" description="Quita también sus conexiones y adjuntos" destructive onPress={handleDeleteFromEditor} />
        </View>
      </Sheet>

      <Sheet visible={sheet === 'retained-media'} title="Medios retirados" onClose={()=>setSheet(null)}>
        <Text style={[theme.typography.metadata,{color:c.muted}]}>Se conservan en el dispositivo hasta que decidas eliminarlos. No forman parte de los paquetes de contexto exportados.</Text>
        {retainedMedia.map(att=><View key={att.id} style={{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:c.divider,paddingBottom:8}}>
          <Text style={[theme.typography.label,{color:c.text}]} numberOfLines={2}>{att.name}</Text>
          <RowAction icon="undo" label="Recuperar" onPress={()=>recoverMedia(att)} />
          <RowAction icon="trash" label="Eliminar definitivamente" destructive onPress={()=>purgeMedia(att)} />
        </View>)}
      </Sheet>

      <ConnectSheet
        visible={sheet === 'connect' && !!connectState}
        onClose={() => setSheet(null)}
        workspaceId={workspaceId}
        sourceId={connectState?.sourceId ?? noteId}
        notes={connectData.notes}
        edges={connectData.edges}
        onConnected={() => showToast('Conexión guardada.')}
      />

      {/* Vista previa de imagen */}
      <Modal visible={!!previewAttachment} transparent animationType="fade" onRequestClose={() => setPreviewAttachment(null)} statusBarTranslucent>
        <View style={styles.imageBackdrop}>
          <View style={[styles.imageHeader, { paddingTop: insets.top + 8 }]}>
            <Text style={[theme.typography.label, { color: '#FFFFFF', flex: 1 }]} numberOfLines={1}>{previewAttachment?.name ?? ''}</Text>
            {previewAttachment && previewAttachment.kind === 'image' ? (
              <IconButton icon="share" label="Compartir imagen" color="#FFFFFF" onPress={() => void shareAttachment(previewAttachment)} />
            ) : null}
            <IconButton icon="close" label="Cerrar vista previa" color="#FFFFFF" onPress={() => setPreviewAttachment(null)} />
          </View>
          {previewAttachment ? (
            <Image source={{ uri: relativeToUri(previewAttachment.localUri) }} style={{ flex: 1 }} contentFit="contain" accessible accessibilityLabel={previewAttachment.name} />
          ) : null}
        </View>
      </Modal>

      {busyLabel ? (
        <View style={[styles.busyOverlay, { backgroundColor: c.backdrop }]}>
          <View style={[styles.busyCard, { backgroundColor: c.surface, borderColor: c.divider }]} accessibilityLiveRegion="polite">
            <ActivityIndicator color={c.muted} />
            <Text style={[theme.typography.label, { color: c.text, marginTop: 10 }]}>{busyLabel}</Text>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function ToolButton({ label, icon, active, onPress, theme, testID, a11yLabel }: {
  label: string;
  icon?: IconName;
  active?: boolean;
  onPress: () => void;
  theme: Theme;
  testID?: string;
  a11yLabel?: string;
}) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.toolButton,
        { backgroundColor: active ? c.accentSoft : pressed ? c.subtle : 'transparent' },
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={active ? c.accent : c.text} /> : null}
      <Text style={[theme.typography.label, { color: active ? c.accent : c.text, fontSize: 13 }]}>{label}</Text>
    </Pressable>
  );
}

const editorTouchTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 6, minHeight: 52 },
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 8,
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
  },
  editorInner: { maxWidth: 720, width: '100%', flexGrow: 1, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 24 },
  noteInput: { minHeight: 240, padding: 0 },
  attachments: { marginTop: 28 },
  attachmentBlock: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  inlineMedia: { borderRadius: 6, alignItems: 'center', overflow: 'hidden' },
  attRow: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 56 },
  attMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingRight: 4, borderRadius: 8, minHeight: 56 },
  thumbBox: { width: 56, height: 56, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  formatBar: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 2, gap: 8 },
  formatChip: { minHeight: editorTouchTarget, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 6, paddingBottom: 2, gap: 4 },
  toolButton: { minHeight: editorTouchTarget, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 8 },
  imageBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  imageHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 8, gap: 4 },
  busyOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  busyCard: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 20, alignItems: 'center', minWidth: 200 },
});
