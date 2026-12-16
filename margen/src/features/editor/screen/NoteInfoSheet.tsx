import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, RowAction } from '@/components/buttons';
import { Sheet } from '@/components/Sheet';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { extractBacklinks, noteLinks, noteStats, type Backlink } from '@/domain/knowledge';
import { loadWorkspaceGraph } from '@/infrastructure/db/repository';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { formatStatCount } from './noteTools';

export interface NoteInfoSheetProps {
  visible: boolean;
  body: string;
  noteId: string;
  workspaceId: string;
  onClose: () => void;
  onOpenNote: (targetNoteId: string) => void;
}

type BacklinkState =
  | { key: string; status: 'ready'; backlinks: Backlink[] }
  | { key: string; status: 'error' };

const EMPTY_BACKLINKS: Backlink[] = [];

/** Estadísticas de la nota y notas del espacio que la enlazan. */
export function NoteInfoSheet({
  visible,
  body,
  noteId,
  workspaceId,
  onClose,
  onOpenNote,
}: NoteInfoSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const activeKey = JSON.stringify([workspaceId, noteId]);

  const stats = useMemo(() => noteStats(body), [body]);
  const links = useMemo(() => noteLinks(body), [body]);
  const statItems = useMemo(() => {
    const minutes = stats.readingMinutes <= 0 ? '0 min' : `${stats.readingMinutes} min`;
    return [
      { label: 'Palabras', value: formatStatCount(stats.words) },
      { label: 'Caracteres', value: formatStatCount(stats.characters) },
      { label: 'Tiempo de lectura', value: minutes },
      { label: 'Tokens estimados', value: formatStatCount(stats.tokens) },
      { label: 'Enlaces internos', value: formatStatCount(links.targets.size) },
      { label: 'Etiquetas', value: formatStatCount(links.tags.size) },
    ];
  }, [stats, links]);

  const [backlinkState, setBacklinkState] = useState<BacklinkState | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    (async () => {
      try {
        const graph = await loadWorkspaceGraph(workspaceId);
        if (!alive) return;
        const list = extractBacklinks(graph.notes).get(noteId) ?? EMPTY_BACKLINKS;
        setBacklinkState({ key: activeKey, status: 'ready', backlinks: list });
      } catch {
        if (!alive) return;
        setBacklinkState({ key: activeKey, status: 'error' });
      }
    })();
    return () => { alive = false; };
  }, [visible, workspaceId, noteId, activeKey, retryToken]);

  const effective = backlinkState?.key === activeKey ? backlinkState : null;
  useAnnounceChange(effective?.status === 'error' ? 'No se pudieron cargar los enlaces entrantes.' : null);

  return (
    <Sheet visible={visible} title="Estadísticas de la nota" onClose={onClose} testID="note-info-sheet">
      <View style={styles.statsGrid}>
        {statItems.map(item => (
          <View
            key={item.label}
            accessible
            accessibilityLabel={`${item.label}: ${item.value}`}
            style={styles.statCell}
          >
            <Text style={[theme.typography.searchTitle, { color: c.text }]}>{item.value}</Text>
            <Text style={[theme.typography.metadata, { color: c.muted }]}>{item.label}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.section, { borderTopColor: c.divider }]}>
        <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>
          Enlaces entrantes
        </Text>
        {!effective ? (
          <Text accessibilityLiveRegion="polite" style={[theme.typography.metadata, { color: c.muted }]}>
            Buscando notas que enlacen a esta…
          </Text>
        ) : effective.status === 'error' ? (
          <View style={styles.feedback}>
            <Text accessibilityLiveRegion="polite" style={[theme.typography.metadata, { color: c.muted }]}>
              No se pudieron cargar los enlaces entrantes.
            </Text>
            <Button
              label="Reintentar"
              variant="ghost"
              onPress={() => { setBacklinkState(null); setRetryToken(value => value + 1); }}
              style={styles.retry}
            />
          </View>
        ) : effective.backlinks.length === 0 ? (
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            Ninguna nota de este espacio enlaza a esta todavía.
          </Text>
        ) : (
          <View>
            {effective.backlinks.map((link, index) => (
              <RowAction
                key={link.noteId}
                icon="backlink"
                label={link.title.trim() || 'Nota sin título'}
                hideDivider={index === effective.backlinks.length - 1}
                onPress={() => onOpenNote(link.noteId)}
              />
            ))}
          </View>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.lg,
  },
  statCell: {
    width: '47%',
  },
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  feedback: {
    gap: spacing.sm,
  },
  retry: {
    alignSelf: 'flex-start',
  },
});
