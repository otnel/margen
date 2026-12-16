import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { SectionLabel } from '@/components/SectionLabel';
import { spacing } from '@/design/tokens';
import type { NoteWithPlacement } from '@/domain/types';
import { AnchoredPopover, PopoverRow } from '@/features/canvas/CanvasOverlays';

interface NoteContextMenuProps {
  note: NoteWithPlacement;
  mode: 'main' | 'more';
  anchor: { x: number; y: number; w: number; h: number };
  onClose: () => void;
  onConnect: (id: string) => void;
  onSelect: (id: string) => void;
  onMore: (id: string) => void;
  onBack: (id: string) => void;
  onConnectSearch: (id: string) => void;
  onConnections: (id: string) => void;
  onMove: (id: string) => void;
  onExport: (id: string) => void;
  onSuggest: (id: string) => void;
  onDelete: (id: string) => void;
  onCopyReference: (note: NoteWithPlacement) => void;
  onDuplicate?: (note: NoteWithPlacement) => void;
  onCreateLinked: (note: NoteWithPlacement) => void;
  onShowStats: (note: NoteWithPlacement) => void;
}

/** Menú contextual anclado a la nota (sin fondo oscuro ni hoja modal). */
export function NoteContextMenu({
  note, mode, anchor, onClose, onConnect, onSelect, onMore, onBack,
  onConnectSearch, onConnections, onMove, onExport, onSuggest, onDelete,
  onCopyReference, onDuplicate, onCreateLinked, onShowStats,
}: NoteContextMenuProps) {
  const rowHeight = Platform.OS === 'android' ? 48 : 44;
  const moreRows = 10 + (onDuplicate ? 1 : 0);
  const moreLabels = 2;
  const labelHeight = 28;
  const size = mode === 'main'
    ? { w: 204, h: rowHeight * 3 + 12 }
    : { w: 264, h: rowHeight * moreRows + labelHeight * moreLabels + 12 };
  return (
    <AnchoredPopover
      anchor={anchor}
      size={size}
      nonModal
      onClose={onClose}
      onRequestClose={onClose}
      testID="note-context-menu"
    >
      {mode === 'main' ? (
        <>
          <PopoverRow icon="link" label="Conectar" testID="menu-connect" onPress={() => onConnect(note.id)} />
          <PopoverRow icon="check-square" label="Seleccionar" testID="menu-select" onPress={() => onSelect(note.id)} />
          <PopoverRow icon="more" label="Más…" testID="menu-more" onPress={() => onMore(note.id)} />
        </>
      ) : (
        <>
          <PopoverRow icon="chevron-left" label="Volver" onPress={() => onBack(note.id)} />
          <SectionLabel label="Conexiones" style={styles.sectionLabel} />
          <PopoverRow icon="link" label="Conectar buscando…" onPress={() => onConnectSearch(note.id)} />
          <PopoverRow icon="list" label="Conexiones" onPress={() => onConnections(note.id)} />
          <SectionLabel label="Nota" style={styles.sectionLabel} />
          <PopoverRow icon="copy" label="Copiar referencia" testID="menu-copy-reference" onPress={() => onCopyReference(note)} />
          {onDuplicate ? (
            <PopoverRow icon="duplicate" label="Duplicar nota" testID="menu-duplicate" onPress={() => onDuplicate(note)} />
          ) : null}
          <PopoverRow icon="plus" label="Crear nota enlazada" testID="menu-create-linked" onPress={() => onCreateLinked(note)} />
          <PopoverRow icon="stats" label="Ver estadísticas" testID="menu-note-stats" onPress={() => onShowStats(note)} />
          <PopoverRow icon="move" label="Mover con flechas" onPress={() => onMove(note.id)} />
          <PopoverRow icon="share" label="Exportar nota y vecinas" onPress={() => onExport(note.id)} />
          <PopoverRow icon="sparkle" label="Sugerir conexiones" onPress={() => onSuggest(note.id)} />
          <PopoverRow icon="trash" label="Eliminar nota" danger onPress={() => onDelete(note.id)} />
        </>
      )}
    </AnchoredPopover>
  );
}

const styles = StyleSheet.create({
  sectionLabel: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
});
