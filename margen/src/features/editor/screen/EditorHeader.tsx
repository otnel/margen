import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { IconButton } from '@/components/buttons';
import { Icon, type IconName } from '@/components/Icon';
import { useTheme } from '@/design/theme';
import { spacing, touchTarget } from '@/design/tokens';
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

// Ancho medio conservador de un glifo de la escala `metadata` (13 px) en
// proporción a su tamaño de fuente; sirve para decidir si la etiqueta de
// estado cabe completa o si conviene mostrar solo el icono.
const STATUS_GLYPH_RATIO = 0.68;
const NARROW_BREAKPOINT = 360;
const LARGE_TEXT_SCALE = 1.75;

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
 * anuncio del cambio. Deshacer/Rehacer se pliegan al menú en esos casos para
 * dejar aire al estado; los botones nunca se encogen ni desbordan en 320 dp.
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
  const { width, fontScale } = useWindowDimensions();
  const [slotWidth, setSlotWidth] = useState(0);
  const status = saveStatusFor(saveState);
  const label = status?.label ?? '';
  useAnnounceChange(label || null);

  const handleSlotLayout = useCallback((event: LayoutChangeEvent) => {
    setSlotWidth(event.nativeEvent.layout.width);
  }, []);

  const narrow = width > 0 && width < NARROW_BREAKPOINT;
  const foldHistory = narrow || (width > 0 && fontScale >= LARGE_TEXT_SCALE);
  const showHistory = !previewMode && !foldHistory && (canUndo || canRedo);

  // Antes de medir se muestra la etiqueta; el contenedor flexible la trunca sin
  // desbordar la fila. Tras medir, se oculta si no cabe completa (nunca «Guar…»).
  // El cálculo usa la escala tipográfica real y reserva el icono/indicador + gap.
  const glyphScale = Math.max(1, fontScale);
  const estimatedTextWidth = label.length * theme.typography.metadata.fontSize * STATUS_GLYPH_RATIO * glyphScale;
  const statusGlyphWidth = spacing.xl;
  const showStatusText = slotWidth === 0 || slotWidth >= estimatedTextWidth + statusGlyphWidth + spacing.xs;

  return (
    <View style={[styles.header, narrow ? styles.headerNarrow : null]}>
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
      {showHistory ? (
        <>
          <IconButton
            icon="undo"
            label="Deshacer"
            iconSize={theme.iconSizes.lg}
            disabled={!canUndo}
            onPress={onUndo}
            testID="editor-undo"
          />
          <IconButton
            icon="redo"
            label="Rehacer"
            iconSize={theme.iconSizes.lg}
            disabled={!canRedo}
            onPress={onRedo}
            testID="editor-redo"
          />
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
    minHeight: touchTarget + spacing.sm,
  },
  headerNarrow: {
    paddingHorizontal: spacing.md,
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
    minWidth: 0,
    maxWidth: '100%',
  },
  statusText: { flexShrink: 1 },
});
