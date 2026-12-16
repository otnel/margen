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
  variant?: 'plain' | 'outlined' | 'filled' | 'accent' | 'canvas';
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
  const isAccent = variant === 'accent';
  const isCanvas = variant === 'canvas';
  const fg = disabled ? c.disabledIcon : (color ?? (isAccent ? c.onAccent : c.text));
  const bg = disabled
    ? (isAccent || variant === 'filled' ? c.subtle : isCanvas ? c.surface : 'transparent')
    : isAccent ? c.accent
      : variant === 'filled' ? c.subtle
        : isCanvas ? c.surface
          : variant === 'outlined' ? c.surface : 'transparent';
  const border = disabled
    ? (variant === 'outlined' || isCanvas ? c.divider : 'transparent')
    : variant === 'outlined' || isCanvas ? c.divider : 'transparent';
  const borderWidth = variant === 'outlined' ? 1 : isCanvas ? StyleSheet.hairlineWidth : 0;
  const target = Math.max(size, minimumTarget);
  const accentRipple = theme.scheme === 'dark' ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.24)';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      android_ripple={disabled ? undefined : { color: isAccent ? accentRipple : c.divider, borderless: true }}
      style={({ pressed }) => [
        styles.iconButton,
        {
          width: target,
          height: target,
          borderRadius: target / 2,
          backgroundColor: pressed && !isAccent && !color && !disabled ? c.subtle : bg,
          borderColor: border,
          borderWidth,
        },
        pressed && !disabled && (isAccent || !!color) && { opacity: controlPressedOpacity },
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
  const isDisabled = !!disabled;
  const inactive = isDisabled || !!loading;
  const fg = isDisabled ? c.disabledText : isPrimary ? c.onAccent : isDanger ? c.danger : isGhost ? c.accent : c.text;
  const bg = isDisabled
    ? (isGhost ? 'transparent' : isPrimary ? c.subtle : c.surface)
    : isPrimary ? c.accent : isGhost ? 'transparent' : c.surface;
  const border = isDisabled
    ? (isPrimary || isGhost ? 'transparent' : c.divider)
    : isPrimary || isGhost ? 'transparent' : isDanger ? c.danger : c.controlBorder;
  const accentRipple = theme.scheme === 'dark' ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.24)';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      android_ripple={inactive ? undefined : { color: isPrimary ? accentRipple : c.subtle }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed && !isPrimary ? c.subtle : bg, borderColor: border, minHeight: minimumTarget },
        pressed && isPrimary && !inactive && { opacity: controlPressedOpacity },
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
  /** Oculta la línea inferior (útil en el último elemento de un menú). */
  hideDivider?: boolean;
}

/** Fila de acción grande y accesible para menús y listas. */
export function RowAction({ icon, label, description, onPress, destructive, trailing, testID, disabled, hideDivider }: RowActionProps) {
  const theme = useTheme();
  const c = theme.colors;
  const iconColor = disabled ? c.disabledIcon : destructive ? c.danger : c.text;
  const labelColor = disabled ? c.disabledText : destructive ? c.danger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      android_ripple={disabled ? undefined : { color: c.subtle }}
      style={({ pressed }) => [
        styles.rowAction,
        {
          borderBottomColor: hideDivider ? 'transparent' : c.divider,
          backgroundColor: pressed && !disabled ? c.subtle : 'transparent',
        },
      ]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={20} color={iconColor} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[theme.typography.rowLabel, { color: labelColor }]}>{label}</Text>
        {description ? <Text style={[theme.typography.metadata, { color: disabled ? c.disabledText : c.muted, marginTop: 2 }]}>{description}</Text> : null}
      </View>
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconButton: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, borderWidth: 1, overflow: 'hidden',
  },
  rowAction: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
});
