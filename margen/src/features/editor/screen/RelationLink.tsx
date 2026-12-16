import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { useTheme } from '@/design/theme';
import { radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';

export interface RelationLinkProps {
  onPress: () => void;
  testID?: string;
}

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

/**
 * Enlace discreto al final del contenido para abrir la hoja de conexiones.
 * Mantiene área táctil de 44/48 y una etiqueta accesible estable; el texto
 * puede crecer con Dynamic Type sin recortarse.
 */
export function RelationLink({ onPress, testID = 'editor-relation-link' }: RelationLinkProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Relacionar pensamientos"
      accessibilityHint="Elige una nota de este espacio para conectarla."
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={{ color: c.accentSoft }}
      style={({ pressed }) => [
        styles.link,
        {
          minHeight: minimumTarget,
          backgroundColor: pressed ? c.accentSoft : 'transparent',
        },
        focused ? styles.focusOverflow : null,
        focusRingStyle(c.accent, focused),
      ]}
    >
      <Text style={[theme.typography.rowLabel, styles.label, { color: c.accent }]}>
        Relacionar pensamientos
      </Text>
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Icon name="arrow-right" size={theme.iconSizes.md} color={c.accent} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.sm,
    marginLeft: -spacing.sm,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
  focusOverflow: { overflow: 'visible' },
  label: { flexShrink: 1 },
});
