import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { focusRingStyle } from './interaction';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

interface TextFieldProps extends TextInputProps {
  label?: string;
  error?: string | null;
  helper?: string | null;
}

export function TextField({
  label,
  error,
  helper,
  style,
  onFocus,
  onBlur,
  editable = true,
  multiline,
  ...rest
}: TextFieldProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [focused, setFocused] = useState(false);
  const disabled = editable === false;
  const borderColor = disabled ? c.divider : error ? c.danger : focused ? c.accent : c.controlBorder;

  return (
    <View style={styles.field}>
      {label ? (
        <Text style={[theme.typography.label, { color: disabled ? c.disabledText : c.muted }]}>
          {label}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel={label ?? rest.accessibilityLabel ?? rest.placeholder}
        placeholderTextColor={disabled ? c.disabledText : c.muted}
        editable={editable}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          theme.typography.inputBody,
          styles.input,
          multiline ? styles.multiline : null,
          {
            color: disabled ? c.disabledText : c.text,
            backgroundColor: disabled ? c.subtle : c.surface,
            borderColor,
            minHeight: minimumTarget,
          },
          focusRingStyle(error ? c.danger : c.accent, focused && !disabled),
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {!error && helper ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>{helper}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  multiline: { textAlignVertical: 'top', minHeight: 96 },
});
