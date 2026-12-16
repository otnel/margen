import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import type { SketchDocument } from '@/domain/types';
import { sketchIsEmpty } from '@/domain/sketch';
import { useToast } from '@/components/Toast';
import { useAnnounce } from '@/hooks/useAnnounce';
import { sketchExportLayout, type SketchExportLayout } from './sketchExport';

export interface SketchExportJob {
  doc: SketchDocument;
  layout: SketchExportLayout;
  id: number;
}

export interface SketchExportApi {
  exporting: boolean;
  job: SketchExportJob | null;
  exportRef: RefObject<ComponentRef<typeof View> | null>;
  exportPng: () => Promise<void>;
  onPreviewReady: () => void;
  /** Resuelve cuando termina la exportación en curso (o de inmediato si no hay). */
  waitForExport: () => Promise<void>;
  /** Cancela una exportación pendiente antes de capturar el PNG. */
  cancelExport: () => void;
}

/** Tiempo máximo de espera a que la vista SVG oculta termine de medirse. */
export const SKETCH_EXPORT_PREVIEW_TIMEOUT_MS = 5000;
/** Límites para que una captura problemática nunca deje «exportando» colgado. */
const SHARE_CHECK_TIMEOUT_MS = 2500;
const CAPTURE_TIMEOUT_MS = 10000;
/** La hoja de compartir puede tardar, pero su promesa nunca debe colgar la exportación. */
const SHARE_TIMEOUT_MS = 3000;
/** Respaldo si rAF no dispara (app en segundo plano o frame pausado). */
const FRAME_FALLBACK_MS = 250;

type ReadyOutcome = 'ready' | 'timeout' | 'cancelled';
const EXPORT_CANCELLED = Symbol('sketch-export-cancelled');

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      setTimeout(resolve, 16);
      return;
    }
    let done = false;
    let fallback: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (fallback !== null) clearTimeout(fallback);
      resolve();
    };
    fallback = setTimeout(finish, FRAME_FALLBACK_MS);
    requestAnimationFrame(finish);
  });
}

function settleWithTimeout<T>(
  promise: Promise<T>,
  ms: number,
  onTimeout: () => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        resolve(onTimeout());
      } catch (error) {
        reject(error);
      }
    }, ms);
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

/**
 * Exporta el boceto como PNG usando una vista vectorial oculta.
 * Espera a que SketchPreview notifique layout (onReady) con un límite de
 * tiempo; nunca deja `exporting` atascado y anuncia éxito/error/cancelación.
 */
export function useSketchExport(docRef: RefObject<SketchDocument>): SketchExportApi {
  const { showToast } = useToast();
  const announce = useAnnounce();
  const [exporting, setExporting] = useState(false);
  const [job, setJob] = useState<SketchExportJob | null>(null);
  const exportingRef = useRef(false);
  const readyResolverRef = useRef<((outcome: ReadyOutcome) => void) | null>(null);
  const readyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelledRef = useRef(false);
  const taskRef = useRef<Promise<string | null> | null>(null);
  const mountedRef = useRef(true);
  const jobIdRef = useRef(0);
  const exportRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      const finish = readyResolverRef.current;
      readyResolverRef.current = null;
      if (readyTimerRef.current !== null) {
        clearTimeout(readyTimerRef.current);
        readyTimerRef.current = null;
      }
      finish?.('cancelled');
    };
  }, []);

  const onPreviewReady = useCallback(() => {
    const finish = readyResolverRef.current;
    if (!finish) return;
    finish('ready');
  }, []);

  const waitForPreviewReady = useCallback((): Promise<ReadyOutcome> => {
    return new Promise((resolve) => {
      const finish = (outcome: ReadyOutcome) => {
        if (readyResolverRef.current !== finish) return;
        readyResolverRef.current = null;
        if (readyTimerRef.current !== null) {
          clearTimeout(readyTimerRef.current);
          readyTimerRef.current = null;
        }
        resolve(outcome);
      };
      readyResolverRef.current = finish;
      readyTimerRef.current = setTimeout(() => finish('timeout'), SKETCH_EXPORT_PREVIEW_TIMEOUT_MS);
    });
  }, []);

  const cancelExport = useCallback(() => {
    cancelledRef.current = true;
    const finish = readyResolverRef.current;
    if (finish) finish('cancelled');
  }, []);

  const waitForExport = useCallback(async (): Promise<void> => {
    const task = taskRef.current;
    if (!task) return;
    try {
      await task;
    } catch {
      // La tarea ya se encarga de anunciar y limpiar su estado.
    }
  }, []);

  const exportPng = useCallback(async () => {
    if (exportingRef.current) return;
    const current = docRef.current;
    if (sketchIsEmpty(current)) {
      showToast('Dibuja algo antes de exportar.');
      announce('Dibuja algo antes de exportar.');
      return;
    }
    // Bloquea antes del await de disponibilidad para evitar exportaciones dobles.
    exportingRef.current = true;
    let available = false;
    try {
      available = await settleWithTimeout(
        Sharing.isAvailableAsync(),
        SHARE_CHECK_TIMEOUT_MS,
        () => false,
      );
    } catch {
      available = false;
    }
    if (!available) {
      exportingRef.current = false;
      showToast('Compartir no está disponible en este dispositivo.');
      announce('Compartir no está disponible en este dispositivo.');
      return;
    }
    if (!mountedRef.current) {
      exportingRef.current = false;
      return;
    }

    cancelledRef.current = false;
    setExporting(true);
    announce('Exportando boceto como PNG.');
    const task = (async (): Promise<string | null> => {
      let uri: string | null = null;
      try {
        const layout = sketchExportLayout(current);
        const id = ++jobIdRef.current;
        setJob({ doc: current, layout, id });
        const outcome = await waitForPreviewReady();
        if (outcome === 'cancelled' || cancelledRef.current) throw EXPORT_CANCELLED;
        if (outcome === 'timeout') {
          throw new Error('La vista previa del boceto no estuvo lista a tiempo.');
        }
        // La vista SVG ya se midió; dos frames dejan que se pinte antes de capturar.
        await nextAnimationFrame();
        await nextAnimationFrame();
        if (cancelledRef.current) throw EXPORT_CANCELLED;
        if (!exportRef.current) throw new Error('La vista de exportación no está disponible.');
        uri = await settleWithTimeout(
          captureRef(exportRef, { format: 'png', quality: 1, result: 'tmpfile' }),
          CAPTURE_TIMEOUT_MS,
          () => {
            throw new Error('La captura del PNG tardó demasiado.');
          },
        );
        if (cancelledRef.current) throw EXPORT_CANCELLED;
      } catch (error) {
        if (error === EXPORT_CANCELLED || cancelledRef.current) {
          if (mountedRef.current) announce('Exportación cancelada.');
          return null;
        }
        if (mountedRef.current) {
          showToast('No se pudo exportar el PNG.');
          announce('No se pudo exportar el PNG.');
        }
        return null;
      } finally {
        readyResolverRef.current = null;
        if (readyTimerRef.current !== null) {
          clearTimeout(readyTimerRef.current);
          readyTimerRef.current = null;
        }
        exportingRef.current = false;
        if (mountedRef.current) {
          setJob(null);
          setExporting(false);
        }
      }
      return uri;
    })();
    taskRef.current = task;
    let result: string | null = null;
    try {
      result = await task;
    } catch {
      result = null;
    } finally {
      if (taskRef.current === task) taskRef.current = null;
    }
    // La hoja de compartir del sistema queda fuera del estado «exportando».
    if (!result || !mountedRef.current) return;
    try {
      const sharePromise = Sharing.shareAsync(result, { mimeType: 'image/png', dialogTitle: 'Boceto de Margen' });
      const outcome = await settleWithTimeout(
        sharePromise.then(() => 'shared' as const),
        SHARE_TIMEOUT_MS,
        () => 'timeout' as const,
      );
      if (outcome === 'shared') {
        if (mountedRef.current) announce('Boceto exportado como PNG.');
      } else {
        // Si la hoja sigue abierta, exportPng ya resolvió; anunciamos cuando cierre.
        void sharePromise.then(
          () => {
            if (mountedRef.current) announce('Boceto exportado como PNG.');
          },
          () => {
            if (mountedRef.current) {
              showToast('No se pudo exportar el PNG.');
              announce('No se pudo exportar el PNG.');
            }
          },
        );
      }
    } catch {
      if (mountedRef.current) {
        showToast('No se pudo exportar el PNG.');
        announce('No se pudo exportar el PNG.');
      }
    }
  }, [announce, docRef, showToast, waitForPreviewReady]);

  return { exporting, job, exportRef, exportPng, onPreviewReady, waitForExport, cancelExport };
}
