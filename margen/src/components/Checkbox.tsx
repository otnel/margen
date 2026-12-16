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
import { Icon } from './Icon';
import { focusRingStyle, useFocusRing } from './interaction';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
  disabled?: boolean;
  /** Oculta el texto visible; `label` sigue siendo el nombre accesible (útil en filas con su propio título). */
  hideLabel?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Casilla compartida: caja de 22×22 con radio 6 dentro de un objetivo
 * táctil de 44/48. El rol, estado y etiqueta viven en el componente.
 */
export function Checkbox({ checked, onToggle, label, disabled = false, hideLabel = false, testID, style }: CheckboxProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const boxBorder = disabled ? c.disabledIcon : checked ? c.accent : c.controlBorder;
  const boxBackground = checked ? (disabled ? c.subtle : c.accent) : c.surface;
  const checkColor = disabled ? c.disabledText : c.onAccent;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onToggle}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={disabled ? undefined : { color: c.divider, borderless: false }}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: minimumTarget,
          minWidth: minimumTarget,
          justifyContent: hideLabel ? 'center' : 'flex-start',
          paddingRight: hideLabel ? 0 : spacing.md,
        },
        pressed && !disabled ? { backgroundColor: c.subtle } : null,
        focusRingStyle(c.accent, focused),
        style,
      ]}
    >
      <View style={[styles.box, { borderColor: boxBorder, backgroundColor: boxBackground }]}>
        {checked ? <Icon name="check" size={14} color={checkColor} strokeWidth={2.4} /> : null}
      </View>
      {hideLabel ? null : (
        <Text
          style={[theme.typography.label, { color: disabled ? c.disabledText : c.text, flexShrink: 1 }]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.control,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
