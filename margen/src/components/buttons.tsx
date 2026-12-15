import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { controlPressedOpacity, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon, type IconName } from './Icon';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  variant?: 'plain' | 'outlined' | 'filled' | 'accent';
  size?: number;
  iconSize?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  onLongPress?: () => void;
}

export function IconButton({
  icon, label, onPress, color, variant = 'plain', size = 44, iconSize = 22, disabled, style, testID, onLongPress,
}: IconButtonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const fg = color ?? (variant === 'accent' ? c.onAccent : c.text);
  const bg = variant === 'accent' ? c.accent : variant === 'filled' ? c.subtle : variant === 'outlined' ? c.surface : 'transparent';
  const border = variant === 'outlined' ? c.controlBorder : 'transparent';
  const target = Math.max(size, minimumTarget);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      style={({ pressed }) => [
        styles.iconButton,
        { width: target, height: target, borderRadius: target / 2, backgroundColor: pressed && variant !== 'accent' && !color ? c.subtle : bg, borderColor: border, borderWidth: variant === 'outlined' ? 1 : 0 },
        pressed && !disabled && (variant === 'accent' || !!color) && { opacity: controlPressedOpacity },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Icon name={icon} size={iconSize} color={fg} />
    </Pressable>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({ label, onPress, icon, variant = 'secondary', disabled, loading, style, testID }: ButtonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const isPrimary = variant === 'primary';
  const isGhost = variant === 'ghost';
  const isDanger = variant === 'danger';
  const fg = isPrimary ? c.onAccent : isDanger ? c.danger : isGhost ? c.accent : c.text;
  const bg = isPrimary ? c.accent : isGhost ? 'transparent' : c.surface;
  const border = isPrimary || isGhost ? 'transparent' : isDanger ? c.danger : c.controlBorder;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed && !isPrimary ? c.subtle : bg, borderColor: border, minHeight: minimumTarget },
        pressed && isPrimary && { opacity: controlPressedOpacity },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text style={[theme.typography.label, { color: fg, flexShrink: 1, textAlign: 'center' }]}>{loading ? 'Procesando…' : label}</Text>
    </Pressable>
  );
}

interface RowActionProps {
  icon?: IconName;
  label: string;
  description?: string;
  onPress: () => void;
  destructive?: boolean;
  trailing?: React.ReactNode;
  testID?: string;
  disabled?: boolean;
}

/** Fila de acción grande y accesible para menús y listas. */
export function RowAction({ icon, label, description, onPress, destructive, trailing, testID, disabled }: RowActionProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      style={({ pressed }) => [
        styles.rowAction,
        { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : 'transparent' },
        disabled && styles.disabled,
      ]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={20} color={destructive ? c.danger : c.text} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[theme.typography.label, { color: destructive ? c.danger : c.text, fontSize: 15 }]}>{label}</Text>
        {description ? <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}>{description}</Text> : null}
      </View>
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconButton: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, borderWidth: 1,
  },
  disabled: { opacity: 0.45 },
  rowAction: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
});
