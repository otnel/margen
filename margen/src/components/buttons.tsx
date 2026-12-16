import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  controlPressedOpacity,
  iconSizes,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon, type IconName } from './Icon';
import { focusRingStyle, useFocusRing, withAlpha } from './interaction';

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
  icon,
  label,
  onPress,
  color,
  variant = 'plain',
  size = touchTarget,
  iconSize = iconSizes.xl,
  disabled,
  style,
  testID,
  onLongPress,
}: IconButtonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const isAccent = variant === 'accent';
  const isCanvas = variant === 'canvas';
  const isFilled = variant === 'filled';
  const isOutlined = variant === 'outlined';
  const fg = disabled ? c.disabledIcon : (color ?? (isAccent ? c.onAccent : c.text));
  const bg = disabled
    ? (isAccent || isFilled ? c.subtle : isCanvas || isOutlined ? c.surface : 'transparent')
    : isAccent ? c.accent
      : isFilled ? c.subtle
        : isCanvas || isOutlined ? c.surface : 'transparent';
  const border = disabled
    ? (isOutlined || isCanvas ? c.divider : 'transparent')
    : isOutlined ? c.controlBorder : isCanvas ? c.divider : 'transparent';
  const borderWidth = isOutlined ? 1 : isCanvas ? StyleSheet.hairlineWidth : 0;
  const target = Math.max(size, minimumTarget);
  const accentRipple = withAlpha(c.onAccent, theme.scheme === 'dark' ? 0.16 : 0.28);
  const rippleColor = isAccent ? accentRipple : c.divider;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={disabled ? undefined : { color: rippleColor, borderless: variant === 'plain' && !color }}
      style={({ pressed }) => {
        const active = pressed && !disabled;
        const hasCustomColor = !!color;
        const pressedBg = isAccent
          ? bg
          : isFilled
            ? c.divider
            : isCanvas || isOutlined || variant === 'plain'
              ? c.subtle
              : bg;
        return [
          styles.iconButton,
          {
            width: target,
            height: target,
            borderRadius: target / 2,
            backgroundColor: bg,
            borderColor: border,
            borderWidth,
          },
          style,
          // El feedback de pulsado va después de `style` para que un
          // backgroundColor del llamador no lo anule (p. ej. barra superior).
          active
            ? {
              backgroundColor: hasCustomColor ? bg : pressedBg,
              transform: [{ scale: 0.96 }],
            }
            : null,
          active && (isAccent || hasCustomColor) ? { opacity: controlPressedOpacity } : null,
          focused ? styles.focusOverflow : null,
          focusRingStyle(c.accent, focused),
        ];
      }}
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
  const { focused, onFocus, onBlur } = useFocusRing();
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
  const accentRipple = withAlpha(c.onAccent, theme.scheme === 'dark' ? 0.16 : 0.28);
  const dangerRipple = withAlpha(c.danger, theme.scheme === 'dark' ? 0.22 : 0.14);
  const rippleColor = isPrimary ? accentRipple : isDanger ? dangerRipple : c.divider;
  const labelText = loading ? 'Procesando…' : label;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={inactive ? undefined : { color: rippleColor }}
      style={({ pressed }) => {
        const active = pressed && !inactive;
        return [
          styles.button,
          {
            backgroundColor: bg,
            borderColor: border,
            minHeight: minimumTarget,
          },
          style,
          active
            ? {
              backgroundColor: active && !isPrimary ? c.subtle : bg,
              borderColor: active && !isPrimary && !isDanger && !isGhost ? c.text : border,
              transform: [{ scale: 0.98 }],
            }
            : null,
          active && isPrimary ? { opacity: controlPressedOpacity } : null,
          focused ? styles.focusOverflow : null,
          focusRingStyle(c.accent, focused),
        ];
      }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Icon name={icon} size={iconSizes.md} color={fg} />
      ) : null}
      <Text style={[theme.typography.label, { color: fg, flexShrink: 1, textAlign: 'center' }]}>
        {labelText}
      </Text>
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
  const { focused, onFocus, onBlur } = useFocusRing();
  const iconColor = disabled ? c.disabledIcon : destructive ? c.danger : c.text;
  const labelColor = disabled ? c.disabledText : destructive ? c.danger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={disabled ? undefined : { color: c.divider }}
      style={({ pressed }) => [
        styles.rowAction,
        {
          borderBottomColor: hideDivider ? 'transparent' : c.divider,
          backgroundColor: pressed && !disabled ? c.subtle : 'transparent',
        },
        focusRingStyle(c.accent, focused, -2),
      ]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={iconSizes.lg} color={iconColor} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={[theme.typography.rowLabel, { color: labelColor }]}>{label}</Text>
        {description ? (
          <Text style={[theme.typography.metadata, { color: disabled ? c.disabledText : c.muted, marginTop: 2 }]}>
            {description}
          </Text>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconButton: { alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' },
  // El anillo de foco se dibuja fuera de la caja (outline); deja de recortarse al enfocar.
  focusOverflow: { overflow: 'visible' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.control,
    borderWidth: 1,
    overflow: 'hidden',
  },
  rowAction: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: iconSizes.xxl, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
});
