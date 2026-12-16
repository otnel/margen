import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/buttons';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useAnnounceChange } from '@/hooks/useAnnounce';

export interface EditorLoadingProps {
  loadError: string | null;
  onBack: () => void;
  /** Reintenta la carga de la nota; si se omite, la salida es la acción primaria. */
  onRetry?: () => void;
}

/** Estado inicial del editor: carga o error recuperable sin tocar el contenido. */
export function EditorLoading({ loadError, onBack, onRetry }: EditorLoadingProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  useAnnounceChange(loadError ? `No se pudo abrir la nota. ${loadError}` : null);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: c.canvas,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {loadError ? (
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.column}>
            <Text
              accessibilityRole="header"
              style={[theme.typography.sheetTitle, { color: c.text, textAlign: 'center', marginBottom: spacing.sm }]}
            >
              No se pudo abrir la nota
            </Text>
            <Text
              style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: spacing.lg }]}
            >
              {loadError}
            </Text>
            <View style={styles.actions}>
              {onRetry ? (
                <Button label="Reintentar" variant="primary" onPress={onRetry} testID="editor-loading-retry" />
              ) : null}
              <Button
                label="Volver al lienzo"
                variant={onRetry ? 'secondary' : 'primary'}
                onPress={onBack}
                testID="editor-loading-back"
              />
            </View>
          </View>
        </ScrollView>
      ) : (
        <View
          style={styles.center}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Abriendo nota"
          accessibilityLiveRegion="polite"
        >
          <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <ActivityIndicator color={c.muted} />
          </View>
          <Text
            style={[theme.typography.label, { color: c.muted, marginTop: spacing.md }]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            Abriendo nota…
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  column: { width: '100%', maxWidth: 360, alignItems: 'stretch' },
  actions: { gap: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
});
