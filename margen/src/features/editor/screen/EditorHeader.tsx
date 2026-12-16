import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/buttons';
import type { IconName } from '@/components/Icon';
import { useTheme } from '@/design/theme';
import type { SaveState } from './useNoteDocument';

export interface EditorHeaderProps {
  previewMode: boolean;
  backIcon: IconName;
  backLabel: string;
  onBack: () => void;
  saveState: SaveState;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onExitPreview: () => void;
  onOpenMenu: () => void;
}

/** Encabezado del editor: regreso, estado de guardado estable y acciones discretas. */
export function EditorHeader({
  previewMode,
  backIcon,
  backLabel,
  onBack,
  saveState,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onExitPreview,
  onOpenMenu,
}: EditorHeaderProps) {
  const theme = useTheme();
  const c = theme.colors;
  const label = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'No se guardó' : '';
  const color = saveState === 'error' ? c.danger : c.muted;
  return (
    <View style={styles.header}>
      <IconButton icon={backIcon} label={backLabel} onPress={onBack} testID="editor-back" />
      <View style={{ flex: 1 }} />
      <View style={styles.statusSlot}>
        <Text
          style={[theme.typography.metadata, { color }]}
          numberOfLines={1}
          accessibilityLiveRegion="polite"
        >
          {label}
        </Text>
      </View>
      {!previewMode && (canUndo || canRedo) ? (
        <>
          <IconButton icon="undo" label="Deshacer" iconSize={19} disabled={!canUndo} onPress={onUndo} />
          <IconButton icon="redo" label="Rehacer" iconSize={19} disabled={!canRedo} onPress={onRedo} />
        </>
      ) : null}
      {previewMode ? (
        <IconButton icon="edit" label="Volver a edición" onPress={onExitPreview} testID="edit-note" />
      ) : null}
      <IconButton icon="more" label="Acciones de nota" onPress={onOpenMenu} testID="editor-menu" />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 6, minHeight: 52 },
  statusSlot: { width: 88, alignItems: 'flex-end', justifyContent: 'center', flexShrink: 0 },
});
