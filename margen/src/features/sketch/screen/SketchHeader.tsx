import React, { useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import type { IconName } from '@/components/Icon';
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
}: SketchHeaderProps) {
  const theme = useTheme();
  const c = theme.colors;
  const statusLabel = exporting
    ? 'Exportando…'
    : saveState === 'saving'
      ? 'Guardando…'
      : saveState === 'error'
        ? 'Sin guardar'
        : '';
  const statusIsError = !exporting && saveState === 'error';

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

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: topInset + 6,
          paddingLeft: Math.max(leftInset, 8),
          paddingRight: Math.max(rightInset, 8),
        },
      ]}
    >
      <IconButton icon={backIcon} label={backLabel} onPress={onBack} testID="sketch-back" />
      <View style={styles.headerTitle}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[theme.typography.label, { color: c.text }]}
        >
          Boceto
        </Text>
        {statusLabel ? (
          <Text
            style={[
              theme.typography.caption,
              { color: statusIsError ? c.danger : c.muted },
            ]}
            accessibilityLiveRegion="polite"
          >
            {statusLabel}
          </Text>
        ) : null}
      </View>
      <IconButton icon="undo" label="Deshacer" iconSize={20} onPress={onUndo} disabled={!canUndo} testID="sketch-undo" />
      <IconButton icon="redo" label="Rehacer" iconSize={20} onPress={onRedo} disabled={!canRedo} testID="sketch-redo" />
      <IconButton
        icon="share"
        label={exporting ? 'Exportando boceto como PNG' : 'Exportar boceto como PNG'}
        iconSize={20}
        onPress={onExport}
        disabled={exporting}
        testID="sketch-export"
      />
    </View>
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
          marginLeft: Math.max(leftInset, 12),
          marginRight: Math.max(rightInset, 12),
        },
      ]}
    >
      <Text
        accessibilityLabel={`${label}. ${message}`}
        style={[theme.typography.metadata, { color: c.danger, flex: 1, minWidth: 160 }]}
      >
        {label}
      </Text>
      <Button label="Reintentar" onPress={onRetry} testID="sketch-retry" />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 2, paddingBottom: 4 },
  headerTitle: { flex: 1, minWidth: 0, paddingHorizontal: 6 },
  banner: {
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
});
