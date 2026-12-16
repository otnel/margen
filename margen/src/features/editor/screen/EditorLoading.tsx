import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/design/theme';
import { layout, radius, spacing } from '@/design/tokens';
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
            <View
              style={[styles.card, { borderColor: c.noteHairline, backgroundColor: c.surface }]}
            >
              <View
                style={styles.icon}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
              >
                <Icon name="warning" size={theme.iconSizes.xxl} color={c.danger} />
              </View>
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
              style={[theme.typography.metadata, { color: c.muted, marginTop: spacing.md, textAlign: 'center' }]}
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
  column: { width: '100%', maxWidth: layout.sheetMaxWidth, alignItems: 'stretch' },
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    padding: spacing.xl,
    alignItems: 'stretch',
  },
  icon: { alignSelf: 'center', marginBottom: spacing.md },
  actions: { gap: spacing.sm, marginTop: spacing.xl },
  center: {
    width: '100%',
    maxWidth: layout.sheetMaxWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
