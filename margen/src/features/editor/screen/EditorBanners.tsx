import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/buttons';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useAnnounceChange } from '@/hooks/useAnnounce';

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
  useAnnounceChange(saveError ? `${saveError} Tu texto sigue en el editor.` : null);
  useAnnounceChange(actionError);
  return (
    <>
      {saveError ? (
        <View
          style={[styles.banner, { borderColor: c.danger, backgroundColor: c.surface }]}
          accessibilityLiveRegion="assertive"
        >
          <View style={{ flex: 1 }}>
            <Text style={[theme.typography.label, { color: c.danger }]}>No se guardó</Text>
            <Text style={[theme.typography.metadata, { color: c.text, marginTop: spacing.xs }]}>
              {saveError} Tu texto sigue en el editor.
            </Text>
          </View>
          <Button label="Reintentar" onPress={onRetry} />
        </View>
      ) : null}
      {actionError ? (
        <View
          style={[styles.banner, { borderColor: c.danger, backgroundColor: c.surface }]}
          accessibilityLiveRegion="assertive"
        >
          <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>{actionError}</Text>
          <Button label="Cerrar" variant="ghost" onPress={onDismissAction} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
