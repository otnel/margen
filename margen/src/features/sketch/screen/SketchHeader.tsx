import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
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
}: SketchHeaderProps) {
  const theme = useTheme();
  const c = theme.colors;
  const statusLabel = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'Sin guardar' : '';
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
      <IconButton icon="chevron-down" label="Volver a la nota" onPress={onBack} testID="sketch-back" />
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
            style={[theme.typography.caption, { color: saveState === 'error' ? c.danger : c.muted }]}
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
}

/** Aviso persistente de guardado fallido; no bloquea el dibujo. */
export function SketchSaveBanner({ message, onRetry }: SketchSaveBannerProps) {
  const theme = useTheme();
  const c = theme.colors;
  if (!message) return null;
  const label = 'Sin guardar — tus cambios siguen aquí';
  return (
    <View
      accessibilityLiveRegion="assertive"
      style={[styles.banner, { backgroundColor: c.surface, borderColor: c.danger }]}
    >
      <Text
        accessibilityLabel={message ? `${label}. ${message}` : label}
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
    marginHorizontal: 12,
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
