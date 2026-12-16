import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { Button } from '@/components/buttons';
import { useDialog } from '@/components/Dialog';
import * as haptics from '@/design/haptics';
import { defaultCompassGuide, defaultRulerGuide } from '@/domain/geometry';
import { sketchIsEmpty } from '@/domain/sketch';
import { useAnnounce } from '@/hooks/useAnnounce';
import { SketchPreview } from '../SketchPreview';
import { SketchHeader, SketchSaveBanner } from './SketchHeader';
import { SketchStage } from './SketchStage';
import { CompassPanel, MeasurePanel, ProtractorPanel, RulerPanel } from './SketchPrecisionPanel';
import { SketchElementPanel } from './SketchElementPanel';
import { SketchToolsBar } from './SketchToolsBar';
import { DEFAULT_GRID_SIZE, paramValue, type SketchEditorTool } from './sketchScreenTypes';
import { useSketchDocument } from './useSketchDocument';
import { useSketchViewport } from './useSketchViewport';
import { useSketchInstruments } from './useSketchInstruments';
import { useSketchGestures } from './useSketchGestures';
import { useSketchExport } from './useSketchExport';
import { useSketchBackGuard } from './useSketchBackGuard';

export function SketchEditorScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const c = theme.colors;
  const dialog = useDialog();
  const announce = useAnnounce();
  const params = useLocalSearchParams<{
    id: string;
    workspaceId?: string;
    noteId?: string;
    x?: string;
    y?: string;
    from?: string;
    origen?: string;
  }>();
  const routeId = paramValue(params.id) ?? 'nuevo';
  const isNew = routeId === 'nuevo';

  const [tool, setTool] = useState<SketchEditorTool>('pen');
  const toolRef = useRef<SketchEditorTool>('pen');
  toolRef.current = tool;
  const [gridEnabled, setGridEnabled] = useState(false);
  const [precisionOpen, setPrecisionOpen] = useState(false);

  const {
    loaded,
    loadError,
    doc,
    docRef,
    saveState,
    saveError,
    dirty,
    canUndo,
    canRedo,
    commitDoc,
    applyLiveDoc,
    commitLiveEdit,
    clearSketch,
    performUndo,
    performRedo,
    retryPersist,
    flush,
    canSkipPersist,
    discardPending,
  } = useSketchDocument({
    routeId,
    isNew,
    workspaceId: paramValue(params.workspaceId),
    noteId: paramValue(params.noteId),
    x: paramValue(params.x),
    y: paramValue(params.y),
  });

  const instruments = useSketchInstruments({ doc, docRef, commitDoc });
  const {
    rulerGuide,
    rulerRef,
    rulerForm,
    rulerError,
    compassGuide,
    compassRef,
    compassForm,
    compassError,
    protractorError,
    addProtractorArc,
    clearProtractorError,
    selectedElementId,
    selectedElement,
    elementForm,
    elementError,
    updateRulerGuide,
    updateCompassGuide,
    updateRulerField,
    updateCompassField,
    setCompassArcMode,
    confirmCompass,
    addRulerSegment,
    selectElement,
    syncElementForm,
    clearSelection,
    resetInstruments,
    updateElementField,
    applyElementChanges,
    deleteSelectedElement,
    duplicateSelectedElement,
    setRulerError,
    setCompassError,
    setElementError,
  } = instruments;

  const {
    view,
    viewRef,
    canvasSize,
    canvasRef,
    containerOriginRef,
    applyView,
    fitView,
    zoomBy,
    handleCanvasLayout,
  } = useSketchViewport({ docRef, loaded });

  const gestures = useSketchGestures({
    docRef,
    tool,
    gridEnabled,
    gridSize: DEFAULT_GRID_SIZE,
    viewRef,
    applyView,
    containerOriginRef,
    commitDoc,
    applyLiveDoc,
    commitLiveEdit,
    rulerRef,
    compassRef,
    updateRulerGuide,
    updateCompassGuide,
    selectElement,
    syncElementForm,
  });
  const {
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
  } = gestures;

  const {
    exporting,
    job: exportJob,
    exportRef,
    exportPng,
    onPreviewReady,
    waitForExport,
  } = useSketchExport(docRef);

  const selectTool = useCallback((next: SketchEditorTool) => {
    if (toolRef.current === next || isGestureActive()) return;
    Keyboard.dismiss();
    setPrecisionOpen(false);
    toolRef.current = next;
    setTool(next);
    clearTransientGuides();
    setElementError(null);
    clearProtractorError();
    if (next !== 'select') clearSelection();
    if (next !== 'measure') clearMeasurement();
    if (next !== 'protractor') clearProtractor();
    if (next === 'ruler') {
      const guide = rulerRef.current ?? defaultRulerGuide(docRef.current.width, docRef.current.height);
      setRulerError(null);
      updateRulerGuide(guide);
    } else if (next === 'compass') {
      const guide = compassRef.current ?? defaultCompassGuide(docRef.current.width, docRef.current.height);
      setCompassError(null);
      updateCompassGuide(guide);
    }
    haptics.selection();
  }, [
    clearMeasurement,
    clearProtractor,
    clearProtractorError,
    clearSelection,
    clearTransientGuides,
    compassRef,
    docRef,
    isGestureActive,
    rulerRef,
    setCompassError,
    setElementError,
    setRulerError,
    updateCompassGuide,
    updateRulerGuide,
  ]);

  const toggleGrid = useCallback(() => {
    setGridEnabled((prev) => !prev);
    haptics.selection();
  }, []);

  // Un error de arco pertenece a la medición vigente; al iniciar otra deja de aplicar.
  useEffect(() => {
    if (protractor.measurement === null && protractorError) clearProtractorError();
  }, [protractor.measurement, protractorError, clearProtractorError]);

  const togglePrecision = useCallback(() => {
    setPrecisionOpen((open) => {
      if (open) Keyboard.dismiss();
      return !open;
    });
  }, []);

  const resetCompassGuide = useCallback(() => {
    updateCompassGuide(defaultCompassGuide(docRef.current.width, docRef.current.height));
    setCompassError(null);
  }, [docRef, setCompassError, updateCompassGuide]);

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    performUndo();
    clearTransientGuides();
    clearSelection();
  }, [canUndo, clearSelection, clearTransientGuides, performUndo]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    performRedo();
    clearTransientGuides();
    clearSelection();
  }, [canRedo, clearSelection, clearTransientGuides, performRedo]);

  const handleRetry = useCallback(() => {
    void retryPersist();
  }, [retryPersist]);

  const hasSketchContent = !sketchIsEmpty(doc);

  const handleRequestClear = useCallback(() => {
    if (sketchIsEmpty(docRef.current)) return;
    dialog.confirm({
      title: 'Limpiar boceto',
      message: 'Se borrarán todos los trazos y figuras de la hoja. Podrás recuperarlos con «Deshacer».',
      confirmLabel: 'Limpiar',
      cancelLabel: 'Cancelar',
      destructive: true,
      onConfirm: () => {
        if (!clearSketch()) return;
        clearTransientGuides();
        resetInstruments();
        announce('Boceto limpio. Puedes recuperarlo con Deshacer.');
        haptics.impactLight();
      },
    });
  }, [announce, clearSketch, clearTransientGuides, dialog, docRef, resetInstruments]);

  const handleExport = useCallback(() => {
    void exportPng();
  }, [exportPng]);

  // Atrás físico Android: cierra primero la UI contextual y solo delega la
  // salida cuando no queda nada abierto.
  const handleHardwareBack = useCallback((): boolean => {
    if (isGestureActive()) {
      handleResponderTerminate();
      return true;
    }
    if (precisionOpen) {
      setPrecisionOpen(false);
      Keyboard.dismiss();
      return true;
    }
    const hasActivePreview =
      rulerPreview !== null ||
      measurePreview !== null ||
      measurement !== null ||
      protractor.points.length > 0 ||
      protractor.measurement !== null;
    if (hasActivePreview) {
      clearTransientGuides();
      return true;
    }
    if (selectedElementId || selectedElement) {
      clearSelection();
      return true;
    }
    if (toolRef.current !== 'pen') {
      selectTool('pen');
      return true;
    }
    if (gridEnabled) {
      setGridEnabled(false);
      return true;
    }
    return false;
  }, [
    clearSelection,
    clearTransientGuides,
    gridEnabled,
    handleResponderTerminate,
    isGestureActive,
    measurePreview,
    measurement,
    precisionOpen,
    protractor.measurement,
    protractor.points.length,
    rulerPreview,
    selectTool,
    selectedElement,
    selectedElementId,
  ]);

  const { handleBack } = useSketchBackGuard({
    enabled: true,
    dirty,
    flush,
    canSkipPersist,
    saveError,
    saving: saveState === 'saving',
    exporting,
    waitForIdle: waitForExport,
    onHardwareBack: handleHardwareBack,
    onDiscard: discardPending,
  });

  const originParam = paramValue(params.from) ?? paramValue(params.origen);
  const fromNote = originParam === 'nota' || (originParam !== 'lienzo' && !isNew);
  const backIcon = Platform.OS === 'ios' ? (fromNote ? 'chevron-left' : 'chevron-down') : 'arrow-left';
  const backLabel = fromNote ? 'Volver a la nota' : 'Volver al lienzo';

  const respondents = useMemo(() => ({
    handleResponderGrant,
    handleResponderStart,
    handleResponderMove,
    handleResponderRelease,
    handleResponderTerminate,
  }), [
    handleResponderGrant,
    handleResponderStart,
    handleResponderMove,
    handleResponderRelease,
    handleResponderTerminate,
  ]);

  if (!loaded) {
    return (
      <View
        style={[
          styles.center,
          {
            backgroundColor: c.canvas,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: Math.max(insets.left, spacing.xl),
            paddingRight: Math.max(insets.right, spacing.xl),
          },
        ]}
      >
        {loadError ? (
          <>
            <Text
              accessibilityRole="header"
              style={[theme.typography.sheetTitle, { color: c.text, textAlign: 'center', marginBottom: spacing.sm }]}
            >
              No se pudo abrir el boceto
            </Text>
            <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: spacing.lg }]}>
              {loadError}
            </Text>
            <Button label={backLabel} variant="primary" onPress={handleBack} />
          </>
        ) : (
          <ActivityIndicator color={c.muted} accessibilityLabel="Abriendo boceto" accessibilityRole="progressbar" />
        )}
      </View>
    );
  }

  let panel: React.ReactNode = null;
  if (tool === 'ruler' && rulerGuide) {
    panel = (
      <RulerPanel
        guide={rulerGuide}
        form={rulerForm}
        error={rulerError}
        precisionOpen={precisionOpen}
        leftInset={insets.left}
        rightInset={insets.right}
        onTogglePrecision={togglePrecision}
        onAddSegment={addRulerSegment}
        onFieldChange={updateRulerField}
      />
    );
  } else if (tool === 'compass' && compassGuide) {
    panel = (
      <CompassPanel
        guide={compassGuide}
        form={compassForm}
        error={compassError}
        precisionOpen={precisionOpen}
        leftInset={insets.left}
        rightInset={insets.right}
        onTogglePrecision={togglePrecision}
        onArcModeToggle={() => setCompassArcMode(!compassGuide.arc)}
        onConfirm={confirmCompass}
        onFieldChange={updateCompassField}
        onReset={resetCompassGuide}
      />
    );
  } else if (tool === 'select') {
    panel = (
      <SketchElementPanel
        selectedElement={selectedElement}
        form={elementForm}
        error={elementError}
        precisionOpen={precisionOpen}
        leftInset={insets.left}
        rightInset={insets.right}
        onTogglePrecision={togglePrecision}
        onFieldChange={updateElementField}
        onApply={applyElementChanges}
        onDelete={deleteSelectedElement}
        onDuplicate={duplicateSelectedElement}
        elements={doc.elements}
        onSelectElement={selectElement}
      />
    );
  } else if (tool === 'measure') {
    panel = (
      <MeasurePanel
        measurement={measurement}
        preview={measurePreview}
        gridEnabled={gridEnabled}
        leftInset={insets.left}
        rightInset={insets.right}
        onClear={clearMeasurement}
      />
    );
  } else if (tool === 'protractor') {
    panel = (
      <ProtractorPanel
        protractor={protractor}
        gridEnabled={gridEnabled}
        error={protractorError}
        leftInset={insets.left}
        rightInset={insets.right}
        onReset={() => {
          clearProtractor();
          clearProtractorError();
        }}
        onAddArc={() => addProtractorArc(protractor.measurement)}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: c.canvas }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <SketchHeader
        topInset={insets.top}
        leftInset={insets.left}
        rightInset={insets.right}
        canUndo={canUndo}
        canRedo={canRedo}
        exporting={exporting}
        saveState={saveState}
        onBack={handleBack}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onExport={handleExport}
        canClear={hasSketchContent}
        onRequestClear={handleRequestClear}
        backIcon={backIcon}
        backLabel={backLabel}
      />
      <SketchSaveBanner
        message={saveError}
        onRetry={handleRetry}
        leftInset={insets.left}
        rightInset={insets.right}
      />
      <SketchStage
        canvasRef={canvasRef}
        doc={doc}
        view={view}
        canvasSize={canvasSize}
        selectedElementId={selectedElementId}
        tool={tool}
        gridEnabled={gridEnabled}
        gridSize={DEFAULT_GRID_SIZE}
        rulerGuide={rulerGuide}
        rulerPreview={rulerPreview}
        compassGuide={compassGuide}
        liveInkStore={liveInkStore}
        measurement={measurement}
        measurePreview={measurePreview}
        protractor={protractor}
        onLayout={handleCanvasLayout}
        onClearSelection={clearSelection}
        respondents={respondents}
      />

      {panel}

      <SketchToolsBar
        tool={tool}
        gridEnabled={gridEnabled}
        scale={view.scale}
        bottomInset={Math.max(insets.bottom, 8)}
        leftInset={insets.left}
        rightInset={insets.right}
        onTool={selectTool}
        onToggleGrid={toggleGrid}
        onZoom={zoomBy}
        onFit={fitView}
      />

      {/* Vista fuera de pantalla usada solo para exportar PNG sin controles */}
      {exportJob ? (
        <View
          ref={exportRef}
          collapsable={false}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          accessible={false}
          style={[
            styles.exportHidden,
            { width: exportJob.layout.width, height: exportJob.layout.height },
          ]}
        >
          <SketchPreview
            key={exportJob.id}
            doc={exportJob.doc}
            width={exportJob.layout.width}
            height={exportJob.layout.height}
            viewBox={exportJob.layout.viewBox}
            onReady={onPreviewReady}
          />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  exportHidden: { position: 'absolute', left: -3000, top: 0 },
});

export default SketchEditorScreen;
