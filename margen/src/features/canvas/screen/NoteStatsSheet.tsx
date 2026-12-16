import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { radius, spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { canvasEdges, noteLinks, noteStats } from '@/domain/knowledge';
import { deriveSummary } from '@/domain/text';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import {
  formatReadingTime,
  formatToolsNumber,
  pluralize,
} from '@/features/tools/toolsPresentation';

export interface NoteStatsSheetProps {
  visible: boolean;
  note: NoteWithPlacement | null;
  notes: readonly NoteWithPlacement[];
  edges: readonly Edge[];
  onClose: () => void;
}

interface StatItem {
  key: string;
  label: string;
  value: string;
  spoken: string;
}

/** Hoja de estadísticas de una nota: métricas etiquetadas y legibles. */
export function NoteStatsSheet(props: NoteStatsSheetProps) {
  if (!props.visible || !props.note) return null;
  return <NoteStatsSheetInner {...props} note={props.note} />;
}

function NoteStatsSheetInner({
  note, notes, edges, onClose,
}: NoteStatsSheetProps & { note: NoteWithPlacement }) {
  const theme = useTheme();
  const c = theme.colors;
  const stats = useMemo(() => noteStats(note.body), [note.body]);
  const title = useMemo(() => deriveSummary(note.body).title.trim() || 'Nota sin título', [note.body]);
  const tagCount = useMemo(() => noteLinks(note.body).tags.size, [note.body]);
  const connectionCount = useMemo(
    () => canvasEdges(notes, edges).filter((edge) => edge.sourceId === note.id || edge.targetId === note.id).length,
    [edges, note.id, notes],
  );
  const reading = stats.readingMinutes <= 0 ? '0 min' : formatReadingTime(stats.readingMinutes);

  const items = useMemo<StatItem[]>(() => [
    {
      key: 'words',
      label: 'Palabras',
      value: formatToolsNumber(stats.words),
      spoken: pluralize(stats.words, 'palabra', 'palabras'),
    },
    {
      key: 'characters',
      label: 'Caracteres',
      value: formatToolsNumber(stats.characters),
      spoken: pluralize(stats.characters, 'carácter', 'caracteres'),
    },
    {
      key: 'reading',
      label: 'Lectura',
      value: reading,
      spoken: `Tiempo de lectura: ${reading}`,
    },
    {
      key: 'tokens',
      label: 'Tokens',
      value: formatToolsNumber(stats.tokens),
      spoken: `${pluralize(stats.tokens, 'token', 'tokens')} estimados`,
    },
    {
      key: 'connections',
      label: 'Conexiones',
      value: formatToolsNumber(connectionCount),
      spoken: pluralize(connectionCount, 'conexión', 'conexiones'),
    },
    {
      key: 'tags',
      label: 'Etiquetas',
      value: formatToolsNumber(tagCount),
      spoken: pluralize(tagCount, 'etiqueta', 'etiquetas'),
    },
  ], [connectionCount, reading, stats.characters, stats.tokens, stats.words, tagCount]);

  const rows = useMemo(() => [items.slice(0, 2), items.slice(2, 4), items.slice(4, 6)], [items]);

  return (
    <Sheet visible title="Estadísticas de la nota" onClose={onClose} testID="note-stats-sheet">
      <Text
        accessibilityRole="header"
        numberOfLines={3}
        style={[theme.typography.rowLabel, { color: c.text }]}
      >
        {title}
      </Text>
      <View style={[styles.grid, { borderColor: c.divider }]}>
        {rows.map((row, rowIndex) => (
          <View
            key={rowIndex}
            style={[
              styles.row,
              rowIndex < rows.length - 1
                ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.divider }
                : null,
            ]}
          >
            {row.map((item, columnIndex) => (
              <View
                key={item.key}
                accessible
                accessibilityLabel={`${item.label}: ${item.spoken}`}
                style={[
                  styles.cell,
                  columnIndex === 0
                    ? { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.divider }
                    : null,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[theme.typography.noteHeading, { color: c.text }]}
                >
                  {item.value}
                </Text>
                <Text style={[theme.typography.metadata, { color: c.muted }]}>{item.label}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row' },
  cell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
});
