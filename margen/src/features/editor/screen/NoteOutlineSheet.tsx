import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import type { OutlineHeading } from '@/domain/knowledge';

export interface NoteOutlineSheetProps {
  visible: boolean;
  headings: readonly OutlineHeading[];
  onClose: () => void;
  /** Se llama cuando la hoja termina su salida para encadenar la siguiente. */
  onSheetHidden?: () => void;
}

const MAX_INDENT_STEPS = 5;
const INDENT_STEP = spacing.lg;

function indentForLevel(level: number): number {
  return Math.min(Math.max(level - 1, 0), MAX_INDENT_STEPS) * INDENT_STEP;
}

/** Esquema de la nota: encabezados en orden con sangría y peso según su nivel. */
export function NoteOutlineSheet({ visible, headings, onClose, onSheetHidden }: NoteOutlineSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Sheet visible={visible} title="Esquema de la nota" onClose={onClose} onHidden={onSheetHidden} testID="note-outline-sheet">
      {headings.length === 0 ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[theme.typography.metadata, styles.empty, { color: c.muted }]}
        >
          Aún no hay encabezados en esta nota. Empieza una línea con # para crear el primero.
        </Text>
      ) : (
        <View>
          {headings.map((heading, index) => (
            <View
              key={`${heading.offset}-${index}`}
              style={[
                styles.row,
                {
                  paddingLeft: indentForLevel(heading.level),
                  borderBottomColor: c.divider,
                  borderBottomWidth: index === headings.length - 1 ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Text
                accessibilityRole="header"
                accessibilityLabel={`Nivel ${heading.level}: ${heading.text}`}
                style={[
                  heading.level === 1
                    ? theme.typography.rowLabel
                    : heading.level === 2
                      ? theme.typography.label
                      : theme.typography.metadata,
                  { color: heading.level <= 2 ? c.text : c.muted },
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
  empty: {
    paddingVertical: spacing.lg,
  },
  row: {
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingRight: spacing.xs,
  },
});
