import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { GestureResponderEvent } from 'react-native';
import {
  addElement,
  eraseAt,
  sketchSnapTargets,
  DEFAULT_STROKE_WIDTH,
  createStroke,
  addStroke,
} from '@/domain/sketch';
import {
  advanceCompassSweep,
  clamp,
  compassHandleAt,
  createSegment,
  distance,
  elementAtPoint,
  hitTestElement,
  MIN_RADIUS,
  moveElement,
  projectOnRuler,
  rulerHandleAt,
  translateRuler,
  type CompassGuide,
  type Point,
  type RulerGuide,
} from '@/domain/geometry';
import type { GeometryElement, SketchDocument, StrokePoint } from '@/domain/types';
import { newId } from '@/domain/ids';
import * as haptics from '@/design/haptics';
import {
  measureAngle,
  measureBetween,
  measureElement,
  snapDrawingPoint,
  type Measurement,
  type ProtractorMeasurement,
} from '../sketchTools';
import { MIN_SKETCH_SCALE, MAX_SKETCH_SCALE, type SketchViewState } from '../sketchPresentation';
import { LiveInkStore } from './liveInk';
import {
  angleDegOf,
  DEFAULT_GRID_SIZE,
  EMPTY_PROTRACTOR,
  SKETCH_INK,
  type ProtractorState,
  type RulerPreview,
  type SketchEditorTool,
} from './sketchScreenTypes';

type TouchInfo = { x: number; y: number; p: number };

type GestureState =
  | { kind: 'pen'; strokeId: string }
  | { kind: 'eraser'; before: SketchDocument; changed: boolean }
  | { kind: 'hand'; start: Point; before: SketchViewState }
  | { kind: 'ruler-handle'; handle: 'p1' | 'p2'; before: RulerGuide }
  | { kind: 'ruler-move'; start: Point; before: RulerGuide }
  | { kind: 'ruler-draw'; start: Point; end: Point }
  | { kind: 'compass-handle'; handle: 'center' | 'radius' | 'start' | 'end'; before: CompassGuide; lastAngle: number }
  | { kind: 'compass-draw'; before: CompassGuide }
  | { kind: 'element-move'; elementId: string; original: GeometryElement; element: GeometryElement; start: Point; before: SketchDocument; moved: boolean }
  | { kind: 'measure'; start: Point; end: Point; before: Measurement | null; docPoint: Point; fromAnchor: boolean }
  | { kind: 'protractor'; start: Point; end: Point; before: ProtractorState; baseCount: number }
  | null;

export interface UseSketchGesturesOptions {
  docRef: RefObject<SketchDocument>;
  tool: SketchEditorTool;
  gridEnabled: boolean;
  gridSize: number;
  viewRef: RefObject<SketchViewState>;
  applyView: (next: SketchViewState) => void;
  containerOriginRef: RefObject<Point>;
  commitDoc: (next: SketchDocument) => void;
  applyLiveDoc: (next: SketchDocument) => void;
  commitLiveEdit: (before: SketchDocument) => void;
  rulerRef: RefObject<RulerGuide | null>;
  compassRef: RefObject<CompassGuide | null>;
  updateRulerGuide: (g: RulerGuide) => void;
  updateCompassGuide: (g: CompassGuide) => void;
  selectElement: (el: GeometryElement | null) => void;
  syncElementForm: (el: GeometryElement | null) => void;
}

export interface SketchGesturesApi {
  liveInkStore: LiveInkStore;
  rulerPreview: RulerPreview | null;
  measurement: Measurement | null;
  measurePreview: RulerPreview | null;
  protractor: ProtractorState;
  clearMeasurement: () => void;
  clearProtractor: () => void;
  clearTransientGuides: () => void;
  isGestureActive: () => boolean;
  handleResponderGrant: (e: GestureResponderEvent) => void;
  handleResponderStart: (e: GestureResponderEvent) => void;
  handleResponderMove: (e: GestureResponderEvent) => void;
  handleResponderRelease: () => void;
  handleResponderTerminate: () => void;
}

function extractTouches(e: GestureResponderEvent, fallbackOrigin: Point): TouchInfo[] {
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
  const originX = native.pageX != null && native.locationX != null ? native.pageX - native.locationX : fallbackOrigin.x;
  const originY = native.pageY != null && native.locationY != null ? native.pageY - native.locationY : fallbackOrigin.y;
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
}

function toDocPoint(local: TouchInfo | Point, view: SketchViewState): Point {
  return { x: (local.x - view.tx) / view.scale, y: (local.y - view.ty) / view.scale };
}

/**
 * Máquina de estados de gestos táctiles/lápiz: tinta, borrador, selección y
 * arrastre de geometría, regla, compás, medición, transportador y pan/pinch.
 * Los movimientos de tinta escriben en LiveInkStore sin re-renderizar la pantalla.
 */
export function useSketchGestures(options: UseSketchGesturesOptions): SketchGesturesApi {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const liveInkStoreRef = useRef<LiveInkStore | null>(null);
  if (!liveInkStoreRef.current) liveInkStoreRef.current = new LiveInkStore();
  const liveInkStore = liveInkStoreRef.current;

  const [rulerPreview, setRulerPreview] = useState<RulerPreview | null>(null);
  const [measurement, setMeasurementState] = useState<Measurement | null>(null);
  const [measurePreview, setMeasurePreview] = useState<RulerPreview | null>(null);
  const [protractor, setProtractorState] = useState<ProtractorState>(EMPTY_PROTRACTOR);
  const measurementRef = useRef<Measurement | null>(null);
  const protractorRef = useRef<ProtractorState>(EMPTY_PROTRACTOR);
  /** Primer toque de una medición por dos toques (ancla pendiente). */
  const measureAnchorRef = useRef<Point | null>(null);
  const gestureRef = useRef<GestureState>(null);
  const twoFingerRef = useRef<{ dist: number; mid: Point; view: SketchViewState } | null>(null);
  const ignoreTouchesRef = useRef(false);
  const snapCacheRef = useRef<{ doc: SketchDocument | null; targets: Point[] }>({ doc: null, targets: [] });
  /** Cola del borrador: agrupa varios movimientos por frame en un solo cambio de documento. */
  const eraserQueueRef = useRef<Point[]>([]);
  const eraserRafRef = useRef<number | null>(null);
  /** Arrastre de elemento: coalesce los movimientos del frame en un solo documento vivo. */
  const movePendingRef = useRef<{ dx: number; dy: number } | null>(null);
  const moveRafRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (eraserRafRef.current !== null) {
      cancelAnimationFrame(eraserRafRef.current);
      eraserRafRef.current = null;
    }
    eraserQueueRef.current = [];
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    movePendingRef.current = null;
  }, []);

  const setMeasurement = useCallback((next: Measurement | null) => {
    measurementRef.current = next;
    setMeasurementState(next);
  }, []);

  const setProtractor = useCallback((next: ProtractorState) => {
    protractorRef.current = next;
    setProtractorState(next);
  }, []);

  const snapTargetsFor = useCallback((doc: SketchDocument): Point[] => {
    if (snapCacheRef.current.doc !== doc) {
      snapCacheRef.current = { doc, targets: sketchSnapTargets(doc) };
    }
    return snapCacheRef.current.targets;
  }, []);

  const snapPoint = useCallback((point: Point): Point => {
    const opts = optionsRef.current;
    if (!opts.gridEnabled) return point;
    const scale = Math.max(opts.viewRef.current.scale, 0.001);
    const gridSize = opts.gridSize > 0 ? opts.gridSize : DEFAULT_GRID_SIZE;
    return snapDrawingPoint({
      point,
      targets: snapTargetsFor(opts.docRef.current),
      tolerance: 12 / scale,
      gridSize,
    }).point;
  }, [snapTargetsFor]);

  /** Ajusta un punto sobre la regla solo si el ajuste respeta su borde. */
  const snapAlongGuide = useCallback((point: Point, guide: RulerGuide): Point => {
    if (!optionsRef.current.gridEnabled) return point;
    const snapped = snapPoint(point);
    return distance(snapped, projectOnRuler(snapped, guide)) <= 0.01 ? snapped : point;
  }, [snapPoint]);

  const clearEraserQueue = useCallback(() => {
    if (eraserRafRef.current !== null) {
      cancelAnimationFrame(eraserRafRef.current);
      eraserRafRef.current = null;
    }
    eraserQueueRef.current = [];
  }, []);

  /** Procesa en una sola pasada todos los puntos de borrado acumulados. */
  const flushEraserQueue = useCallback((): boolean => {
    if (eraserRafRef.current !== null) {
      cancelAnimationFrame(eraserRafRef.current);
      eraserRafRef.current = null;
    }
    const points = eraserQueueRef.current;
    if (!points.length) return false;
    eraserQueueRef.current = [];
    const opts = optionsRef.current;
    const scale = Math.max(opts.viewRef.current.scale, 0.001);
    const tolerance = 12 / scale + 3;
    let doc = opts.docRef.current;
    let changed = false;
    for (const pt of points) {
      const next = eraseAt(doc, pt, tolerance);
      if (next) {
        doc = next;
        changed = true;
      }
    }
    if (changed) {
      opts.applyLiveDoc(doc);
      const g = gestureRef.current;
      if (g && g.kind === 'eraser') g.changed = true;
    }
    return changed;
  }, []);

  const queueErase = useCallback((docPoint: Point) => {
    const g = gestureRef.current;
    if (!g || g.kind !== 'eraser') return;
    eraserQueueRef.current.push({ x: docPoint.x, y: docPoint.y });
    if (eraserRafRef.current !== null) return;
    eraserRafRef.current = requestAnimationFrame(() => {
      eraserRafRef.current = null;
      if (gestureRef.current?.kind !== 'eraser') {
        eraserQueueRef.current = [];
        return;
      }
      flushEraserQueue();
    });
  }, [flushEraserQueue]);

  const clearMoveQueue = useCallback(() => {
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    movePendingRef.current = null;
  }, []);

  /** Aplica en una sola actualización el último desplazamiento pendiente del elemento. */
  const flushMoveQueue = useCallback((gesture?: GestureState): boolean => {
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    const pending = movePendingRef.current;
    movePendingRef.current = null;
    if (!pending) return false;
    const g = gesture ?? gestureRef.current;
    if (!g || g.kind !== 'element-move') return false;
    const movedEl = moveElement(g.original, pending.dx, pending.dy);
    g.element = movedEl;
    const opts = optionsRef.current;
    opts.applyLiveDoc({
      ...g.before,
      elements: g.before.elements.map((el) => (el.id === g.elementId ? movedEl : el)),
    });
    return true;
  }, []);

  const cancelGesture = useCallback(() => {
    const g = gestureRef.current;
    gestureRef.current = null;
    clearEraserQueue();
    clearMoveQueue();
    const opts = optionsRef.current;
    liveInkStore.reset();
    setRulerPreview(null);
    setMeasurePreview(null);
    if (!g) return;
    if (g.kind === 'eraser') {
      if (g.changed) opts.applyLiveDoc(g.before);
    } else if (g.kind === 'ruler-handle' || g.kind === 'ruler-move') {
      opts.updateRulerGuide(g.before);
    } else if (g.kind === 'compass-handle' || g.kind === 'compass-draw') {
      opts.updateCompassGuide(g.before);
    } else if (g.kind === 'element-move') {
      if (g.moved) {
        opts.applyLiveDoc(g.before);
        opts.syncElementForm(g.original);
      }
    } else if (g.kind === 'measure') {
      setMeasurement(g.before);
    } else if (g.kind === 'protractor') {
      setProtractor(g.before);
    }
  }, [clearEraserQueue, clearMoveQueue, liveInkStore, setMeasurement, setProtractor]);

  const beginTwoFinger = useCallback((touches: TouchInfo[]) => {
    cancelGesture();
    ignoreTouchesRef.current = true;
    const [a, b] = touches;
    if (!a || !b) return;
    twoFingerRef.current = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      view: optionsRef.current.viewRef.current,
    };
  }, [cancelGesture]);

  const updateTwoFinger = useCallback((touches: TouchInfo[]) => {
    const st = twoFingerRef.current;
    const [a, b] = touches;
    if (!st || !a || !b) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const nextScale = clamp(st.view.scale * (dist / st.dist), MIN_SKETCH_SCALE, MAX_SKETCH_SCALE);
    const anchor = { x: (st.mid.x - st.view.tx) / st.view.scale, y: (st.mid.y - st.view.ty) / st.view.scale };
    optionsRef.current.applyView({
      scale: nextScale,
      tx: mid.x - anchor.x * nextScale,
      ty: mid.y - anchor.y * nextScale,
    });
  }, []);

  const beginSingleTouch = useCallback((touch: TouchInfo) => {
    const opts = optionsRef.current;
    const currentTool = opts.tool;
    const v = opts.viewRef.current;
    const docPoint = toDocPoint(touch, v);
    const doc = opts.docRef.current;

    if (currentTool === 'hand') {
      gestureRef.current = { kind: 'hand', start: { x: touch.x, y: touch.y }, before: v };
    } else if (currentTool === 'pen') {
      const strokeId = newId('stroke');
      const start = snapPoint(docPoint);
      liveInkStore.start({ x: start.x, y: start.y, p: touch.p }, DEFAULT_STROKE_WIDTH);
      gestureRef.current = { kind: 'pen', strokeId };
    } else if (currentTool === 'eraser') {
      gestureRef.current = { kind: 'eraser', before: doc, changed: false };
      queueErase(docPoint);
    } else if (currentTool === 'ruler') {
      const guide = opts.rulerRef.current;
      if (!guide) return;
      const handle = rulerHandleAt(docPoint, guide, 26 / v.scale);
      const middle = { x: (guide.p1.x + guide.p2.x) / 2, y: (guide.p1.y + guide.p2.y) / 2 };
      if (handle) {
        gestureRef.current = { kind: 'ruler-handle', handle, before: guide };
      } else if (distance(docPoint, middle) * v.scale <= 18) {
        gestureRef.current = { kind: 'ruler-move', start: docPoint, before: guide };
      } else {
        const projected = projectOnRuler(docPoint, guide);
        // Touches far from the guide are not accidental straight strokes.
        if (distance(docPoint, projected) * v.scale > 24) return;
        const start = snapAlongGuide(projected, guide);
        gestureRef.current = { kind: 'ruler-draw', start, end: start };
        setRulerPreview({ start, end: start });
      }
    } else if (currentTool === 'compass') {
      const guide = opts.compassRef.current;
      if (!guide) return;
      const handle = compassHandleAt(docPoint, guide, 28 / v.scale);
      if (handle) {
        gestureRef.current = {
          kind: 'compass-handle',
          handle,
          before: guide,
          lastAngle: angleDegOf({ x: guide.cx, y: guide.cy }, docPoint),
        };
      } else {
        gestureRef.current = { kind: 'compass-draw', before: guide };
        const center = snapPoint(docPoint);
        opts.updateCompassGuide({ ...guide, cx: center.x, cy: center.y, r: MIN_RADIUS });
      }
    } else if (currentTool === 'select') {
      const tol = 16 / v.scale;
      let found: GeometryElement | null = null;
      for (let i = doc.elements.length - 1; i >= 0; i -= 1) {
        if (hitTestElement(doc.elements[i], docPoint, tol)) {
          found = doc.elements[i];
          break;
        }
      }
      opts.selectElement(found);
      if (found) {
        gestureRef.current = {
          kind: 'element-move',
          elementId: found.id,
          original: found,
          element: found,
          start: docPoint,
          before: doc,
          moved: false,
        };
      }
    } else if (currentTool === 'measure') {
      const snapped = snapPoint(docPoint);
      const anchor = measureAnchorRef.current;
      if (anchor) {
        gestureRef.current = {
          kind: 'measure',
          start: anchor,
          end: snapped,
          before: measurementRef.current,
          docPoint,
          fromAnchor: true,
        };
        setMeasurePreview({ start: anchor, end: snapped });
      } else {
        gestureRef.current = {
          kind: 'measure',
          start: snapped,
          end: snapped,
          before: measurementRef.current,
          docPoint,
          fromAnchor: false,
        };
        setMeasurement(null);
        setMeasurePreview({ start: snapped, end: snapped });
      }
    } else if (currentTool === 'protractor') {
      const snapped = snapPoint(docPoint);
      const current = protractorRef.current;
      const basePoints = current.measurement ? [] : current.points;
      const baseCount = basePoints.length >= 3 ? 0 : basePoints.length;
      const base = baseCount === 0 ? [] : basePoints.slice(0, baseCount);
      gestureRef.current = { kind: 'protractor', start: snapped, end: snapped, before: current, baseCount };
      setProtractor({ points: [...base, snapped], measurement: null });
    }
  }, [liveInkStore, queueErase, setMeasurement, setProtractor, snapAlongGuide, snapPoint]);

  const handleResponderGrant = useCallback((e: GestureResponderEvent) => {
    const opts = optionsRef.current;
    const touches = extractTouches(e, opts.containerOriginRef.current);
    if (touches.length >= 2) {
      beginTwoFinger(touches);
      return;
    }
    ignoreTouchesRef.current = false;
    twoFingerRef.current = null;
    clearEraserQueue();
    clearMoveQueue();
    gestureRef.current = null;
    if (touches[0]) beginSingleTouch(touches[0]);
  }, [beginSingleTouch, beginTwoFinger, clearEraserQueue, clearMoveQueue]);

  const handleResponderStart = useCallback((e: GestureResponderEvent) => {
    const opts = optionsRef.current;
    const touches = extractTouches(e, opts.containerOriginRef.current);
    if (touches.length >= 2 && !twoFingerRef.current) beginTwoFinger(touches);
  }, [beginTwoFinger]);

  const handleResponderMove = useCallback((e: GestureResponderEvent) => {
    const opts = optionsRef.current;
    const touches = extractTouches(e, opts.containerOriginRef.current);
    if (touches.length >= 2) {
      if (!twoFingerRef.current) beginTwoFinger(touches);
      else updateTwoFinger(touches);
      return;
    }
    if (ignoreTouchesRef.current) return;
    const g = gestureRef.current;
    const touch = touches[0];
    if (!g || !touch) return;
    const v = opts.viewRef.current;
    const docPoint = toDocPoint(touch, v);

    if (g.kind === 'hand') {
      opts.applyView({ ...g.before, tx: g.before.tx + touch.x - g.start.x, ty: g.before.ty + touch.y - g.start.y });
    } else if (g.kind === 'pen') {
      const target = snapPoint(docPoint);
      const last = liveInkStore.getLastPoint();
      if (last && Math.hypot(target.x - last.x, target.y - last.y) < 0.8) return;
      liveInkStore.append({ x: target.x, y: target.y, p: touch.p });
    } else if (g.kind === 'eraser') {
      queueErase(docPoint);
    } else if (g.kind === 'ruler-move') {
      opts.updateRulerGuide(translateRuler(g.before, docPoint.x - g.start.x, docPoint.y - g.start.y));
    } else if (g.kind === 'ruler-handle') {
      const cur = opts.rulerRef.current;
      if (!cur) return;
      const nextPoint = snapPoint(docPoint);
      const next = g.handle === 'p1' ? { ...cur, p1: nextPoint } : { ...cur, p2: nextPoint };
      if (distance(next.p1, next.p2) < 1) return;
      opts.updateRulerGuide(next);
    } else if (g.kind === 'ruler-draw') {
      const guide = opts.rulerRef.current;
      if (!guide) return;
      const end = snapAlongGuide(projectOnRuler(docPoint, guide), guide);
      g.end = end;
      setRulerPreview({ start: g.start, end });
    } else if (g.kind === 'compass-handle') {
      const cur = opts.compassRef.current;
      if (!cur) return;
      if (g.handle === 'center') {
        const nextPoint = snapPoint(docPoint);
        opts.updateCompassGuide({ ...cur, cx: nextPoint.x, cy: nextPoint.y });
      } else if (g.handle === 'radius') {
        const nextPoint = snapPoint(docPoint);
        opts.updateCompassGuide({ ...cur, r: Math.max(MIN_RADIUS, distance({ x: cur.cx, y: cur.cy }, nextPoint)) });
      } else if (g.handle === 'start') {
        const nextPoint = snapPoint(docPoint);
        opts.updateCompassGuide({ ...cur, startDeg: angleDegOf({ x: cur.cx, y: cur.cy }, nextPoint) });
      } else if (g.handle === 'end') {
        const nextPoint = snapPoint(docPoint);
        const angle = angleDegOf({ x: cur.cx, y: cur.cy }, nextPoint);
        const sweep = advanceCompassSweep(cur.sweepDeg, g.lastAngle, angle);
        g.lastAngle = angle;
        opts.updateCompassGuide({ ...cur, sweepDeg: sweep });
      }
    } else if (g.kind === 'compass-draw') {
      const cur = opts.compassRef.current;
      if (!cur) return;
      const nextPoint = snapPoint(docPoint);
      opts.updateCompassGuide({ ...cur, r: Math.max(MIN_RADIUS, distance({ x: cur.cx, y: cur.cy }, nextPoint)) });
    } else if (g.kind === 'element-move') {
      let dx = docPoint.x - g.start.x;
      let dy = docPoint.y - g.start.y;
      if (opts.gridEnabled) {
        const grid = opts.gridSize > 0 ? opts.gridSize : DEFAULT_GRID_SIZE;
        dx = Math.round(dx / grid) * grid;
        dy = Math.round(dy / grid) * grid;
      }
      if (!g.moved) {
        if (Math.hypot(dx, dy) < Math.max(0.5, 1.5 / v.scale)) return;
        g.moved = true;
      }
      // Coalesce: un solo applyLiveDoc por frame aunque lleguen varios eventos.
      movePendingRef.current = { dx, dy };
      if (moveRafRef.current === null) {
        moveRafRef.current = requestAnimationFrame(() => {
          moveRafRef.current = null;
          if (gestureRef.current?.kind !== 'element-move') {
            movePendingRef.current = null;
            return;
          }
          flushMoveQueue();
        });
      }
    } else if (g.kind === 'measure') {
      const end = snapPoint(docPoint);
      g.end = end;
      setMeasurePreview({ start: g.start, end });
    } else if (g.kind === 'protractor') {
      const end = snapPoint(docPoint);
      g.end = end;
      const cur = protractorRef.current;
      if (g.baseCount === 0) {
        if (distance(g.start, end) * v.scale < 2) {
          setProtractor({ points: [g.start], measurement: null });
        } else {
          setProtractor({ points: [g.start, end], measurement: null });
        }
      } else {
        const base = cur.points.slice(0, g.baseCount);
        if (base.length < g.baseCount) return;
        setProtractor({ points: [...base, end], measurement: null });
      }
    }
  }, [beginTwoFinger, flushMoveQueue, liveInkStore, queueErase, setProtractor, snapAlongGuide, snapPoint, updateTwoFinger]);

  const finishGesture = useCallback(() => {
    const g = gestureRef.current;
    gestureRef.current = null;
    twoFingerRef.current = null;
    if (ignoreTouchesRef.current) {
      ignoreTouchesRef.current = false;
      return;
    }
    if (!g) return;
    const opts = optionsRef.current;

    if (g.kind === 'pen') {
      const points: StrokePoint[] = liveInkStore.getPoints();
      liveInkStore.reset();
      if (points.length) {
        try {
          const stroke = createStroke(points, { id: g.strokeId, color: SKETCH_INK, width: DEFAULT_STROKE_WIDTH });
          opts.commitDoc(addStroke(opts.docRef.current, stroke));
          haptics.impactLight();
        } catch {
          // Trazo inválido: se descarta.
        }
      }
    } else if (g.kind === 'eraser') {
      const flushed = flushEraserQueue();
      if (g.changed || flushed) {
        opts.commitLiveEdit(g.before);
        haptics.impactLight();
      }
    } else if (g.kind === 'element-move') {
      const flushed = flushMoveQueue(g);
      if (g.moved || flushed) {
        opts.syncElementForm(g.element);
        opts.commitLiveEdit(g.before);
        haptics.impactLight();
      }
    } else if (g.kind === 'ruler-draw') {
      setRulerPreview(null);
      if (distance(g.start, g.end) >= 1) {
        try {
          const el = createSegment(g.start.x, g.start.y, g.end.x, g.end.y);
          opts.commitDoc(addElement(opts.docRef.current, el));
          haptics.impactLight();
        } catch {
          // Segmento demasiado corto.
        }
      }
    } else if (g.kind === 'measure') {
      const scale = Math.max(opts.viewRef.current.scale, 0.001);
      const span = distance(g.start, g.end) * scale;
      if (span >= 4) {
        measureAnchorRef.current = null;
        setMeasurePreview(null);
        setMeasurement(measureBetween(g.start, g.end));
        haptics.selection();
        return;
      }
      // Toque sin arrastre: el segundo toque confirma la distancia.
      if (g.fromAnchor) {
        setMeasurePreview({ start: g.start, end: g.start });
        return;
      }
      const el = elementAtPoint(opts.docRef.current.elements, g.docPoint, 16 / scale);
      if (el) {
        measureAnchorRef.current = null;
        setMeasurePreview(null);
        setMeasurement(measureElement(el));
        haptics.selection();
        return;
      }
      measureAnchorRef.current = g.start;
      setMeasurePreview({ start: g.start, end: g.start });
      setMeasurement(null);
    } else if (g.kind === 'protractor') {
      const state = protractorRef.current;
      if (state.points.length >= 3) {
        const points = state.points.slice(0, 3);
        const measured: ProtractorMeasurement = measureAngle(points[0], points[1], points[2]);
        setProtractor({ points, measurement: measured });
        haptics.selection();
      }
    }
  }, [flushEraserQueue, flushMoveQueue, liveInkStore, setMeasurement, setProtractor]);

  const cancelActiveGesture = useCallback(() => {
    cancelGesture();
    twoFingerRef.current = null;
    ignoreTouchesRef.current = false;
  }, [cancelGesture]);

  const handleResponderRelease = useCallback(() => {
    finishGesture();
  }, [finishGesture]);

  const handleResponderTerminate = useCallback(() => {
    cancelActiveGesture();
  }, [cancelActiveGesture]);

  const clearMeasurement = useCallback(() => {
    measureAnchorRef.current = null;
    setMeasurePreview(null);
    setMeasurement(null);
  }, [setMeasurement]);

  const clearProtractor = useCallback(() => {
    setProtractor(EMPTY_PROTRACTOR);
  }, [setProtractor]);

  const clearTransientGuides = useCallback(() => {
    gestureRef.current = null;
    twoFingerRef.current = null;
    ignoreTouchesRef.current = false;
    measureAnchorRef.current = null;
    clearEraserQueue();
    clearMoveQueue();
    liveInkStore.reset();
    setRulerPreview(null);
    setMeasurePreview(null);
    setMeasurement(null);
    setProtractor(EMPTY_PROTRACTOR);
  }, [clearEraserQueue, clearMoveQueue, liveInkStore, setMeasurement, setProtractor]);

  const isGestureActive = useCallback(() => gestureRef.current !== null || twoFingerRef.current !== null, []);

  return {
    liveInkStore,
    rulerPreview,
    measurement,
    measurePreview,
    protractor,
    clearMeasurement,
    clearProtractor,
    clearTransientGuides,
    isGestureActive,
    handleResponderGrant,
    handleResponderStart,
    handleResponderMove,
    handleResponderRelease,
    handleResponderTerminate,
  };
}
