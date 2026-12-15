import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle as SvgCircle, G, Line, Path as SvgPath, Rect } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, type Theme } from '@/design/theme';
import { Button, IconButton, RowAction } from '@/components/buttons';
import { Icon, type IconName } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { newId } from '@/domain/ids';
import {
  clamp,
  advanceCompassSweep,
  translateRuler,
  compassGuideToElement,
  compassHandleAt,
  compassHandles,
  createArc,
  createCircle,
  createSegment,
  DEG_TO_RAD,
  distance,
  distancePointToElement,
  elementLabel,
  elementPath,
  MIN_RADIUS,
  normalizeDeg,
  projectOnRuler,
  radToDeg,
  rulerFromParams,
  rulerHandleAt,
  rulerParams,
  type CompassGuide,
  type Point,
  type RulerGuide,
  defaultCompassGuide,
  defaultRulerGuide,
} from '@/domain/geometry';
import {
  addElement,
  addStroke,
  buildStrokePath,
  cloneSketch,
  createEmptySketch,
  createStroke,
  eraseAt,
  normalizeInkColor,
  replaceElement,
  sketchIsEmpty,
  strokeRenderWidth,
} from '@/domain/sketch';
import type { Attachment, GeometryElement, SketchDocument, Stroke, StrokePoint } from '@/domain/types';
import { noteExists, saveNote } from '@/infrastructure/db/repository';
import {
  createSketchForNote,
  loadSketchForEdit,
  persistSketch,
} from '@/application/attachments';
import { SketchPreview } from '@/features/sketch/SketchPreview';

type Tool = 'pen' | 'eraser' | 'ruler' | 'compass' | 'select' | 'hand';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const INK = '#171717';
const PAPER = '#FFFFFF';
const PAPER_BORDER = '#D4D4D4';
const MAX_HISTORY = 40;

const TOOL_META: Record<Tool, { label: string; icon: IconName; description: string }> = {
  hand: { label: 'Mover lienzo', icon: 'hand', description: 'Desplaza la hoja con un dedo sin modificar el dibujo.' },
  pen: { label: 'Lápiz', icon: 'pen', description: 'Trazo libre con presión si el dispositivo la reporta.' },
  eraser: { label: 'Borrador', icon: 'eraser', description: 'Borra trazos u objetos geométricos completos.' },
  ruler: { label: 'Regla', icon: 'ruler', description: 'Guía recta: traza segmentos alineados o ajusta longitud y ángulo.' },
  compass: { label: 'Compás', icon: 'compass', description: 'Círculos y arcos con centro, radio y apertura ajustables.' },
  select: { label: 'Seleccionar', icon: 'check-square', description: 'Elige un objeto geométrico para editarlo con valores exactos.' },
};

interface ViewState { scale: number; tx: number; ty: number }
interface RulerForm { x: string; y: string; length: string; angle: string }
interface CompassForm { x: string; y: string; r: string; start: string; sweep: string }
interface ElementForm { kind: 'segment' | 'circle' | 'arc'; x1?: string; y1?: string; x2?: string; y2?: string; cx?: string; cy?: string; r?: string; start?: string; sweep?: string }

type TouchInfo = { x: number; y: number; p: number };

type GestureState =
  | { kind: 'pen'; strokeId: string; points: StrokePoint[] }
  | { kind: 'eraser'; before: SketchDocument; changed: boolean }
  | { kind: 'hand'; start: Point; before: ViewState }
  | { kind: 'ruler-handle'; handle: 'p1' | 'p2'; before: RulerGuide }
  | { kind: 'ruler-move'; start: Point; before: RulerGuide }
  | { kind: 'ruler-draw'; start: Point; end: Point }
  | { kind: 'compass-handle'; handle: 'center' | 'radius' | 'start' | 'end'; before: CompassGuide; lastAngle: number }
  | { kind: 'compass-draw'; before: CompassGuide }
  | null;

function paramValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function fmt(value: number): string {
  const r = Math.round(value * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

function parseNum(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!normalized || normalized === '-' || normalized === '.' || normalized === '-.') return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function angleDegOf(center: Point, p: Point): number {
  return normalizeDeg(radToDeg(Math.atan2(p.y - center.y, p.x - center.x)));
}

function elementToForm(el: GeometryElement): ElementForm {
  if (el.type === 'segment') {
    return { kind: 'segment', x1: fmt(el.x1), y1: fmt(el.y1), x2: fmt(el.x2), y2: fmt(el.y2) };
  }
  if (el.type === 'circle') {
    return { kind: 'circle', cx: fmt(el.cx), cy: fmt(el.cy), r: fmt(el.r) };
  }
  return {
    kind: 'arc',
    cx: fmt(el.cx),
    cy: fmt(el.cy),
    r: fmt(el.r),
    start: fmt(normalizeDeg(radToDeg(el.startRad))),
    sweep: fmt(radToDeg(el.sweepRad)),
  };
}

export default function SketchEditorScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const c = theme.colors;
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ id: string; workspaceId?: string; noteId?: string; x?: string; y?: string }>();
  const routeId = paramValue(params.id) ?? 'nuevo';
  const isNew = routeId === 'nuevo';

  const [precisionOpen, setPrecisionOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [doc, setDoc] = useState<SketchDocument>(() => createEmptySketch());
  const [tool, setTool] = useState<Tool>('pen');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [view, setView] = useState<ViewState>({ scale: 1, tx: 0, ty: 0 });
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const [liveStroke, setLiveStroke] = useState<Stroke | null>(null);
  const [rulerPreview, setRulerPreview] = useState<{ start: Point; end: Point } | null>(null);
  const [rulerGuide, setRulerGuide] = useState<RulerGuide | null>(null);
  const [compassGuide, setCompassGuide] = useState<CompassGuide | null>(null);
  const [rulerForm, setRulerForm] = useState<RulerForm>({ x: '', y: '', length: '', angle: '' });
  const [rulerError, setRulerError] = useState<string | null>(null);
  const [compassForm, setCompassForm] = useState<CompassForm>({ x: '', y: '', r: '', start: '-90', sweep: '180' });
  const [compassError, setCompassError] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [elementForm, setElementForm] = useState<ElementForm | null>(null);
  const [elementError, setElementError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const canvasRef = useRef<React.ComponentRef<typeof View>>(null);
  const exportRef = useRef<React.ComponentRef<typeof View>>(null);
  const containerOriginRef = useRef({ x: 0, y: 0 });
  const canvasSizeRef = useRef({ w: 0, h: 0 });
  const fittedRef = useRef(false);
  const viewRef = useRef<ViewState>({ scale: 1, tx: 0, ty: 0 });
  const docRef = useRef<SketchDocument>(doc);
  const toolRef = useRef<Tool>('pen');
  const rulerRef = useRef<RulerGuide | null>(null);
  const compassRef = useRef<CompassGuide | null>(null);
  const workspaceIdRef = useRef<string>('');
  const noteIdRef = useRef<string>('');
  const placementRef = useRef<{ x: number; y: number } | null>(null);
  const attachmentRef = useRef<Attachment | null>(null);
  const gestureRef = useRef<GestureState>(null);
  const twoFingerRef = useRef<{ dist: number; mid: Point; view: ViewState } | null>(null);
  const ignoreTouchesRef = useRef(false);
  const undoStackRef = useRef<SketchDocument[]>([]);
  const redoStackRef = useRef<SketchDocument[]>([]);
  const persistDesiredRef = useRef<SketchDocument | null>(null);
  const persistWorkerRef = useRef<Promise<boolean> | null>(null);
  const leavingRef = useRef(false);
  const unmountedRef = useRef(false);

  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => { toolRef.current = tool; }, [tool]);

  const applyView = useCallback((next: ViewState) => {
    const clamped: ViewState = { scale: clamp(next.scale, 0.3, 8), tx: next.tx, ty: next.ty };
    viewRef.current = clamped;
    setView(clamped);
  }, []);

  const fitView = useCallback(() => {
    const { w, h } = canvasSizeRef.current;
    if (!w || !h) return;
    const top = insets.top + 62;
    const availW = Math.max(80, w - 24);
    const availH = Math.max(80, h - top - 12);
    const scale = clamp(Math.min(availW / docRef.current.width, availH / docRef.current.height), 0.3, 4);
    const tx = (w - docRef.current.width * scale) / 2;
    const ty = top + (availH - docRef.current.height * scale) / 2;
    applyView({ scale, tx, ty });
  }, [applyView, insets.top]);

  // -------------------------------------------------------------------------
  // Carga inicial
  // -------------------------------------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (isNew) {
          workspaceIdRef.current = paramValue(params.workspaceId) ?? '';
          noteIdRef.current = paramValue(params.noteId) ?? '';
          const px = Number(paramValue(params.x));
          const py = Number(paramValue(params.y));
          placementRef.current = Number.isFinite(px) && Number.isFinite(py) && paramValue(params.x) !== '' ? { x: px, y: py } : null;
          const empty = createEmptySketch();
          docRef.current = empty;
          if (alive) {
            setDoc(empty);
            setSaveState('idle');
            setLoaded(true);
          }
        } else {
          const record = await loadSketchForEdit(routeId);
          if (!alive) return;
          if (!record) {
            setLoadError('El boceto ya no existe o fue eliminado.');
            return;
          }
          workspaceIdRef.current = record.attachment.workspaceId;
          noteIdRef.current = record.attachment.noteId;
          attachmentRef.current = record.attachment;
          docRef.current = record.doc;
          setDoc(record.doc);
          setSaveState('saved');
          setLoaded(true);
        }
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'No se pudo abrir el boceto.');
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, isNew]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Persistencia serializada
  // -------------------------------------------------------------------------
  const kickPersist = useCallback((): Promise<boolean> => {
    if (persistWorkerRef.current) return persistWorkerRef.current;
    const run = async (): Promise<boolean> => {
      while (persistDesiredRef.current) {
        const target = persistDesiredRef.current;
        persistDesiredRef.current = null;
        if (!unmountedRef.current) {
          setSaveState('saving');
          setSaveError(null);
        }
        try {
          let att = attachmentRef.current;
          if (!att) {
            const wid = workspaceIdRef.current;
            const nid = noteIdRef.current;
            if (!wid || !nid) throw new Error('Falta la nota de origen del boceto.');
            if (!(await noteExists(nid))) {
              const placement = placementRef.current ? { x: placementRef.current.x, y: placementRef.current.y, width: 208, height: 104 } : undefined;
              await saveNote({ id: nid, workspaceId: wid, body: '', initialPlacement: placement });
            }
            const created = await createSketchForNote(wid, nid, target);
            att = created.attachment;
            attachmentRef.current = att;
          } else {
            await persistSketch(att, target);
          }
          if (!unmountedRef.current && !persistDesiredRef.current) {
            setSaveError(null);
            setSaveState('saved');
          }
        } catch (e) {
          persistDesiredRef.current = persistDesiredRef.current ?? target;
          if (!unmountedRef.current) {
            setSaveError(e instanceof Error ? e.message : 'No se pudo guardar el boceto.');
            setSaveState('error');
          }
          return false;
        }
      }
      return true;
    };
    let p: Promise<boolean>;
    p = run().finally(() => { if (persistWorkerRef.current === p) persistWorkerRef.current = null; });
    persistWorkerRef.current = p;
    return p;
  }, []);

  const schedulePersist = useCallback((target: SketchDocument) => {
    persistDesiredRef.current = target;
    void kickPersist().then(() => {
      if (persistDesiredRef.current && !persistWorkerRef.current) void kickPersist();
    });
  }, [kickPersist]);

  const updateHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const pushUndoSnapshot = useCallback((snapshot: SketchDocument) => {
    undoStackRef.current.push(cloneSketch(snapshot));
    if (undoStackRef.current.length > MAX_HISTORY) undoStackRef.current.shift();
  }, []);

  /** Aplica una operación confirmada: registra historial y persiste. */
  const commitDoc = useCallback((next: SketchDocument) => {
    const prev = docRef.current;
    if (next === prev) return;
    pushUndoSnapshot(prev);
    redoStackRef.current = [];
    updateHistoryFlags();
    docRef.current = next;
    setDoc(next);
    schedulePersist(next);
  }, [pushUndoSnapshot, schedulePersist, updateHistoryFlags]);

  const performUndo = useCallback(() => {
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    redoStackRef.current.push(cloneSketch(docRef.current));
    updateHistoryFlags();
    docRef.current = entry;
    setDoc(entry);
    setLiveStroke(null);
    setRulerPreview(null);
    setSelectedElementId(null);
    setElementForm(null);
    setElementError(null);
    schedulePersist(entry);
  }, [schedulePersist, updateHistoryFlags]);

  const performRedo = useCallback(() => {
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    undoStackRef.current.push(cloneSketch(docRef.current));
    updateHistoryFlags();
    docRef.current = entry;
    setDoc(entry);
    setLiveStroke(null);
    setRulerPreview(null);
    setSelectedElementId(null);
    setElementForm(null);
    setElementError(null);
    schedulePersist(entry);
  }, [schedulePersist, updateHistoryFlags]);

  const handleBack = useCallback(async () => {
    if (leavingRef.current) return;
    if (sketchIsEmpty(docRef.current) && !attachmentRef.current) {
      router.back();
      return;
    }
    leavingRef.current = true;
    try {
      if (!persistWorkerRef.current && docRef.current !== persistDesiredRef.current) {
        // Asegurar que el último estado esté en cola.
        if (saveState !== 'saved') {
          persistDesiredRef.current = docRef.current;
        }
      }
      if (persistDesiredRef.current || persistWorkerRef.current) {
        const ok = await kickPersist();
        if (!ok && persistDesiredRef.current) {
          leavingRef.current = false;
          Alert.alert('No se pudo guardar el boceto', saveError ?? 'Revisa el espacio disponible e inténtalo de nuevo.', [
            { text: 'Seguir aquí', style: 'cancel' },
            { text: 'Salir sin guardar', style: 'destructive', onPress: () => router.back() },
          ]);
          return;
        }
      }
      router.back();
    } catch (e) {
      leavingRef.current = false;
      Alert.alert('No se pudo guardar el boceto', e instanceof Error ? e.message : 'Inténtalo de nuevo.');
    }
  }, [kickPersist, router, saveError, saveState]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  // -------------------------------------------------------------------------
  // Herramientas, guías y formularios
  // -------------------------------------------------------------------------
  const syncRulerForm = useCallback((g: RulerGuide) => {
    const p = rulerParams(g);
    setRulerForm({ x: fmt(p.x), y: fmt(p.y), length: fmt(p.length), angle: fmt(p.angleDeg) });
  }, []);

  const syncCompassForm = useCallback((g: CompassGuide) => {
    setCompassForm({ x: fmt(g.cx), y: fmt(g.cy), r: fmt(g.r), start: fmt(g.startDeg), sweep: fmt(g.sweepDeg) });
  }, []);

  const updateRulerGuide = useCallback((g: RulerGuide) => {
    rulerRef.current = g;
    setRulerGuide(g);
    syncRulerForm(g);
  }, [syncRulerForm]);

  const updateCompassGuide = useCallback((g: CompassGuide) => {
    compassRef.current = g;
    setCompassGuide(g);
    syncCompassForm(g);
  }, [syncCompassForm]);

  const selectTool = useCallback((next: Tool) => {
    setToolsOpen(false);
    setPrecisionOpen(false);
    toolRef.current = next;
    setTool(next);
    gestureRef.current = null;
    setLiveStroke(null);
    setRulerPreview(null);
    setElementError(null);
    setElementForm(null);
    if (next !== 'select') setSelectedElementId(null);
    if (next === 'ruler') {
      const existing = rulerRef.current;
      const g = existing ?? defaultRulerGuide(docRef.current.width, docRef.current.height);
      setRulerError(null);
      updateRulerGuide(g);
      if (!existing) setRulerGuide(g);
    } else if (next === 'compass') {
      const existing = compassRef.current;
      const g = existing ?? defaultCompassGuide(docRef.current.width, docRef.current.height);
      setCompassError(null);
      updateCompassGuide(g);
    }
  }, [updateCompassGuide, updateRulerGuide]);

  const updateRulerField = useCallback((key: keyof RulerForm, value: string) => {
    const next = { ...rulerForm, [key]: value };
    setRulerForm(next);
    const x = parseNum(next.x);
    const y = parseNum(next.y);
    const length = parseNum(next.length);
    const angle = parseNum(next.angle);
    if (x === null || y === null || length === null || angle === null) {
      setRulerError('Introduce números válidos en todos los campos.');
      return;
    }
    try {
      const g = rulerFromParams(x, y, length, angle);
      rulerRef.current = g;
      setRulerGuide(g);
      setRulerError(null);
    } catch (e) {
      setRulerError(e instanceof Error ? e.message : 'Valores inválidos para la regla.');
    }
  }, [rulerForm]);

  const updateCompassField = useCallback((key: keyof CompassForm, value: string) => {
    const next = { ...compassForm, [key]: value };
    setCompassForm(next);
    const base = compassRef.current;
    if (!base) return;
    const x = parseNum(next.x);
    const y = parseNum(next.y);
    const r = parseNum(next.r);
    if (x === null || y === null || r === null) {
      setCompassError('Introduce números válidos en centro y radio.');
      return;
    }
    let startDeg = base.startDeg;
    let sweepDeg = base.sweepDeg;
    if (base.arc) {
      const start = parseNum(next.start);
      const sweep = parseNum(next.sweep);
      if (start === null || sweep === null) {
        setCompassError('Introduce ángulos válidos para el arco.');
        return;
      }
      startDeg = start;
      sweepDeg = sweep;
    }
    const candidate: CompassGuide = { ...base, cx: x, cy: y, r, startDeg, sweepDeg };
    try {
      compassGuideToElement(candidate);
      compassRef.current = candidate;
      setCompassGuide(candidate);
      setCompassError(null);
    } catch (e) {
      setCompassError(e instanceof Error ? e.message : 'Valores inválidos para el compás.');
    }
  }, [compassForm]);

  const setCompassArcMode = useCallback((arc: boolean) => {
    const base = compassRef.current;
    if (!base) return;
    const next: CompassGuide = { ...base, arc, startDeg: arc ? -90 : base.startDeg, sweepDeg: arc ? 180 : base.sweepDeg };
    updateCompassGuide(next);
    setCompassError(null);
  }, [updateCompassGuide]);

  const confirmCompass = useCallback(() => {
    const guide = compassRef.current;
    if (!guide) return;
    try {
      const el = compassGuideToElement(guide);
      commitDoc(addElement(docRef.current, el));
    } catch (e) {
      setCompassError(e instanceof Error ? e.message : 'No se pudo crear el elemento.');
    }
  }, [commitDoc]);

  const addRulerSegment = useCallback(() => {
    const guide = rulerRef.current;
    if (!guide) return;
    try {
      const el = createSegment(guide.p1.x, guide.p1.y, guide.p2.x, guide.p2.y);
      commitDoc(addElement(docRef.current, el));
    } catch (e) {
      setRulerError(e instanceof Error ? e.message : 'No se pudo crear el segmento.');
    }
  }, [commitDoc]);

  const updateElementField = useCallback((key: keyof ElementForm, value: string) => {
    setElementForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setElementError(null);
  }, []);

  const applyElementChanges = useCallback(() => {
    const el = docRef.current.elements.find((e) => e.id === selectedElementId);
    const form = elementForm;
    if (!el || !form) return;
    try {
      let updated: GeometryElement;
      if (el.type === 'segment') {
        const x1 = parseNum(form.x1 ?? '');
        const y1 = parseNum(form.y1 ?? '');
        const x2 = parseNum(form.x2 ?? '');
        const y2 = parseNum(form.y2 ?? '');
        if (x1 === null || y1 === null || x2 === null || y2 === null) throw new Error('Introduce coordenadas válidas.');
        updated = createSegment(x1, y1, x2, y2, el.id);
      } else if (el.type === 'circle') {
        const cx = parseNum(form.cx ?? '');
        const cy = parseNum(form.cy ?? '');
        const r = parseNum(form.r ?? '');
        if (cx === null || cy === null || r === null) throw new Error('Introduce centro y radio válidos.');
        updated = createCircle(cx, cy, r, el.id);
      } else {
        const cx = parseNum(form.cx ?? '');
        const cy = parseNum(form.cy ?? '');
        const r = parseNum(form.r ?? '');
        const start = parseNum(form.start ?? '');
        const sweep = parseNum(form.sweep ?? '');
        if (cx === null || cy === null || r === null || start === null || sweep === null) throw new Error('Introduce valores válidos para el arco.');
        updated = createArc(cx, cy, r, start * DEG_TO_RAD, sweep * DEG_TO_RAD, el.id);
      }
      commitDoc(replaceElement(docRef.current, updated));
      setElementForm(elementToForm(updated));
      setElementError(null);
    } catch (e) {
      setElementError(e instanceof Error ? e.message : 'Valores inválidos.');
    }
  }, [commitDoc, elementForm, selectedElementId]);

  const deleteSelectedElement = useCallback(() => {
    const id = selectedElementId;
    if (!id) return;
    const next: SketchDocument = { ...docRef.current, elements: docRef.current.elements.filter((el) => el.id !== id) };
    commitDoc(next);
    setSelectedElementId(null);
    setElementForm(null);
    setElementError(null);
  }, [commitDoc, selectedElementId]);

  // -------------------------------------------------------------------------
  // Exportar PNG (vista previa vectorial sin controles)
  // -------------------------------------------------------------------------
  const exportPng = useCallback(async () => {
    if (sketchIsEmpty(docRef.current)) {
      showToast('Dibuja algo antes de exportar.');
      return;
    }
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        showToast('Compartir no está disponible en este dispositivo.');
        return;
      }
      setExporting(true);
      // Esperar a que la vista vectorial oculta termine de montarse antes de capturarla.
      await new Promise<void>((resolve) => setTimeout(resolve, 160));
      const uri = await captureRef(exportRef, { format: 'png', quality: 1, result: 'tmpfile' });
      setExporting(false);
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Boceto de Margen' });
    } catch {
      setExporting(false);
      showToast('No se pudo exportar el PNG.');
    }
  }, [showToast]);

  // -------------------------------------------------------------------------
  // Entrada táctil / lápiz sobre el lienzo
  // -------------------------------------------------------------------------
  const touchesFromEvent = (e: GestureResponderEvent): TouchInfo[] => {
    const native = e.nativeEvent as unknown as {
      touches?: { pageX: number; pageY: number; force?: number; pressure?: number }[];
      pageX?: number;
      pageY?: number;
      locationX?: number;
      locationY?: number;
      force?: number;
      pressure?: number;
    };
    // El origen local se deriva del toque primario del propio evento:
    // así evitamos diferencias entre pageY y measureInWindow (barra de estado).
    const originX = native.pageX != null && native.locationX != null ? native.pageX - native.locationX : containerOriginRef.current.x;
    const originY = native.pageY != null && native.locationY != null ? native.pageY - native.locationY : containerOriginRef.current.y;
    const list = native.touches && native.touches.length
      ? native.touches
      : native.pageX != null && native.pageY != null
        ? [{ pageX: native.pageX, pageY: native.pageY, force: native.force, pressure: native.pressure }]
        : [];
    return list.map((t) => {
      const raw = t.force ?? t.pressure;
      const p = typeof raw === 'number' && raw > 0 ? clamp(raw, 0.05, 1) : 0.5;
      return { x: t.pageX - originX, y: t.pageY - originY, p };
    });
  };

  const toDocPoint = (local: TouchInfo | Point): Point => {
    const v = viewRef.current;
    return { x: (local.x - v.tx) / v.scale, y: (local.y - v.ty) / v.scale };
  };

  const cancelGesture = () => {
    const g = gestureRef.current;
    if (g?.kind === 'eraser' && g.changed) {
      docRef.current = g.before;
      setDoc(g.before);
    } else if ((g?.kind === 'ruler-handle' || g?.kind === 'ruler-move')) {
      updateRulerGuide(g.before);
    } else if (g?.kind === 'compass-handle' || g?.kind === 'compass-draw') {
      updateCompassGuide(g.before);
    }
    gestureRef.current = null;
    setLiveStroke(null);
    setRulerPreview(null);
  };

  const beginTwoFinger = (touches: TouchInfo[]) => {
    cancelGesture();
    ignoreTouchesRef.current = true;
    const [a, b] = touches;
    if (!a || !b) return;
    twoFingerRef.current = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      view: viewRef.current,
    };
  };

  const updateTwoFinger = (touches: TouchInfo[]) => {
    const st = twoFingerRef.current;
    const [a, b] = touches;
    if (!st || !a || !b) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const nextScale = clamp(st.view.scale * (dist / st.dist), 0.3, 8);
    const anchor = { x: (st.mid.x - st.view.tx) / st.view.scale, y: (st.mid.y - st.view.ty) / st.view.scale };
    applyView({ scale: nextScale, tx: mid.x - anchor.x * nextScale, ty: mid.y - anchor.y * nextScale });
  };

  const eraseAtPoint = (docPoint: Point, scale: number) => {
    const g = gestureRef.current;
    const next = eraseAt(docRef.current, docPoint, 12 / scale + 3);
    if (next) {
      docRef.current = next;
      setDoc(next);
      if (g && g.kind === 'eraser') g.changed = true;
    }
  };

  const beginSingleTouch = (touch: TouchInfo) => {
    const currentTool = toolRef.current;
    const docPoint = toDocPoint(touch);
    const v = viewRef.current;
    if (currentTool === 'hand') {
      gestureRef.current = { kind: 'hand', start: { x: touch.x, y: touch.y }, before: v };
    } else if (currentTool === 'pen') {
      const strokeId = newId('stroke');
      const points: StrokePoint[] = [{ x: docPoint.x, y: docPoint.y, p: touch.p }];
      gestureRef.current = { kind: 'pen', strokeId, points };
      setLiveStroke({ id: strokeId, color: INK, width: 2.6, points });
    } else if (currentTool === 'eraser') {
      gestureRef.current = { kind: 'eraser', before: docRef.current, changed: false };
      eraseAtPoint(docPoint, v.scale);
    } else if (currentTool === 'ruler') {
      const guide = rulerRef.current;
      if (!guide) return;
      const handle = rulerHandleAt(docPoint, guide, 26 / v.scale);
      const middle = { x: (guide.p1.x + guide.p2.x) / 2, y: (guide.p1.y + guide.p2.y) / 2 };
      if (handle) {
        gestureRef.current = { kind: 'ruler-handle', handle, before: guide };
      } else if (distance(docPoint, middle) * v.scale <= 18) {
        gestureRef.current = { kind: 'ruler-move', start: docPoint, before: guide };
      } else {
        const start = projectOnRuler(docPoint, guide);
        // Touches far from the guide are not accidental straight strokes.
        if (distance(docPoint, start) * v.scale > 24) return;
        gestureRef.current = { kind: 'ruler-draw', start, end: start };
        setRulerPreview({ start, end: start });
      }
    } else if (currentTool === 'compass') {
      const guide = compassRef.current;
      if (!guide) return;
      const handle = compassHandleAt(docPoint, guide, 28 / v.scale);
      if (handle) {
        gestureRef.current = { kind: 'compass-handle', handle, before: guide, lastAngle: angleDegOf({ x: guide.cx, y: guide.cy }, docPoint) };
      } else {
        gestureRef.current = { kind: 'compass-draw', before: guide };
        updateCompassGuide({ ...guide, cx: docPoint.x, cy: docPoint.y, r: MIN_RADIUS });
      }
    } else if (currentTool === 'select') {
      const tol = 16 / v.scale;
      let found: string | null = null;
      for (let i = docRef.current.elements.length - 1; i >= 0; i -= 1) {
        const el = docRef.current.elements[i];
        if (distancePointToElement(docPoint, el) <= tol) {
          found = el.id;
          break;
        }
      }
      setSelectedElementId(found);
      const picked = found ? docRef.current.elements.find((el) => el.id === found) ?? null : null;
      setElementForm(picked ? elementToForm(picked) : null);
      setElementError(null);
    }
  };

  const handleResponderGrant = (e: GestureResponderEvent) => {
    if (saveState === 'error') return;
    const touches = touchesFromEvent(e);
    if (touches.length >= 2) {
      beginTwoFinger(touches);
      return;
    }
    ignoreTouchesRef.current = false;
    twoFingerRef.current = null;
    if (touches[0]) beginSingleTouch(touches[0]);
  };

  const handleResponderStart = (e: GestureResponderEvent) => {
    const touches = touchesFromEvent(e);
    if (touches.length >= 2 && !twoFingerRef.current) beginTwoFinger(touches);
  };

  const handleResponderMove = (e: GestureResponderEvent) => {
    const touches = touchesFromEvent(e);
    if (touches.length >= 2) {
      if (!twoFingerRef.current) beginTwoFinger(touches);
      else updateTwoFinger(touches);
      return;
    }
    if (ignoreTouchesRef.current) return;
    const g = gestureRef.current;
    const touch = touches[0];
    if (!g || !touch) return;
    const docPoint = toDocPoint(touch);
    const v = viewRef.current;
    if (g.kind === 'hand') {
      applyView({ ...g.before, tx: g.before.tx + touch.x - g.start.x, ty: g.before.ty + touch.y - g.start.y });
    } else if (g.kind === 'pen') {
      const last = g.points[g.points.length - 1];
      if (Math.hypot(docPoint.x - last.x, docPoint.y - last.y) < 0.8) return;
      g.points.push({ x: docPoint.x, y: docPoint.y, p: touch.p });
      setLiveStroke({ id: g.strokeId, color: INK, width: 2.6, points: [...g.points] });
    } else if (g.kind === 'eraser') {
      eraseAtPoint(docPoint, v.scale);
    } else if (g.kind === 'ruler-move') {
      updateRulerGuide(translateRuler(g.before, docPoint.x - g.start.x, docPoint.y - g.start.y));
    } else if (g.kind === 'ruler-handle') {
      const cur = rulerRef.current;
      if (!cur) return;
      const next = g.handle === 'p1' ? { ...cur, p1: docPoint } : { ...cur, p2: docPoint };
      if (distance(next.p1, next.p2) < 1) return;
      updateRulerGuide(next);
    } else if (g.kind === 'ruler-draw') {
      const guide = rulerRef.current;
      if (!guide) return;
      const end = projectOnRuler(docPoint, guide);
      g.end = end;
      setRulerPreview({ start: g.start, end });
    } else if (g.kind === 'compass-handle') {
      const cur = compassRef.current;
      if (!cur) return;
      if (g.handle === 'center') {
        updateCompassGuide({ ...cur, cx: docPoint.x, cy: docPoint.y });
      } else if (g.handle === 'radius') {
        updateCompassGuide({ ...cur, r: Math.max(MIN_RADIUS, distance({ x: cur.cx, y: cur.cy }, docPoint)) });
      } else if (g.handle === 'start') {
        updateCompassGuide({ ...cur, startDeg: angleDegOf({ x: cur.cx, y: cur.cy }, docPoint) });
      } else if (g.handle === 'end') {
        const angle = angleDegOf({ x: cur.cx, y: cur.cy }, docPoint);
        const sweep = advanceCompassSweep(cur.sweepDeg, g.lastAngle, angle);
        g.lastAngle = angle;
        updateCompassGuide({ ...cur, sweepDeg: sweep });
      }
    } else if (g.kind === 'compass-draw') {
      const cur = compassRef.current;
      if (!cur) return;
      updateCompassGuide({ ...cur, r: Math.max(MIN_RADIUS, distance({ x: cur.cx, y: cur.cy }, docPoint)) });
    }
  };

  const finishGesture = () => {
    const g = gestureRef.current;
    gestureRef.current = null;
    twoFingerRef.current = null;
    if (ignoreTouchesRef.current) {
      ignoreTouchesRef.current = false;
      return;
    }
    if (!g) return;
    if (g.kind === 'pen') {
      setLiveStroke(null);
      if (g.points.length) {
        try {
          const stroke = createStroke(g.points, { id: g.strokeId, color: INK, width: 2.6 });
          commitDoc(addStroke(docRef.current, stroke));
        } catch {
          // trazo inválido: se descarta
        }
      }
    } else if (g.kind === 'eraser') {
      if (g.changed) {
        pushUndoSnapshot(g.before);
        redoStackRef.current = [];
        updateHistoryFlags();
        schedulePersist(docRef.current);
      }
    } else if (g.kind === 'ruler-draw') {
      setRulerPreview(null);
      if (distance(g.start, g.end) >= 1) {
        try {
          const el = createSegment(g.start.x, g.start.y, g.end.x, g.end.y);
          commitDoc(addElement(docRef.current, el));
        } catch {
          // segmento demasiado corto
        }
      }
    }
  };

  // -------------------------------------------------------------------------
  // Layout del lienzo
  // -------------------------------------------------------------------------
  const handleCanvasLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    canvasSizeRef.current = { w: width, h: height };
    setCanvasSize((prev) => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    requestAnimationFrame(() => {
      canvasRef.current?.measureInWindow((x, y) => {
        containerOriginRef.current = { x, y };
      });
    });
    if (!fittedRef.current && loaded && width > 0) {
      fittedRef.current = true;
      requestAnimationFrame(() => fitView());
    }
  };

  useEffect(() => {
    if (loaded && canvasSizeRef.current.w > 0 && !fittedRef.current) {
      fittedRef.current = true;
      fitView();
    }
  }, [loaded, fitView]);

  const zoomBy = (factor: number) => {
    const { w, h } = canvasSizeRef.current;
    const v = viewRef.current;
    const cx = w / 2;
    const cy = (insets.top + 62 + h) / 2;
    const nextScale = clamp(v.scale * factor, 0.3, 8);
    const k = nextScale / v.scale;
    applyView({ scale: nextScale, tx: cx - (cx - v.tx) * k, ty: cy - (cy - v.ty) * k });
  };

  // Derivados de render
  const selectedElement = useMemo(
    () => (selectedElementId ? doc.elements.find((el) => el.id === selectedElementId) ?? null : null),
    [doc.elements, selectedElementId],
  );
  const guideColor = c.accent;
  const handleRadius = 9 / view.scale;
  const handleStroke = 2 / view.scale;

  const renderGuides = () => {
    const parts: React.ReactNode[] = [];
    if ((tool === 'ruler' || rulerPreview) && rulerGuide) {
      parts.push(
        <Line
          key="ruler-line"
          x1={rulerGuide.p1.x}
          y1={rulerGuide.p1.y}
          x2={rulerGuide.p2.x}
          y2={rulerGuide.p2.y}
          stroke={guideColor}
          strokeWidth={1.2 / view.scale}
          strokeDasharray={`${4 / view.scale} ${4 / view.scale}`}
        />,
      );
      parts.push(
        <SvgCircle key="ruler-p1" cx={rulerGuide.p1.x} cy={rulerGuide.p1.y} r={handleRadius} fill={PAPER} stroke={guideColor} strokeWidth={handleStroke} />,
        <SvgCircle key="ruler-p2" cx={rulerGuide.p2.x} cy={rulerGuide.p2.y} r={handleRadius} fill={PAPER} stroke={guideColor} strokeWidth={handleStroke} />,
        <SvgCircle key="ruler-center" cx={(rulerGuide.p1.x + rulerGuide.p2.x) / 2} cy={(rulerGuide.p1.y + rulerGuide.p2.y) / 2} r={handleRadius} fill={guideColor} stroke={PAPER} strokeWidth={handleStroke} />,
      );
    }
    if (tool === 'compass' && compassGuide) {
      const guideEl: GeometryElement = compassGuide.arc
        ? { id: 'guide', type: 'arc', cx: compassGuide.cx, cy: compassGuide.cy, r: compassGuide.r, startRad: compassGuide.startDeg * DEG_TO_RAD, sweepRad: compassGuide.sweepDeg * DEG_TO_RAD }
        : { id: 'guide', type: 'circle', cx: compassGuide.cx, cy: compassGuide.cy, r: compassGuide.r };
      if (!compassGuide.arc || Math.abs(compassGuide.sweepDeg) <= 360) {
        try {
          parts.push(
            <SvgPath
              key="compass-guide"
              d={elementPath(guideEl)}
              stroke={guideColor}
              strokeWidth={1.2 / view.scale}
              strokeDasharray={`${4 / view.scale} ${4 / view.scale}`}
              fill="none"
            />,
          );
        } catch {
          // guía inválida temporalmente mientras se edita
        }
      }
      const h = compassHandles(compassGuide);
      const handles: Point[] = [h.center, h.radius];
      if (compassGuide.arc) handles.push(h.start, h.end);
      handles.forEach((pt, index) => {
        parts.push(
          <SvgCircle key={`compass-h-${index}`} cx={pt.x} cy={pt.y} r={handleRadius} fill={PAPER} stroke={guideColor} strokeWidth={handleStroke} />,
        );
      });
    }
    return parts;
  };

  const guidesVisible = (tool === 'ruler' || tool === 'compass') && !sketchIsEmpty(doc) ? true : tool === 'ruler' || tool === 'compass';

  if (!loaded) {
    return (
      <View style={[styles.center, { backgroundColor: c.canvas }]}>
        {loadError ? (
          <>
            <Text style={[theme.typography.noteHeading, { color: c.text, fontSize: 20, textAlign: 'center', marginBottom: 8 }]}>No se pudo abrir el boceto</Text>
            <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: 16 }]}>{loadError}</Text>
            <Button label="Volver" variant="primary" onPress={() => router.back()} />
          </>
        ) : (
          <ActivityIndicator color={c.muted} />
        )}
      </View>
    );
  }

  const savedLabel = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'No se guardó' : '';

  return (
    <KeyboardAvoidingView style={[styles.root, { backgroundColor: c.canvas }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View
        ref={canvasRef}
        style={[styles.canvasArea, { backgroundColor: c.canvas }]}
        onLayout={handleCanvasLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={handleResponderGrant}
        onResponderStart={handleResponderStart}
        onResponderMove={handleResponderMove}
        onResponderRelease={finishGesture}
        onResponderTerminate={() => { cancelGesture(); twoFingerRef.current = null; ignoreTouchesRef.current = false; }}
      >
        {canvasSize.w > 0 && canvasSize.h > 0 ? (
          <Svg width={canvasSize.w} height={canvasSize.h} pointerEvents="none">
            <G transform={`translate(${view.tx}, ${view.ty}) scale(${view.scale})`}>
              <Rect x={0} y={0} width={doc.width} height={doc.height} fill={PAPER} stroke={PAPER_BORDER} strokeWidth={1 / view.scale} />
              {doc.strokes.map((stroke) => (
                <SvgPath
                  key={stroke.id}
                  d={buildStrokePath(stroke.points)}
                  stroke={normalizeInkColor(stroke.color)}
                  strokeWidth={strokeRenderWidth(stroke)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ))}
              {liveStroke ? (
                <SvgPath
                  d={buildStrokePath(liveStroke.points)}
                  stroke={INK}
                  strokeWidth={strokeRenderWidth(liveStroke)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ) : null}
              {doc.elements.map((el) => {
                const isSelected = selectedElementId === el.id;
                return (
                  <SvgPath
                    key={el.id}
                    d={elementPath(el)}
                    stroke={isSelected ? c.accent : INK}
                    strokeWidth={isSelected ? 3 : 2}
                    strokeLinecap="round"
                    fill="none"
                  />
                );
              })}
              {rulerPreview ? (
                <Line
                  x1={rulerPreview.start.x}
                  y1={rulerPreview.start.y}
                  x2={rulerPreview.end.x}
                  y2={rulerPreview.end.y}
                  stroke={INK}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              ) : null}
              {guidesVisible ? renderGuides() : null}
            </G>
          </Svg>
        ) : null}

        {/* Barra superior flotante */}
        <View style={[styles.header, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
          <IconButton icon="chevron-down" label="Volver a la nota" variant="outlined" onPress={() => void handleBack()} style={{ backgroundColor: c.surface }} testID="sketch-back" />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[theme.typography.metadata, { color: c.text, fontWeight: '600' }]}>Boceto</Text>
            <Text style={[theme.typography.caption, { color: saveState === 'error' ? c.danger : c.muted }]} accessibilityLiveRegion="polite">
              {savedLabel}
            </Text>
          </View>
          <IconButton icon="undo" label="Deshacer" variant="outlined" onPress={performUndo} disabled={!canUndo} style={{ backgroundColor: c.surface }} testID="sketch-undo" />
          <IconButton icon="redo" label="Rehacer" variant="outlined" onPress={performRedo} disabled={!canRedo} style={{ backgroundColor: c.surface }} testID="sketch-redo" />
          <IconButton icon="share" label="Exportar boceto como PNG" variant="outlined" onPress={() => void exportPng()} style={{ backgroundColor: c.surface }} testID="sketch-export" />
        </View>

        {saveError ? (
          <View style={[styles.errorBanner, { top: insets.top + 64, backgroundColor: c.surface, borderColor: c.danger }]} accessibilityLiveRegion="assertive">
            <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>{saveError}</Text>
            <Button
              label="Reintentar"
              onPress={() => {
                persistDesiredRef.current = persistDesiredRef.current ?? docRef.current;
                void kickPersist();
              }}
            />
          </View>
        ) : null}
      </View>

      {/* Panel contextual de instrumentos geométricos */}
      {tool === 'ruler' && rulerGuide ? (
        <View style={[styles.panelWrap, { borderTopColor: c.divider, backgroundColor: c.canvas }]}>
          <View style={styles.panelTitleRow}>
            <Text style={[theme.typography.label, { color: c.text, flex: 1 }]}>Regla · {fmt(rulerParams(rulerGuide).length)} u · {fmt(rulerParams(rulerGuide).angleDeg)}°</Text>
            <Button label={precisionOpen ? "Ocultar valores" : "Valores"} variant="ghost" onPress={() => setPrecisionOpen(v => !v)} />
          </View>
          <Text style={[theme.typography.caption, { color: c.muted, marginBottom: 6 }]}>
            Mueve el centro, ajusta los extremos o traza sobre la guía. Las medidas son unidades del documento.
          </Text>
          {precisionOpen ? <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
            <View style={styles.fieldsRow}>
              <NumField label="X" value={rulerForm.x} onChange={(v) => updateRulerField('x', v)} theme={theme} />
              <NumField label="Y" value={rulerForm.y} onChange={(v) => updateRulerField('y', v)} theme={theme} />
              <NumField label="Longitud" value={rulerForm.length} onChange={(v) => updateRulerField('length', v)} theme={theme} />
              <NumField label="Ángulo (°)" value={rulerForm.angle} onChange={(v) => updateRulerField('angle', v)} theme={theme} />
            </View>
            {rulerError ? <Text style={[theme.typography.caption, { color: c.danger, marginTop: 6 }]} accessibilityLiveRegion="polite">{rulerError}</Text> : null}
            <View style={styles.panelActions}>
              <Button label="Añadir segmento" icon="plus" variant="primary" onPress={addRulerSegment} disabled={!!rulerError} testID="ruler-add" />
            </View>
          </ScrollView> : null}
          {!precisionOpen && rulerError ? <Text style={[theme.typography.caption, { color: c.danger }]} accessibilityLiveRegion="polite">{rulerError}</Text> : null}
          {!precisionOpen ? <Button label="Añadir segmento" variant="secondary" onPress={addRulerSegment} disabled={!!rulerError} /> : null}
        </View>
      ) : null}

      {tool === 'compass' && compassGuide ? (
        <View style={[styles.panelWrap, { borderTopColor: c.divider, backgroundColor: c.canvas }]}>
          <View style={styles.panelTitleRow}>
            <Text style={[theme.typography.label, { color: c.text }]}>Compás</Text>
            <View style={[styles.segment, { borderColor: c.divider }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: !compassGuide.arc }}
                onPress={() => setCompassArcMode(false)}
                style={[styles.segmentBtn, { backgroundColor: !compassGuide.arc ? c.accentSoft : 'transparent' }]}
              >
                <Text style={[theme.typography.metadata, { color: !compassGuide.arc ? c.accent : c.text, fontWeight: '600' }]}>Círculo</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: compassGuide.arc }}
                onPress={() => setCompassArcMode(true)}
                style={[styles.segmentBtn, { backgroundColor: compassGuide.arc ? c.accentSoft : 'transparent' }]}
              >
                <Text style={[theme.typography.metadata, { color: compassGuide.arc ? c.accent : c.text, fontWeight: '600' }]}>Arco</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.panelTitleRow}>
            <Text style={[theme.typography.metadata, { color: c.muted, flex: 1 }]}>Radio {fmt(compassGuide.r)} u{compassGuide.arc ? ` · ${fmt(compassGuide.sweepDeg)}°` : ""}</Text>
            <Button label={precisionOpen ? "Ocultar valores" : "Valores"} variant="ghost" onPress={() => setPrecisionOpen(v => !v)} />
          </View>
          {precisionOpen ? <ScrollView style={{ maxHeight: 230 }} keyboardShouldPersistTaps="handled">
            <View style={styles.fieldsRow}>
              <NumField label="Centro X" value={compassForm.x} onChange={(v) => updateCompassField('x', v)} theme={theme} />
              <NumField label="Centro Y" value={compassForm.y} onChange={(v) => updateCompassField('y', v)} theme={theme} />
              <NumField label="Radio" value={compassForm.r} onChange={(v) => updateCompassField('r', v)} theme={theme} />
              {compassGuide.arc ? (
                <>
                  <NumField label="Ángulo inicial (°)" value={compassForm.start} onChange={(v) => updateCompassField('start', v)} theme={theme} />
                  <NumField label="Apertura (°)" value={compassForm.sweep} onChange={(v) => updateCompassField('sweep', v)} theme={theme} />
                </>
              ) : null}
            </View>
            {compassError ? <Text style={[theme.typography.caption, { color: c.danger, marginTop: 6 }]} accessibilityLiveRegion="polite">{compassError}</Text> : null}
            <View style={styles.panelActions}>
              <Button
                label="Descartar"
                onPress={() => {
                  const g = defaultCompassGuide(docRef.current.width, docRef.current.height);
                  updateCompassGuide(g);
                  setCompassError(null);
                }}
              />
              <Button label="Confirmar" icon="check" variant="primary" onPress={confirmCompass} disabled={!!compassError} testID="compass-confirm" />
            </View>
          </ScrollView> : null}
          {!precisionOpen && compassError ? <Text style={[theme.typography.caption, { color: c.danger }]} accessibilityLiveRegion="polite">{compassError}</Text> : null}
          {!precisionOpen ? <View style={styles.panelActions}>
            <Button label="Confirmar" icon="check" variant="primary" onPress={confirmCompass} disabled={!!compassError} />
          </View> : null}
        </View>
      ) : null}

      {tool === 'select' ? (
        <View style={[styles.panelWrap, { borderTopColor: c.divider, backgroundColor: c.canvas }]}>
          <Text style={[theme.typography.label, { color: c.text }]}>Seleccionar objeto</Text>
          <Text style={[theme.typography.caption, { color: c.muted, marginBottom: 6 }]}>
            {selectedElement ? elementLabel(selectedElement) : 'Toca un segmento, círculo o arco del boceto para editarlo con valores exactos.'}
          </Text>
          {selectedElement && elementForm ? (
            <ScrollView style={{ maxHeight: 230 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.fieldsRow}>
                {elementForm.kind === 'segment' ? (
                  <>
                    <NumField label="X1" value={elementForm.x1 ?? ''} onChange={(v) => updateElementField('x1', v)} theme={theme} />
                    <NumField label="Y1" value={elementForm.y1 ?? ''} onChange={(v) => updateElementField('y1', v)} theme={theme} />
                    <NumField label="X2" value={elementForm.x2 ?? ''} onChange={(v) => updateElementField('x2', v)} theme={theme} />
                    <NumField label="Y2" value={elementForm.y2 ?? ''} onChange={(v) => updateElementField('y2', v)} theme={theme} />
                  </>
                ) : (
                  <>
                    <NumField label="Centro X" value={elementForm.cx ?? ''} onChange={(v) => updateElementField('cx', v)} theme={theme} />
                    <NumField label="Centro Y" value={elementForm.cy ?? ''} onChange={(v) => updateElementField('cy', v)} theme={theme} />
                    <NumField label="Radio" value={elementForm.r ?? ''} onChange={(v) => updateElementField('r', v)} theme={theme} />
                    {elementForm.kind === 'arc' ? (
                      <>
                        <NumField label="Ángulo inicial (°)" value={elementForm.start ?? ''} onChange={(v) => updateElementField('start', v)} theme={theme} />
                        <NumField label="Apertura (°)" value={elementForm.sweep ?? ''} onChange={(v) => updateElementField('sweep', v)} theme={theme} />
                      </>
                    ) : null}
                  </>
                )}
              </View>
              {elementError ? <Text style={[theme.typography.caption, { color: c.danger, marginTop: 6 }]} accessibilityLiveRegion="polite">{elementError}</Text> : null}
              <View style={styles.panelActions}>
                <Button label="Eliminar objeto" icon="trash" variant="danger" onPress={deleteSelectedElement} />
                <Button label="Aplicar cambios" icon="check" variant="primary" onPress={applyElementChanges} disabled={!!elementError} testID="element-apply" />
              </View>
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {/* Barra inferior: herramienta activa y zoom */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 10) + 4, borderTopColor: c.divider }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Herramienta activa: ${TOOL_META[tool].label}. Abrir paleta de herramientas`}
          onPress={() => setToolsOpen(true)}
          testID="open-tools"
          style={({ pressed }) => [styles.activeTool, { borderColor: c.divider, backgroundColor: pressed ? c.subtle : c.surface }]}
        >
          <Icon name={TOOL_META[tool].icon} size={20} color={c.text} />
          <Text style={[theme.typography.label, { color: c.text }]}>{TOOL_META[tool].label}</Text>
          <Icon name="chevron-down" size={16} color={c.muted} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <View style={[styles.zoomGroup, { borderColor: c.divider, backgroundColor: c.surface }]}>
          <IconButton icon="minus" label="Alejar boceto" onPress={() => zoomBy(0.8)} size={40} iconSize={18} color={c.text} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Zoom ${Math.round(view.scale * 100)} por ciento del documento. Ajustar vista`}
            onPress={fitView}
            style={styles.zoomLabelButton}
          >
            <Text style={[theme.typography.metadata, { color: c.text, fontWeight: '600' }]}>{Math.round(view.scale * 100)}%</Text>
          </Pressable>
          <IconButton icon="plus" label="Acercar boceto" onPress={() => zoomBy(1.25)} size={40} iconSize={18} color={c.text} />
        </View>
      </View>

      {/* Vista fuera de pantalla usada solo para exportar PNG sin controles */}
      {exporting ? (
        <View ref={exportRef} collapsable={false} pointerEvents="none" style={styles.exportHidden}>
          <SketchPreview doc={doc} width={1000} height={1000} />
        </View>
      ) : null}

      <Sheet visible={toolsOpen} title="Herramientas" onClose={() => setToolsOpen(false)} testID="tools-sheet">
        <View>
          {(Object.keys(TOOL_META) as Tool[]).map((key) => {
            const meta = TOOL_META[key];
            const active = key === tool;
            return (
              <RowAction
                key={key}
                icon={meta.icon}
                label={meta.label}
                description={meta.description}
                onPress={() => selectTool(key)}
                trailing={active ? <Icon name="check" size={20} color={c.accent} /> : null}
              />
            );
          })}
          <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 12 }]}>
            Solo la herramienta activa permanece visible. Con dos dedos puedes mover y ampliar la vista sin alterar las medidas del documento.
          </Text>
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function NumField({ label, value, onChange, theme }: { label: string; value: string; onChange: (v: string) => void; theme: Theme }) {
  const c = theme.colors;
  return (
    <View style={styles.field}>
      <Text style={[theme.typography.caption, { color: c.muted, marginBottom: 3 }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={c.muted}
        style={[theme.typography.label, styles.fieldInput, { color: c.text, borderColor: c.controlBorder, backgroundColor: c.surface }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  canvasArea: { flex: 1, overflow: 'hidden' },
  header: {
    position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, gap: 6,
  },
  errorBanner: {
    position: 'absolute', left: 12, right: 12, borderWidth: 1, borderRadius: 10, padding: 10,
    flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 5,
  },
  panelWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  segmentBtn: { minHeight: 48, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  fieldsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { minWidth: 88, flexGrow: 1, flexBasis: '28%' },
  fieldInput: { minHeight: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  bottomBar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  activeTool: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1,
  },
  zoomGroup: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 24, paddingHorizontal: 2 },
  zoomLabelButton: { minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  exportHidden: { position: 'absolute', left: -3000, top: 0, width: 1000, height: 1000 },
});
