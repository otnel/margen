import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { iconSizes, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from './Icon';
import { focusRingStyle, useFocusRing } from './interaction';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export interface ChoiceChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Presenta el chip como opción de radio (rol y estado `checked`) en vez de botón. */
  radio?: boolean;
  /** Rol accesible explícito; alternativa a `radio`. */
  role?: 'radio' | 'button';
  /** Descripción que se compone en la etiqueta accesible como `Etiqueta. Descripción`. */
  description?: string;
}

/**
 * Chip de elección de 44/48. La selección se comunica con icono de check y
 * borde/estado accesible, no solo con color.
 */
export function ChoiceChip({
  label,
  selected,
  onPress,
  disabled = false,
  testID,
  style,
  radio = false,
  role,
  description,
}: ChoiceChipProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const borderColor = disabled ? c.disabledIcon : selected ? c.accent : c.controlBorder;
  const backgroundColor = disabled ? c.subtle : selected ? c.accentSoft : c.surface;
  const contentColor = disabled ? c.disabledText : selected ? c.accent : c.text;
  const isRadio = radio || role === 'radio';
  const accessibilityRole = isRadio ? 'radio' : 'button';
  const accessibilityLabel = description ? `${label}. ${description}` : label;
  const accessibilityState = isRadio
    ? { checked: selected, disabled }
    : { selected, disabled };
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={disabled ? undefined : { color: c.divider }}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: minimumTarget,
          minWidth: minimumTarget,
          borderColor,
          backgroundColor: pressed && !disabled ? c.subtle : backgroundColor,
        },
        focusRingStyle(c.accent, focused),
        style,
      ]}
    >
      {selected ? <Icon name="check" size={iconSizes.sm} color={contentColor} strokeWidth={2.2} /> : null}
      <Text style={[theme.typography.label, { color: contentColor, flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
