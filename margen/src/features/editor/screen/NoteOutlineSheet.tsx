import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { useTheme } from '@/design/theme';
import type { OutlineHeading } from '@/domain/knowledge';

export interface NoteOutlineSheetProps {
  visible: boolean;
  headings: readonly OutlineHeading[];
  onClose: () => void;
}

/** Esquema de la nota: encabezados en orden con sangría según su nivel. */
export function NoteOutlineSheet({ visible, headings, onClose }: NoteOutlineSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Sheet visible={visible} title="Esquema de la nota" onClose={onClose} testID="note-outline-sheet">
      {headings.length === 0 ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>
          Esta nota no tiene encabezados.
        </Text>
      ) : (
        <View>
          {headings.map((heading, index) => (
            <View
              key={`${heading.offset}-${index}`}
              style={[
                styles.row,
                {
                  paddingLeft: Math.min(Math.max(heading.level - 1, 0), 5) * 12,
                  borderBottomColor: c.divider,
                  borderBottomWidth: index === headings.length - 1 ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Text
                accessibilityLabel={`Nivel ${heading.level}: ${heading.text}`}
                style={[
                  heading.level === 1 ? theme.typography.rowLabel : theme.typography.label,
                  { color: c.text },
                ]}
              >
                {heading.text}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 36,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingRight: 4,
  },
});
