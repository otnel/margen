import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { clamp, type Point } from '@/domain/geometry';
import { paddedSketchBounds } from '@/domain/sketch';
import type { SketchDocument } from '@/domain/types';
import {
  MAX_SKETCH_SCALE,
  MIN_SKETCH_SCALE,
  zoomSketchViewport,
  type SketchViewState,
} from '../sketchPresentation';
import { fitBoundsViewport } from './sketchViewport';

export interface SketchViewportApi {
  view: SketchViewState;
  viewRef: RefObject<SketchViewState>;
  canvasSize: { w: number; h: number };
  canvasSizeRef: RefObject<{ w: number; h: number }>;
  canvasRef: RefObject<ComponentRef<typeof View> | null>;
  containerOriginRef: RefObject<Point>;
  applyView: (next: SketchViewState) => void;
  fitView: () => void;
  zoomBy: (factor: number) => void;
  handleCanvasLayout: (e: LayoutChangeEvent) => void;
}

/** Vista (pan/zoom), medición del área de dibujo y ajuste al contenido del boceto. */
export function useSketchViewport(options: {
  docRef: RefObject<SketchDocument>;
  loaded: boolean;
}): SketchViewportApi {
  const { docRef, loaded } = options;
  const [view, setView] = useState<SketchViewState>({ scale: 1, tx: 0, ty: 0 });
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const viewRef = useRef<SketchViewState>(view);
  const canvasRef = useRef<ComponentRef<typeof View>>(null);
  const canvasSizeRef = useRef({ w: 0, h: 0 });
  const containerOriginRef = useRef<Point>({ x: 0, y: 0 });
  const fittedRef = useRef(false);
  const layoutRafRef = useRef<number | null>(null);
  const pendingFitRef = useRef(false);

  useEffect(() => () => {
    if (layoutRafRef.current !== null) {
      cancelAnimationFrame(layoutRafRef.current);
      layoutRafRef.current = null;
    }
  }, []);

  const applyView = useCallback((next: SketchViewState) => {
    const prev = viewRef.current;
    const clamped: SketchViewState = {
      scale: clamp(next.scale, MIN_SKETCH_SCALE, MAX_SKETCH_SCALE),
      tx: next.tx,
      ty: next.ty,
    };
    // Un pan/pinch frenado en los topes no debe re-renderizar con los mismos valores.
    if (prev.scale === clamped.scale && prev.tx === clamped.tx && prev.ty === clamped.ty) return;
    viewRef.current = clamped;
    setView(clamped);
  }, []);

  const fitView = useCallback(() => {
    const { w, h } = canvasSizeRef.current;
    if (!w || !h) return;
    // paddedSketchBounds devuelve la hoja completa si el boceto está vacío.
    applyView(fitBoundsViewport(w, h, paddedSketchBounds(docRef.current)));
  }, [applyView, docRef]);

  const zoomBy = useCallback((factor: number) => {
    const { w, h } = canvasSizeRef.current;
    if (!w || !h) return;
    applyView(zoomSketchViewport(viewRef.current, w, h, factor));
  }, [applyView]);

  const handleCanvasLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    canvasSizeRef.current = { w: width, h: height };
    setCanvasSize((prev) => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    if (!fittedRef.current && loaded && width > 0 && height > 0) {
      fittedRef.current = true;
      pendingFitRef.current = true;
    }
    if (layoutRafRef.current !== null) cancelAnimationFrame(layoutRafRef.current);
    // Un solo rAF por frame: mide el origen y, si toca, ajusta la vista.
    layoutRafRef.current = requestAnimationFrame(() => {
      layoutRafRef.current = null;
      canvasRef.current?.measureInWindow((x, y) => {
        containerOriginRef.current = { x, y };
      });
      if (pendingFitRef.current) {
        pendingFitRef.current = false;
        fitView();
      }
    });
  }, [fitView, loaded]);

  useEffect(() => {
    if (loaded && canvasSizeRef.current.w > 0 && canvasSizeRef.current.h > 0 && !fittedRef.current) {
      fittedRef.current = true;
      fitView();
    }
  }, [loaded, fitView]);

  return {
    view,
    viewRef,
    canvasSize,
    canvasSizeRef,
    canvasRef,
    containerOriginRef,
    applyView,
    fitView,
    zoomBy,
    handleCanvasLayout,
  };
}
