import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { focusRingStyle, useFocusRing } from './interaction';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export interface RadioRowProps {
  selected: boolean;
  label: string;
  description?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Contenido opcional a la derecha (conteo, icono, campo). */
  trailing?: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Fila de opción única con punto de radio, etiqueta y descripción opcional. */
export function RadioRow({
  selected,
  label,
  description,
  onPress,
  disabled = false,
  trailing,
  testID,
  style,
}: RadioRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const dotBorder = disabled ? c.disabledIcon : selected ? c.accent : c.controlBorder;
  const dotFill = disabled ? c.disabledIcon : c.accent;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ selected, checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={disabled ? undefined : { color: c.divider }}
      style={({ pressed }) => [
        styles.row,
        { minHeight: minimumTarget },
        pressed && !disabled ? { backgroundColor: c.subtle } : null,
        focusRingStyle(c.accent, focused, -2),
        style,
      ]}
    >
      <View style={[styles.dot, { borderColor: dotBorder }]}>
        {selected ? <View style={[styles.dotInner, { backgroundColor: dotFill }]} /> : null}
      </View>
      <View style={styles.text}>
        <Text style={[theme.typography.rowLabel, { color: disabled ? c.disabledText : c.text }]}>
          {label}
        </Text>
        {description ? (
          <Text
            style={[
              theme.typography.metadata,
              { color: disabled ? c.disabledText : c.muted, marginTop: 2 },
            ]}
          >
            {description}
          </Text>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.control,
  },
  dot: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotInner: { width: 10, height: 10, borderRadius: radius.full },
  text: { flex: 1, minWidth: 0 },
});
