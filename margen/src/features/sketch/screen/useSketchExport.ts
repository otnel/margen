import { useCallback, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import type { SketchDocument } from '@/domain/types';
import { sketchIsEmpty } from '@/domain/sketch';
import { useToast } from '@/components/Toast';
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
}

/**
 * Exporta el boceto como PNG usando una vista vectorial oculta.
 * Espera a que SketchPreview notifique layout (onReady) en lugar de un plazo fijo.
 */
export function useSketchExport(docRef: RefObject<SketchDocument>): SketchExportApi {
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [job, setJob] = useState<SketchExportJob | null>(null);
  const exportingRef = useRef(false);
  const readyResolverRef = useRef<(() => void) | null>(null);
  const jobIdRef = useRef(0);
  const exportRef = useRef<ComponentRef<typeof View>>(null);

  const onPreviewReady = useCallback(() => {
    const resolve = readyResolverRef.current;
    readyResolverRef.current = null;
    resolve?.();
  }, []);

  const exportPng = useCallback(async () => {
    if (exportingRef.current) return;
    const current = docRef.current;
    if (sketchIsEmpty(current)) {
      showToast('Dibuja algo antes de exportar.');
      return;
    }
    let available = false;
    try {
      available = await Sharing.isAvailableAsync();
    } catch {
      available = false;
    }
    if (!available) {
      showToast('Compartir no está disponible en este dispositivo.');
      return;
    }
    if (exportingRef.current) return;

    exportingRef.current = true;
    setExporting(true);
    const layout = sketchExportLayout(current);
    const id = ++jobIdRef.current;
    try {
      const ready = new Promise<void>((resolve) => {
        readyResolverRef.current = resolve;
      });
      setJob({ doc: current, layout, id });
      await ready;
      readyResolverRef.current = null;
      // Dejar pintar el SVG ya medido antes de capturar.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const uri = await captureRef(exportRef, { format: 'png', quality: 1, result: 'tmpfile' });
      setJob(null);
      exportingRef.current = false;
      setExporting(false);
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Boceto de Margen' });
    } catch {
      readyResolverRef.current = null;
      exportingRef.current = false;
      setExporting(false);
      setJob(null);
      showToast('No se pudo exportar el PNG.');
    }
  }, [docRef, showToast]);

  return { exporting, job, exportRef, exportPng, onPreviewReady };
}
