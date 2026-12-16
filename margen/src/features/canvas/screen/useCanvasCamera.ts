import { useCallback, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { cancelAnimation, Easing, runOnJS, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { CameraState, NoteWithPlacement } from '@/domain/types';
import { saveCamera } from '@/infrastructure/db/repository';
import { useCameraMatrix } from '@/features/canvas/cameraMatrix';
import {
  cameraCenteredOnNote,
  clampZoom,
  computeFitCamera,
  rectForNote,
} from '@/features/canvas/layout';
import { stableDetailLevel, type DetailLevel } from '@/features/canvas/spatial';
import { DETAIL_ENTRY_ZOOM, DETAIL_MIN_ZOOM } from './constants';

export type RenderCamera = CameraState & { level: DetailLevel };

interface UseCanvasCameraOptions {
  insets: EdgeInsets;
  reduceMotion: boolean;
  workspaceIdRef: RefObject<string | null>;
  loadingRef: RefObject<boolean>;
  notesRef: RefObject<NoteWithPlacement[]>;
}

/**
 * Cámara del lienzo: shared values, snapshot JS para render, aplicación
 * animada/inmediata, zoom, encuadre, centrado y persistencia por espacio.
 */
export function useCanvasCamera({ insets, reduceMotion, workspaceIdRef, loadingRef, notesRef }: UseCanvasCameraOptions) {
  const [zoomLabel, setZoomLabel] = useState(100);
  const [renderCamera, setCameraSnapshot] = useState<RenderCamera>({ x: 0, y: 0, z: 1, level: 'detail' });
  const setRenderCamera = useCallback((camera: CameraState) => {
    setCameraSnapshot((prev) => ({ ...camera, level: stableDetailLevel(camera.z, prev.level) }));
  }, []);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const viewportRef = useRef({ width: 0, height: 0 });

  const camX = useSharedValue(0);
  const camY = useSharedValue(0);
  const camZ = useSharedValue(1);
  const overviewMatrix = useCameraMatrix(camX, camY, camZ);

  const pinching = useSharedValue(false);
  const panActive = useSharedValue(false);
  const panInterrupted = useSharedValue(false);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const pinchStart = useSharedValue({ fx: 0, fy: 0, x: 0, y: 0, z: 1 });
  const dragId = useSharedValue('');
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragPending = useSharedValue(false);

  useAnimatedReaction(
    () => ({ x: camX.value, y: camY.value, z: camZ.value }),
    (next, prev) => {
      'worklet';
      // Compare quantized buckets rather than crossing the JS bridge every frame.
      if (!prev || Math.floor(next.x / 128) !== Math.floor(prev.x / 128) ||
          Math.floor(next.y / 128) !== Math.floor(prev.y / 128) ||
          Math.floor(Math.log(next.z) * 10) !== Math.floor(Math.log(prev.z) * 10) ||
          [0.30, 0.38, 0.60, 0.70].some((t) => (next.z < t) !== (prev.z < t))) runOnJS(setRenderCamera)(next);
    },
  );

  const applyCamera = useCallback((cam: CameraState, persist: boolean, animate = false) => {
    const next: CameraState = {
      x: Number.isFinite(cam.x) ? cam.x : 0,
      y: Number.isFinite(cam.y) ? cam.y : 0,
      z: clampZoom(Number.isFinite(cam.z) && cam.z > 0 ? cam.z : 1),
    };
    cancelAnimation(camX); cancelAnimation(camY); cancelAnimation(camZ);
    if (animate && !reduceMotion) {
      const config = { duration: 180, easing: Easing.out(Easing.cubic) };
      camX.value = withTiming(next.x, config);
      camY.value = withTiming(next.y, config);
      camZ.value = withTiming(next.z, config);
    } else {
      camX.value = next.x;
      camY.value = next.y;
      camZ.value = next.z;
      setRenderCamera(next);
    }
    setZoomLabel(Math.round(next.z * 100));
    const wid = workspaceIdRef.current;
    if (persist && wid && !loadingRef.current) saveCamera(wid, next).catch(() => {});
  }, [camX, camY, camZ, loadingRef, reduceMotion, setRenderCamera, workspaceIdRef]);

  const persistCameraFromShared = useCallback(() => {
    const next: CameraState = { x: camX.value, y: camY.value, z: camZ.value };
    setRenderCamera(next);
    setZoomLabel(Math.round(next.z * 100));
    const wid = workspaceIdRef.current;
    if (wid && !loadingRef.current) saveCamera(wid, next).catch(() => {});
  }, [camX, camY, camZ, loadingRef, setRenderCamera, workspaceIdRef]);

  const handleLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    viewportRef.current = { width, height };
    setViewportSize({ width, height });
  }, []);

  const getCameraState = useCallback((): CameraState => ({ x: camX.value, y: camY.value, z: camZ.value }), [camX, camY, camZ]);

  const resetDrag = useCallback(() => {
    dragPending.value = false;
    dragId.value = '';
  }, [dragId, dragPending]);

  const zoomBy = useCallback((factor: number) => {
    const vp = viewportRef.current;
    const cx = vp.width / 2;
    const cy = vp.height / 2;
    const z0 = camZ.value;
    const z = clampZoom(z0 * factor);
    const k = z / z0;
    applyCamera({ z, x: cx - (cx - camX.value) * k, y: cy - (cy - camY.value) * k }, true, true);
  }, [applyCamera, camX, camY, camZ]);

  const fitView = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp.width || !vp.height) return;
    const cam = computeFitCamera(notesRef.current, {
      width: vp.width,
      height: vp.height,
      top: insets.top + 64,
      bottom: insets.bottom + 24,
      side: 28,
    });
    applyCamera(cam, true, true);
  }, [applyCamera, insets.top, insets.bottom, notesRef]);

  const centerOnNote = useCallback((note: NoteWithPlacement, animate = false) => {
    const vp = viewportRef.current;
    const cam = cameraCenteredOnNote(note, {
      width: vp.width,
      height: vp.height,
      top: insets.top + 64,
      bottom: insets.bottom + 24,
    }, camZ.value);
    applyCamera(cam, true, animate);
  }, [applyCamera, insets.top, insets.bottom, camZ]);

  /**
   * Modos de interacción (selección, conectar, sugerencias, mover) fuerzan
   * detalle: si la cámara está en vista compacta/resumen, acércala a >= 0.68
   * alrededor de la nota objetivo (o del centro actual) para no montar un
   * detalle infinito.
   */
  const ensureDetailView = useCallback((noteId?: string) => {
    if (camZ.value >= DETAIL_MIN_ZOOM) return;
    const vp = viewportRef.current;
    if (!vp.width || !vp.height) return;
    const z = DETAIL_ENTRY_ZOOM;
    const note = noteId ? notesRef.current.find((n) => n.id === noteId) : null;
    let wx: number;
    let wy: number;
    if (note) {
      const r = rectForNote(note);
      wx = r.x + r.w / 2;
      wy = r.y + r.h / 2;
    } else {
      wx = (vp.width / 2 - camX.value) / camZ.value;
      wy = (vp.height / 2 - camY.value) / camZ.value;
    }
    const top = insets.top + 64;
    const availH = Math.max(120, vp.height - top - (insets.bottom + 24));
    applyCamera({ z, x: vp.width / 2 - wx * z, y: top + availH / 2 - wy * z }, true, true);
  }, [applyCamera, camX, camY, camZ, insets.bottom, insets.top, notesRef]);

  return useMemo(() => ({
    camX, camY, camZ, pinching, panActive, panInterrupted, panStartX, panStartY, pinchStart,
    dragId, dragX, dragY, dragPending, overviewMatrix,
    renderCamera, zoomLabel, viewportSize, viewportRef, handleLayout,
    applyCamera, persistCameraFromShared, getCameraState, resetDrag,
    zoomBy, fitView, centerOnNote, ensureDetailView,
  }), [
    camX, camY, camZ, pinching, panActive, panInterrupted, panStartX, panStartY, pinchStart,
    dragId, dragX, dragY, dragPending, overviewMatrix,
    renderCamera, zoomLabel, viewportSize, handleLayout,
    applyCamera, persistCameraFromShared, getCameraState, resetDrag,
    zoomBy, fitView, centerOnNote, ensureDetailView,
  ]);
}

export type CanvasCamera = ReturnType<typeof useCanvasCamera>;
