import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/buttons';
import { useTheme } from '@/design/theme';

export interface EditorBannersProps {
  saveError: string | null;
  actionError: string | null;
  onRetry: () => void;
  onDismissAction: () => void;
}

/** Errores persistentes y accionables del guardado y de acciones de medios. */
export function EditorBanners({ saveError, actionError, onRetry, onDismissAction }: EditorBannersProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <>
      {saveError ? (
        <View style={[styles.banner, { borderColor: c.danger, backgroundColor: c.surface }]} accessibilityLiveRegion="assertive">
          <View style={{ flex: 1 }}>
            <Text style={[theme.typography.label, { color: c.danger }]}>No se pudo guardar</Text>
            <Text style={[theme.typography.metadata, { color: c.text, marginTop: 2 }]}>{saveError} Tu texto sigue en el editor.</Text>
          </View>
          <Button label="Reintentar" onPress={onRetry} />
        </View>
      ) : null}
      {actionError ? (
        <View style={[styles.banner, { borderColor: c.danger, backgroundColor: c.surface }]} accessibilityLiveRegion="assertive">
          <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>{actionError}</Text>
          <Button label="Cerrar" variant="ghost" onPress={onDismissAction} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 8,
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
  },
});
