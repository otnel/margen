import React, { useCallback, useEffect, useRef, useState } from 'react';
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

// Tiempo que «Guardado» permanece visible tras confirmar la persistencia.
const SAVED_VISIBLE_MS = 1800;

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
 * Encabezado del editor: regreso, estado de guardado discreto y acciones
 * esenciales. El guardado solo ocupa espacio mientras trabaja, falla o acaba
 * de confirmarse; «Guardado» se desvanece en silencio tras unos instantes.
 * El estado conserva su anuncio accesible y se pliega a indicador cuando no
 * cabe, sin desbordar en 320 dp ni con texto ampliado.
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
  const [showSaved, setShowSaved] = useState(false);
  const previousSaveState = useRef<SaveState>(saveState);

  // El anuncio conserva todos los estados, aunque «Guardado» sea visualmente breve.
  const announcedLabel = saveState === 'saving'
    ? 'Guardando…'
    : saveState === 'error'
      ? 'No se guardó'
      : saveState === 'saved'
        ? 'Guardado'
        : null;
  useAnnounceChange(announcedLabel);

  useEffect(() => {
    const previous = previousSaveState.current;
    previousSaveState.current = saveState;
    if (saveState === 'saved' && previous === 'saving') {
      const showTimer = setTimeout(() => setShowSaved(true), 0);
      const hideTimer = setTimeout(() => setShowSaved(false), SAVED_VISIBLE_MS);
      return () => {
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
      };
    }
    if (saveState !== 'saved') {
      const hideTimer = setTimeout(() => setShowSaved(false), 0);
      return () => clearTimeout(hideTimer);
    }
    return undefined;
  }, [saveState]);

  const rawStatus = saveStatusFor(saveState);
  const status = rawStatus && (rawStatus.kind !== 'saved' || showSaved) ? rawStatus : null;
  const label = status?.label ?? '';
  const hasGlyph = status?.kind === 'saving' || status?.kind === 'error';

  const handleSlotLayout = useCallback((event: LayoutChangeEvent) => {
    setSlotWidth(event.nativeEvent.layout.width);
  }, []);

  const narrow = width > 0 && width < NARROW_BREAKPOINT;
  const foldHistory = narrow || (width > 0 && fontScale >= LARGE_TEXT_SCALE);
  const showHistory = !previewMode && !foldHistory && (canUndo || canRedo);

  // Antes de medir se muestra la etiqueta; el contenedor flexible la trunca sin
  // desbordar la fila. Tras medir, se oculta si no cabe completa (nunca «Guar…»).
  // El cálculo usa la escala tipográfica real y reserva el indicador + gap.
  const glyphScale = Math.max(1, fontScale);
  const estimatedTextWidth = label.length * theme.typography.metadata.fontSize * STATUS_GLYPH_RATIO * glyphScale;
  const statusGlyphWidth = hasGlyph ? spacing.xl + spacing.xs : 0;
  const showStatusText = slotWidth === 0 || slotWidth >= estimatedTextWidth + statusGlyphWidth;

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
            ) : status.kind === 'error' ? (
              <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Icon name="warning" size={theme.iconSizes.sm} color={c.danger} />
              </View>
            ) : null}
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
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
    minHeight: touchTarget + spacing.sm,
  },
  headerNarrow: {
    paddingHorizontal: spacing.sm,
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
