import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import * as haptics from '@/design/haptics';
import type { CanvasEdge } from '@/domain/knowledge';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { useDialog } from '@/components/Dialog';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { describeEdge } from '@/domain/graph';
import { truncate } from '@/domain/text';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { removeEdge } from '@/infrastructure/db/repository';
import {
  buildOutlineEntries,
  buildTitleMap,
  edgeRefreshErrorMessage,
  edgeRemovalConfirmMessage,
  edgeRemovalErrorMessage,
  formatConnectionCount,
  nextPagedCount,
  noteRowAccessibilityLabel,
  OUTLINE_EDGE_PAGE_SIZE,
  OUTLINE_PAGE_SIZE,
  sortNotesByTitle,
} from './outlinePresentation';

interface OutlineSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaceId: string;
  notes: NoteWithPlacement[];
  edges: CanvasEdge[];
  selected: Set<string>;
  onToggleSelect: (id: string) => void;
  onOpen: (note: NoteWithPlacement) => void;
  onChanged: () => void | Promise<void>;
  /** Centra la nota en el lienzo sin abrir el editor. */
  onLocate?: (note: NoteWithPlacement) => void;
}

/** Lista accesible de notas y relaciones con acciones equivalentes al mapa. */
export function OutlineSheet(props: OutlineSheetProps) {
  const { visible, workspaceId } = props;
  if (!visible) return null;
  // Cambiar de espacio reinicia la paginación visible.
  return <OutlineSheetInner key={workspaceId} {...props} />;
}

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

function OutlineSheetInner({ onClose, workspaceId, notes, edges, selected, onToggleSelect, onOpen, onChanged, onLocate }: OutlineSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { confirm } = useDialog();
  const [noteLimit, setNoteLimit] = useState(OUTLINE_PAGE_SIZE);
  const [edgeLimit, setEdgeLimit] = useState(OUTLINE_EDGE_PAGE_SIZE);

  const entries = useMemo(() => buildOutlineEntries(notes, edges), [notes, edges]);
  const titles = useMemo(() => buildTitleMap(entries), [entries]);
  const sorted = useMemo(() => sortNotesByTitle(notes, entries), [notes, entries]);
  const byId = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const visibleNotes = sorted.slice(0, noteLimit);
  const visibleEdges = edges.slice(0, edgeLimit);
  const remainingNotes = sorted.length - visibleNotes.length;
  const remainingEdges = edges.length - visibleEdges.length;

  const countAnnouncement =
    remainingNotes > 0 || remainingEdges > 0
      ? `Mostrando ${visibleNotes.length} de ${notes.length} ${notes.length === 1 ? 'nota' : 'notas'} y ${visibleEdges.length} de ${edges.length} ${edges.length === 1 ? 'conexión' : 'conexiones'}.`
      : `${notes.length} ${notes.length === 1 ? 'nota' : 'notas'} y ${edges.length} ${edges.length === 1 ? 'conexión' : 'conexiones'}.`;
  useAnnounceChange(countAnnouncement);

  const confirmRemoveEdge = (edge: Edge) => {
    const description = describeEdge(edge, titles);
    let removed = false;
    confirm({
      title: 'Quitar conexión',
      message: edgeRemovalConfirmMessage(description),
      confirmLabel: 'Quitar',
      cancelLabel: 'Cancelar',
      destructive: true,
      onConfirm: async () => {
        // Si ya se quitó pero falló el refresco, el reintento solo repite el refresco.
        if (!removed) {
          try {
            await removeEdge(edge.id, workspaceId);
            removed = true;
          } catch (error) {
            throw new Error(edgeRemovalErrorMessage(error));
          }
        }
        try {
          await onChanged();
        } catch (error) {
          throw new Error(edgeRefreshErrorMessage(error));
        }
      },
    });
  };

  return (
    <Sheet visible title="Lista de notas" onClose={onClose} testID="outline-sheet">
      <Text accessibilityLiveRegion="polite" style={[theme.typography.metadata, { color: c.muted }]}>
        {notes.length} {notes.length === 1 ? 'nota' : 'notas'} · {edges.length} {edges.length === 1 ? 'conexión' : 'conexiones'}. Marca las casillas para seleccionar varias o toca una nota para abrirla.
      </Text>
      {sorted.length === 0 ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Todavía no hay notas en este espacio.</Text>
      ) : null}
      {visibleNotes.map((n) => {
        const entry = entries.get(n.id);
        if (!entry) return null;
        const checked = selected.has(n.id);
        const count = entry.connectionCount;
        return (
          <View key={n.id} style={[styles.row, { borderBottomColor: c.divider }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={`Seleccionar ${entry.title}`}
              onPress={() => {
                haptics.selection();
                onToggleSelect(n.id);
              }}
              style={styles.checkboxHit}
            >
              <View style={[styles.checkbox, { borderColor: checked ? c.accent : c.controlBorder, backgroundColor: checked ? c.accent : 'transparent' }]}>
                {checked ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.4} /> : null}
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={noteRowAccessibilityLabel(entry, n.attachmentCount)}
              onPress={() => onOpen(n)}
              style={({ pressed }) => [styles.main, { backgroundColor: pressed ? c.subtle : 'transparent' }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.rowLabel, { color: c.text }]} numberOfLines={3}>{entry.title}</Text>
                {entry.excerpt ? <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]} numberOfLines={3}>{truncate(entry.excerpt, 120)}</Text> : null}
                <Text style={[theme.typography.caption, { color: c.muted, marginTop: 3 }]}>
                  {formatConnectionCount(count)}{n.attachmentCount ? ` · ${n.attachmentCount} ${n.attachmentCount === 1 ? 'adjunto' : 'adjuntos'}` : ''}
                </Text>
              </View>
              <Icon name="chevron-right" size={18} color={c.muted} />
            </Pressable>
            {onLocate ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Localizar ${entry.title} en el lienzo`}
                onPress={() => onLocate(n)}
                style={({ pressed }) => [styles.locate, { backgroundColor: pressed ? c.subtle : 'transparent' }]}
              >
                <Text style={[theme.typography.label, styles.locateLabel, { color: c.accent }]} numberOfLines={2}>Localizar</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {remainingNotes > 0 ? (
        <Button
          label="Mostrar más notas"
          variant="secondary"
          onPress={() => setNoteLimit((current) => nextPagedCount(current, sorted.length, OUTLINE_PAGE_SIZE))}
          testID="outline-load-more-notes"
        />
      ) : null}

      <Text style={[theme.typography.rowLabel, { color: c.text, marginTop: 14 }]} accessibilityRole="header">Conexiones</Text>
      {edges.length === 0 ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Sin conexiones confirmadas.</Text>
      ) : (
        visibleEdges.map((edge) => {
          const description = describeEdge(edge, titles);
          return edge.reference ? (
            <Pressable key={edge.id} accessibilityRole="link" accessibilityHint="Abre la nota de destino"
              onPress={() => { const note = byId.get(edge.targetId); if (note) onOpen(note); }}
              style={({ pressed }) => [styles.edgeRow, { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : c.surface }]}>
              <Text style={[theme.typography.metadata, { color: c.accent, flex: 1 }]}>{description}</Text>
              <Icon name="chevron-right" size={18} color={c.muted} />
            </Pressable>
          ) : (
            <View key={edge.id} style={[styles.edgeRow, { borderBottomColor: c.divider }]}>
              <Text style={[theme.typography.metadata, { color: c.text, flex: 1 }]}>{description}</Text>
              <IconButton icon="trash" label={`Quitar conexión: ${description}`} color={c.danger} size={minimumTarget} iconSize={18} onPress={() => confirmRemoveEdge(edge)} />
            </View>
          );
        })
      )}
      {remainingEdges > 0 ? (
        <Button
          label="Mostrar más conexiones"
          variant="secondary"
          onPress={() => setEdgeLimit((current) => nextPagedCount(current, edges.length, OUTLINE_EDGE_PAGE_SIZE))}
          testID="outline-load-more-edges"
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 60 },
  checkboxHit: { width: minimumTarget, height: minimumTarget, alignItems: 'center', justifyContent: 'center' },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, minWidth: 0, minHeight: minimumTarget, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingRight: 4, borderRadius: 8 },
  locate: { minHeight: minimumTarget, minWidth: minimumTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 8 },
  locateLabel: { textAlign: 'center' },
  edgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: Math.max(48, minimumTarget), paddingVertical: 4 },
});
