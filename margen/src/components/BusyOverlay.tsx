import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radius, spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useAnnounceChange } from '@/hooks/useAnnounce';

export interface BusyOverlayProps {
  /** Texto de la operación en curso; si está vacío no se muestra nada. */
  busyLabel: string | null | undefined;
  /**
   * Contenido opcional de la pantalla. Si se pasa, mientras `busyLabel` exista
   * se oculta del árbol accesible (Android `no-hide-descendants`) y del toque.
   */
  children?: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  cardStyle?: StyleProp<ViewStyle>;
  scopeStyle?: StyleProp<ViewStyle>;
}

/**
 * Velo de trabajo en curso con semántica de progreso (`progressbar`), anuncio
 * en iOS/Android y foco modal. No usa opacidad global sobre texto.
 */
export function BusyOverlay({
  busyLabel,
  children,
  testID,
  style,
  cardStyle,
  scopeStyle,
}: BusyOverlayProps) {
  const theme = useTheme();
  const c = theme.colors;
  const label = busyLabel && busyLabel.trim() ? busyLabel : null;
  useAnnounceChange(label);

  const overlay = label ? (
    <View
      testID={testID}
      pointerEvents="auto"
      accessibilityViewIsModal
      importantForAccessibility="yes"
      style={[styles.overlay, { backgroundColor: c.backdrop }, style]}
    >
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        accessibilityLiveRegion="polite"
        style={[
          styles.card,
          { backgroundColor: c.surface, borderColor: c.controlBorder },
          cardStyle,
        ]}
      >
        <ActivityIndicator color={c.muted} accessible={false} importantForAccessibility="no" />
        <Text
          style={[
            theme.typography.label,
            { color: c.text, marginTop: spacing.sm, textAlign: 'center' },
          ]}
        >
          {label}
        </Text>
      </View>
    </View>
  ) : null;

  if (children === undefined) return overlay;

  const busy = label !== null;
  return (
    <View style={[styles.scope, scopeStyle]}>
      <View
        style={styles.scopeFill}
        accessibilityElementsHidden={busy}
        importantForAccessibility={busy ? 'no-hide-descendants' : 'auto'}
        pointerEvents={busy ? 'none' : 'auto'}
      >
        {children}
      </View>
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  scope: { flex: 1 },
  scopeFill: { flex: 1 },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 50,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    minWidth: 200,
    maxWidth: '100%',
  },
});
