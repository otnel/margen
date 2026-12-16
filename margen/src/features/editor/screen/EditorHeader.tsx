import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { IconButton } from '@/components/buttons';
import { Icon, type IconName } from '@/components/Icon';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useAnnounceChange } from '@/hooks/useAnnounce';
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

type SaveStatus = { kind: 'saving' | 'error' | 'saved'; label: string };

function saveStatusFor(state: SaveState): SaveStatus | null {
  if (state === 'saving') return { kind: 'saving', label: 'Guardando…' };
  if (state === 'error') return { kind: 'error', label: 'No se guardó' };
  if (state === 'saved') return { kind: 'saved', label: 'Guardado' };
  return null;
}

/**
 * Encabezado del editor: regreso, estado de guardado estable y acciones discretas.
 * El estado ocupa el espacio flexible restante; en pantallas estrechas o con texto
 * ampliado se compacta a icono/indicador manteniendo la etiqueta accesible y el
 * anuncio del cambio. Los botones nunca se encogen ni desbordan en 320 dp.
 */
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
  const { fontScale } = useWindowDimensions();
  const [slotWidth, setSlotWidth] = useState(0);
  const status = saveStatusFor(saveState);
  const label = status?.label ?? '';
  useAnnounceChange(label || null);

  const handleSlotLayout = useCallback((event: LayoutChangeEvent) => {
    setSlotWidth(event.nativeEvent.layout.width);
  }, []);

  // Antes de medir se muestra la etiqueta; el contenedor flexible la trunca sin
  // desbordar la fila. Tras medir, se oculta si no cabe completa (nunca «Guar…»).
  const estimatedTextWidth = label.length * 7.4 * Math.max(1, fontScale);
  const showStatusText = slotWidth === 0 || slotWidth >= estimatedTextWidth + 30;

  return (
    <View style={styles.header}>
      <IconButton icon={backIcon} label={backLabel} onPress={onBack} testID="editor-back" />
      <View style={styles.statusSlot} onLayout={handleSlotLayout}>
        {status ? (
          <View
            style={styles.statusContent}
            accessible
            accessibilityRole="text"
            accessibilityLabel={status.label}
            accessibilityLiveRegion="polite"
          >
            {status.kind === 'saving' ? (
              <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <ActivityIndicator size="small" color={c.muted} />
              </View>
            ) : (
              <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Icon
                  name={status.kind === 'error' ? 'warning' : 'check'}
                  size={theme.iconSizes.sm}
                  color={status.kind === 'error' ? c.danger : c.success}
                />
              </View>
            )}
            {showStatusText ? (
              <Text
                style={[theme.typography.metadata, styles.statusText, { color: status.kind === 'error' ? c.danger : c.muted }]}
                numberOfLines={1}
                importantForAccessibility="no"
                accessibilityElementsHidden
              >
                {status.label}
              </Text>
            ) : null}
          </View>
        ) : null}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
    minHeight: 52,
  },
  statusSlot: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: spacing.xs,
  },
  statusContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
  },
  statusText: { flexShrink: 1 },
});
