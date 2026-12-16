import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { SectionLabel } from './SectionLabel';

export interface StatTileProps {
  label: string;
  value: string | number;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Tile editorial de estadística: etiqueta, valor y pista opcional con lectura agrupada. */
export function StatTile({ label, value, hint, style, testID }: StatTileProps) {
  const theme = useTheme();
  const c = theme.colors;
  const textValue = String(value);
  const accessibleLabel = `${label}: ${textValue}${hint ? `. ${hint}` : ''}`;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibleLabel}
      style={[
        styles.tile,
        { backgroundColor: c.noteSurface, borderColor: c.noteHairline },
        style,
      ]}
    >
      <SectionLabel label={label} />
      <Text style={[theme.typography.sheetTitle, { color: c.text }]}>{textValue}</Text>
      {hint ? <Text style={[theme.typography.metadata, { color: c.muted }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control,
    padding: spacing.md,
    gap: spacing.xs,
  },
});
