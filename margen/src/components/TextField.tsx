import React from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/design/theme';

interface TextFieldProps extends TextInputProps {
  label?: string;
  error?: string | null;
  helper?: string | null;
}

export function TextField({ label, error, helper, style, ...rest }: TextFieldProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={[theme.typography.metadata, { color: c.muted }]}>{label}</Text> : null}
      <TextInput
        accessibilityLabel={label ?? rest.accessibilityLabel ?? rest.placeholder}
        placeholderTextColor={c.muted}
        style={[
          theme.typography.noteBody,
          styles.input,
          { color: c.text, backgroundColor: c.surface, borderColor: error ? c.danger : c.controlBorder },
          style,
        ]}
        {...rest}
      />
      {error ? <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}
      {!error && helper ? <Text style={[theme.typography.metadata, { color: c.muted }]}>{helper}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 46, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
