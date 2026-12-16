import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RowAction } from '@/components/buttons';
import { SectionLabel } from '@/components/SectionLabel';
import { Sheet } from '@/components/Sheet';
import { spacing } from '@/design/tokens';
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
          description="Dibuja una idea en un boceto nuevo"
          onPress={onCreateSketch}
          disabled={loading || hasError}
          hideDivider
        />

        <View style={styles.section}>
          <SectionLabel label="Espacio" style={styles.sectionLabel} />
          <RowAction icon="folder" label="Espacios" description={workspace?.name} onPress={onOpenWorkspace} />
          <RowAction icon="search" label="Buscar" testID="open-search" description="Buscar por texto en este espacio" onPress={onOpenSearch} />
          <RowAction
            icon="stats"
            label="Herramientas"
            testID="open-tools"
            description="Etiquetas, plantillas, duplicados y resumen"
            onPress={onOpenTools}
          />
          <RowAction
            icon="list"
            label="Lista de notas"
            description="Ver notas y conexiones como lista accesible"
            onPress={onOpenOutline}
            hideDivider
          />
        </View>

        <View style={styles.section}>
          <SectionLabel label="Organizar" style={styles.sectionLabel} />
          <RowAction
            icon="check-square"
            label="Seleccionar notas"
            description="Elige varias notas para conectar o exportar"
            onPress={onBeginSelection}
          />
          <RowAction
            icon="grid"
            label="Alinear en cuadrícula"
            testID="arrange-grid"
            description="Coloca las notas en filas y columnas ordenadas"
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
            description="Revisa y comparte notas, adjuntos y relaciones"
            onPress={onExportWorkspace}
          />
          <RowAction
            icon="import"
            label="Importar / restaurar paquete…"
            description="Restaura un Context Pack como espacio nuevo"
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
          <RowAction icon="fit" label="Ver todas las notas" description="Ajusta el zoom para encuadrar el espacio" onPress={onFit} />
          <RowAction
            icon="expand"
            label="Zoom 100%"
            testID="canvas-zoom-reset"
            description="Vuelve al tamaño real sin mover el centro"
            onPress={() => onZoomReset?.()}
            hideDivider
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.md },
  firstLabel: { marginBottom: spacing.xs },
  sectionLabel: { marginBottom: spacing.xs },
  zoomStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
