import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/buttons';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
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
  useAnnounceChange(loadError ? `No se pudo abrir la nota. ${loadError}` : 'Abriendo nota');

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
            <View style={[styles.rule, { backgroundColor: c.accent }]} />
            <Text
              accessibilityRole="header"
              style={[theme.typography.noteHeading, { color: c.text, textAlign: 'center' }]}
            >
              No se pudo abrir la nota
            </Text>
            <Text
              selectable
              style={[
                theme.typography.noteBody,
                { color: c.muted, textAlign: 'center', marginTop: spacing.sm },
              ]}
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
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={styles.center}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Abriendo nota"
            accessibilityState={{ busy: true }}
            accessibilityLiveRegion="polite"
          >
            <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <ActivityIndicator color={c.muted} />
            </View>
            <Text
              style={[theme.typography.label, { color: c.muted, marginTop: spacing.md, textAlign: 'center' }]}
              importantForAccessibility="no"
              accessibilityElementsHidden
            >
              Abriendo nota…
            </Text>
          </View>
        </ScrollView>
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
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.section,
  },
  column: { width: '100%', maxWidth: 360, alignItems: 'stretch' },
  rule: {
    alignSelf: 'center',
    width: spacing.xl,
    height: 2,
    borderRadius: radius.full,
    marginBottom: spacing.lg,
  },
  actions: { gap: spacing.sm, marginTop: spacing.xl },
  center: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
