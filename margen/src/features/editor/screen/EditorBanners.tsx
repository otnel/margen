import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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

const NARROW_BREAKPOINT = 360;
const LARGE_TEXT_SCALE = 1.5;

/** Errores persistentes y accionables del guardado y de acciones de medios. */
export function EditorBanners({ saveError, actionError, onRetry, onDismissAction }: EditorBannersProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { width, fontScale } = useWindowDimensions();
  // En 320 dp o con texto muy ampliado el texto y la acción se apilan para que
  // la etiqueta del botón nunca comprima el mensaje ni desborde la fila.
  const stacked = (width > 0 && width < NARROW_BREAKPOINT) || fontScale >= LARGE_TEXT_SCALE;

  useAnnounceChange(saveError ? `No se guardó. ${saveError} Tu texto sigue en el editor.` : null);
  useAnnounceChange(actionError);
  return (
    <>
      {saveError ? (
        <View
          style={[styles.banner, stacked ? styles.bannerStacked : null, { borderColor: c.danger, backgroundColor: c.surface }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
        >
          <View style={[styles.bannerText, stacked ? styles.bannerTextStacked : null]}>
            <Text style={[theme.typography.label, { color: c.danger }]}>No se guardó</Text>
            <Text style={[theme.typography.metadata, { color: c.text, marginTop: spacing.xs }]}>
              {saveError} Tu texto sigue en el editor.
            </Text>
          </View>
          <Button
            label="Reintentar"
            onPress={onRetry}
            style={stacked ? styles.stackedAction : undefined}
            testID="editor-retry-save"
          />
        </View>
      ) : null}
      {actionError ? (
        <View
          style={[styles.banner, stacked ? styles.bannerStacked : null, { borderColor: c.danger, backgroundColor: c.surface }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
        >
          <Text
            style={[
              theme.typography.metadata,
              { color: c.danger, flex: 1, minWidth: 0 },
              stacked ? styles.bannerTextStacked : null,
            ]}
          >
            {actionError}
          </Text>
          <Button
            label="Cerrar"
            variant="ghost"
            onPress={onDismissAction}
            style={stacked ? styles.stackedAction : undefined}
            testID="editor-dismiss-action"
          />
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
  bannerStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  bannerText: {
    flex: 1,
    minWidth: 0,
  },
  bannerTextStacked: {
    flex: 0,
    width: '100%',
  },
  stackedAction: {
    alignSelf: 'stretch',
  },
});
