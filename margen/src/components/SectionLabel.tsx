import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '@/design/theme';

export interface SectionLabelProps {
  label?: string;
  children?: React.ReactNode;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

/** Rótulo de sección en mayúsculas pequeñas; encabezado semántico para lector de pantalla. */
export function SectionLabel({ label, children, style, testID }: SectionLabelProps) {
  const theme = useTheme();
  const content = label ?? children;
  if (content === undefined || content === null || content === '') return null;
  return (
    <Text
      accessibilityRole="header"
      testID={testID}
      style={[
        theme.typography.caption,
        styles.label,
        { color: theme.colors.muted },
        style,
      ]}
    >
      {content}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '600',
  },
});
