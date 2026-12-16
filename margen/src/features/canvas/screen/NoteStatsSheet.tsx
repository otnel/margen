import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SectionLabel } from '@/components/SectionLabel';
import { Sheet } from '@/components/Sheet';
import { StatTile } from '@/components/StatTile';
import { spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { canvasEdges, noteLinks, noteStats } from '@/domain/knowledge';
import { deriveSummary } from '@/domain/text';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import {
  formatReadingTime,
  formatToolsNumber,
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
    },
    {
      key: 'characters',
      label: 'Caracteres',
      value: formatToolsNumber(stats.characters),
    },
    {
      key: 'reading',
      label: 'Lectura',
      value: reading,
    },
    {
      key: 'tokens',
      label: 'Tokens',
      value: formatToolsNumber(stats.tokens),
    },
    {
      key: 'connections',
      label: 'Conexiones',
      value: formatToolsNumber(connectionCount),
    },
    {
      key: 'tags',
      label: 'Etiquetas',
      value: formatToolsNumber(tagCount),
    },
  ], [connectionCount, reading, stats.characters, stats.tokens, stats.words, tagCount]);

  return (
    <Sheet visible title="Estadísticas de la nota" onClose={onClose} testID="note-stats-sheet">
      <Text
        accessibilityRole="header"
        numberOfLines={3}
        style={[theme.typography.searchTitle, { color: c.text }]}
      >
        {title}
      </Text>
      <View>
        <SectionLabel label="Métricas" style={styles.sectionLabel} />
        <View style={styles.grid}>
          {items.map((item) => (
            <StatTile key={item.key} label={item.label} value={item.value} style={styles.tile} />
          ))}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sectionLabel: { marginBottom: spacing.sm },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.md,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
  },
});
