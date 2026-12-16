import React from 'react';
import { View } from 'react-native';
import { RowAction } from '@/components/buttons';
import { Sheet } from '@/components/Sheet';
import type { Workspace } from '@/domain/types';

interface CanvasMenuSheetProps {
  visible: boolean;
  workspace: Workspace | null;
  loading: boolean;
  hasError: boolean;
  zoomLabel: number;
  onClose: () => void;
  onCreateNote: () => void;
  onCreateSketch: () => void;
  onOpenWorkspace: () => void;
  onOpenSearch: () => void;
  onOpenOutline: () => void;
  onBeginSelection: () => void;
  onExportWorkspace: () => void;
  onImport: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onFit: () => void;
}

/** Hoja de acciones del lienzo: crear, navegar, seleccionar, exportar/importar y zoom. */
export function CanvasMenuSheet({
  visible, workspace, loading, hasError, zoomLabel, onClose,
  onCreateNote, onCreateSketch, onOpenWorkspace, onOpenSearch, onOpenOutline,
  onBeginSelection, onExportWorkspace, onImport, onZoomOut, onZoomIn, onFit,
}: CanvasMenuSheetProps) {
  return (
    <Sheet visible={visible} title="Acciones del lienzo" onClose={onClose} testID="canvas-menu-sheet">
      <View>
        <RowAction icon="plus" label="Nueva nota" testID="new-note" onPress={onCreateNote} disabled={loading || hasError} />
        <RowAction
          icon="sketch"
          label="Nuevo boceto"
          testID="new-sketch"
          description="Dibuja una idea en un boceto nuevo"
          onPress={onCreateSketch}
          disabled={loading || hasError}
        />
        <RowAction icon="folder" label="Espacios" description={workspace?.name} onPress={onOpenWorkspace} />
        <RowAction icon="search" label="Buscar" testID="open-search" description="Buscar por texto en este espacio" onPress={onOpenSearch} />
        <RowAction icon="list" label="Lista de notas" description="Ver notas y conexiones como lista accesible" onPress={onOpenOutline} />
        <RowAction
          icon="check-square"
          label="Seleccionar notas"
          description="Elige varias notas para conectar o exportar"
          onPress={onBeginSelection}
        />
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
        />
        <RowAction icon="minus" label="Alejar" description={`Zoom actual: ${zoomLabel}%`} onPress={onZoomOut} />
        <RowAction icon="plus" label="Acercar" description={`Zoom actual: ${zoomLabel}%`} onPress={onZoomIn} />
        <RowAction icon="fit" label="Ver todas las notas" description="Ajusta el zoom para encuadrar el espacio" onPress={onFit} />
      </View>
    </Sheet>
  );
}
