import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RowAction } from '@/components/buttons';
import { SectionLabel } from '@/components/SectionLabel';
import { Sheet } from '@/components/Sheet';
import { iconSizes, spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import type { Workspace } from '@/domain/types';

interface CanvasMenuSheetProps {
  visible: boolean;
  workspace: Workspace | null;
  loading: boolean;
  hasError: boolean;
  zoomLabel: number;
  onClose: () => void;
  /** Se llama cuando la hoja termina de ocultarse (para esperar antes de acciones nativas). */
  onHidden?: () => void;
  onCreateNote: () => void;
  onCreateSketch: () => void;
  onOpenWorkspace: () => void;
  onOpenSearch: () => void;
  onOpenTools: () => void;
  onOpenOutline: () => void;
  onBeginSelection: () => void;
  onArrangeGrid?: () => void;
  onExportWorkspace: () => void;
  onImport: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onZoomReset?: () => void;
  onFit: () => void;
}

/** Hoja de acciones del lienzo: crear, navegar, organizar, datos y zoom. */
export function CanvasMenuSheet({
  visible, workspace, loading, hasError, zoomLabel, onClose, onHidden,
  onCreateNote, onCreateSketch, onOpenWorkspace, onOpenSearch, onOpenTools, onOpenOutline,
  onBeginSelection, onArrangeGrid, onExportWorkspace, onImport,
  onZoomOut, onZoomIn, onZoomReset, onFit,
}: CanvasMenuSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Sheet visible={visible} title="Acciones del lienzo" onClose={onClose} onHidden={onHidden} testID="canvas-menu-sheet">
      <View>
        <SectionLabel label="Crear" style={styles.firstLabel} />
        <RowAction icon="plus" label="Nueva nota" testID="new-note" onPress={onCreateNote} disabled={loading || hasError} />
        <RowAction
          icon="sketch"
          label="Nuevo boceto"
          testID="new-sketch"
          description="Dibuja una idea"
          onPress={onCreateSketch}
          disabled={loading || hasError}
          hideDivider
        />

        <View style={styles.section}>
          <SectionLabel label="Espacio" style={styles.sectionLabel} />
          <RowAction icon="folder" label="Espacios" description={workspace?.name} onPress={onOpenWorkspace} />
          <RowAction icon="search" label="Buscar" testID="open-search" description="Por texto en este espacio" onPress={onOpenSearch} />
          <RowAction
            icon="stats"
            label="Herramientas"
            testID="open-tools"
            description="Etiquetas, plantillas y duplicados"
            onPress={onOpenTools}
          />
          <RowAction
            icon="list"
            label="Lista de notas"
            description="Notas y conexiones"
            onPress={onOpenOutline}
            hideDivider
          />
        </View>

        <View style={styles.section}>
          <SectionLabel label="Organizar" style={styles.sectionLabel} />
          <RowAction
            icon="check-square"
            label="Seleccionar notas"
            description="Conecta o exporta varias"
            onPress={onBeginSelection}
          />
          <RowAction
            icon="grid"
            label="Alinear en cuadrícula"
            testID="arrange-grid"
            description="Ordena en filas y columnas"
            onPress={() => onArrangeGrid?.()}
            disabled={loading || hasError}
            hideDivider
          />
        </View>

        <View style={styles.section}>
          <SectionLabel label="Datos" style={styles.sectionLabel} />
          <RowAction
            icon="share"
            label="Exportar contexto…"
            description="Notas, adjuntos y relaciones"
            onPress={onExportWorkspace}
          />
          <RowAction
            icon="import"
            label="Importar / restaurar paquete…"
            description="Context Pack como espacio nuevo"
            onPress={onImport}
            hideDivider
          />
        </View>

        <View style={styles.section}>
          <SectionLabel label="Vista" style={styles.sectionLabel} />
          <View
            accessible
            accessibilityLabel={`Zoom actual: ${zoomLabel} %`}
            style={[styles.zoomStatus, { borderBottomColor: c.divider }]}
          >
            <Text style={[theme.typography.metadata, { color: c.muted }]}>Zoom actual</Text>
            <Text testID="canvas-zoom-label" style={[theme.typography.label, { color: c.text }]}>
              {zoomLabel} %
            </Text>
          </View>
          <RowAction icon="minus" label="Alejar" onPress={onZoomOut} />
          <RowAction icon="plus" label="Acercar" onPress={onZoomIn} />
          <RowAction icon="fit" label="Ver todas las notas" description="Encuadra todo el espacio" onPress={onFit} />
          <RowAction
            icon="expand"
            label="Zoom 100%"
            testID="canvas-zoom-reset"
            description="Tamaño real sin mover el centro"
            onPress={() => onZoomReset?.()}
            hideDivider
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.lg },
  firstLabel: { marginBottom: spacing.xs },
  sectionLabel: { marginBottom: spacing.xs },
  zoomStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingLeft: spacing.xs + iconSizes.xxl + spacing.md,
    paddingRight: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
