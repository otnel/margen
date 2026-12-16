import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { radius, spacing, touchTarget } from '@/design/tokens';
import { Button, IconButton, RowAction } from '@/components/buttons';
import { Icon, type IconName } from '@/components/Icon';
import { SectionLabel } from '@/components/SectionLabel';
import { Sheet } from '@/components/Sheet';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import type { SaveState } from './sketchScreenTypes';

interface SketchHeaderProps {
  topInset: number;
  leftInset: number;
  rightInset: number;
  canUndo: boolean;
  canRedo: boolean;
  exporting: boolean;
  saveState: SaveState;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  /** Icono y etiqueta de regreso según el origen del boceto. */
  backIcon?: IconName;
  backLabel?: string;
  /** Indica si la hoja tiene trazos o figuras que se puedan limpiar. */
  canClear?: boolean;
  /** Se llama cuando el menú ya se ocultó y el usuario pidió limpiar el boceto. */
  onRequestClear?: () => void;
}

export function SketchHeader({
  topInset,
  leftInset,
  rightInset,
  canUndo,
  canRedo,
  exporting,
  saveState,
  onBack,
  onUndo,
  onRedo,
  onExport,
  backIcon = Platform.OS === 'ios' ? 'chevron-left' : 'arrow-left',
  backLabel = 'Volver',
  canClear = false,
  onRequestClear,
}: SketchHeaderProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [menuOpen, setMenuOpen] = useState(false);
  const pendingClearRef = useRef(false);
  const statusLabel = exporting
    ? 'Exportando…'
    : saveState === 'saving'
      ? 'Guardando…'
      : saveState === 'error'
        ? 'Sin guardar'
        : '';
  const statusIsError = !exporting && saveState === 'error';
  const statusBusy = exporting || saveState === 'saving';

  // Anunciar cambios de guardado (iOS no lee liveRegion); omite el estado
  // «saved» inicial al abrir un boceto existente.
  const sawSavingRef = useRef(false);
  if (saveState === 'saving') sawSavingRef.current = true;
  const saveAnnouncement = saveState === 'saving'
    ? 'Guardando boceto.'
    : saveState === 'error'
      ? 'No se pudo guardar el boceto.'
      : saveState === 'saved' && sawSavingRef.current
        ? 'Boceto guardado.'
        : null;
  useAnnounceChange(saveAnnouncement);

  const closeMenu = useCallback(() => {
    pendingClearRef.current = false;
    setMenuOpen(false);
  }, []);

  const requestClear = useCallback(() => {
    if (!canClear || !onRequestClear) return;
    pendingClearRef.current = true;
    setMenuOpen(false);
  }, [canClear, onRequestClear]);

  // La confirmación se abre cuando la hoja termina su transición de salida:
  // así no conviven dos modales nativos en iOS.
  const handleMenuHidden = useCallback(() => {
    if (!pendingClearRef.current) return;
    pendingClearRef.current = false;
    onRequestClear?.();
  }, [onRequestClear]);

  return (
    <>
      <View
        style={[
          styles.header,
          {
            paddingTop: topInset + spacing.xs,
            paddingLeft: Math.max(leftInset, spacing.sm),
            paddingRight: Math.max(rightInset, spacing.sm),
          },
        ]}
      >
        <IconButton icon={backIcon} label={backLabel} onPress={onBack} testID="sketch-back" />
        <View style={styles.headerTitle}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[theme.typography.rowLabel, { color: c.text }]}
          >
            Boceto
          </Text>
          {statusLabel ? (
            <View style={styles.statusRow}>
              <View
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
              >
                {statusBusy ? (
                  <ActivityIndicator size="small" color={c.muted} />
                ) : (
                  <Icon
                    name={statusIsError ? 'warning' : 'check'}
                    size={theme.iconSizes.sm}
                    color={statusIsError ? c.danger : c.muted}
                  />
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  theme.typography.caption,
                  styles.statusText,
                  { color: statusIsError ? c.danger : c.muted },
                ]}
                accessibilityLiveRegion="polite"
              >
                {statusLabel}
              </Text>
            </View>
          ) : null}
        </View>
        <IconButton
          icon="undo"
          label="Deshacer"
          iconSize={theme.iconSizes.lg}
          onPress={onUndo}
          disabled={!canUndo}
          testID="sketch-undo"
        />
        <IconButton
          icon="redo"
          label="Rehacer"
          iconSize={theme.iconSizes.lg}
          onPress={onRedo}
          disabled={!canRedo}
          testID="sketch-redo"
        />
        <IconButton
          icon="share"
          label={exporting ? 'Exportando como PNG' : 'Exportar como PNG'}
          iconSize={theme.iconSizes.lg}
          onPress={onExport}
          disabled={exporting}
          testID="sketch-export"
        />
        <IconButton
          icon="more"
          label="Acciones del boceto"
          iconSize={theme.iconSizes.lg}
          onPress={() => setMenuOpen(true)}
          testID="sketch-menu"
        />
      </View>
      <Sheet
        visible={menuOpen}
        title="Acciones del boceto"
        onClose={closeMenu}
        onHidden={handleMenuHidden}
        testID="sketch-menu-sheet"
      >
        <View>
          <SectionLabel label="Contenido" style={styles.sectionLabel} />
          <RowAction
            icon="trash"
            label="Limpiar boceto"
            description={
              canClear
                ? 'Borra todos los trazos y figuras. Podrás deshacerlo.'
                : 'El boceto ya está vacío.'
            }
            destructive
            disabled={!canClear || !onRequestClear}
            onPress={requestClear}
            testID="sketch-clear"
            hideDivider
          />
        </View>
      </Sheet>
    </>
  );
}

interface SketchSaveBannerProps {
  message: string | null;
  onRetry: () => void;
  leftInset?: number;
  rightInset?: number;
}

/** Aviso persistente de guardado fallido; no bloquea el dibujo. */
export function SketchSaveBanner({
  message,
  onRetry,
  leftInset = 0,
  rightInset = 0,
}: SketchSaveBannerProps) {
  const theme = useTheme();
  const c = theme.colors;
  const label = 'Sin guardar — tus cambios siguen aquí';
  useAnnounceChange(message ? `${label}. ${message}` : null);
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[
        styles.banner,
        {
          backgroundColor: c.surface,
          borderColor: c.danger,
          marginLeft: Math.max(leftInset, spacing.md),
          marginRight: Math.max(rightInset, spacing.md),
        },
      ]}
    >
      <Text
        accessibilityLabel={`${label}. ${message}`}
        style={[theme.typography.metadata, { color: c.danger, flex: 1, minWidth: 160 }]}
      >
        {label}
      </Text>
      <Button label="Reintentar guardado" onPress={onRetry} testID="sketch-retry" />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget + spacing.sm,
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  headerTitle: { flex: 1, minWidth: 0, gap: spacing.xs },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minWidth: 0 },
  statusText: { flexShrink: 1 },
  sectionLabel: { marginBottom: spacing.xs },
  banner: {
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.note,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
