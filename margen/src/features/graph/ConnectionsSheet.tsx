import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { Sheet } from '@/components/Sheet';
import { EDGE_TYPE_INFO } from '@/domain/graph';
import type { Edge, EdgeType, NoteWithPlacement } from '@/domain/types';
import { deriveSummary, truncate } from '@/domain/text';
import { removeEdge } from '@/infrastructure/db/repository';

interface ConnectionsSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaceId: string;
  noteId: string;
  focusedEdgeId?: string | null;
  notes: NoteWithPlacement[];
  edges: Edge[];
  onChanged: () => void | Promise<void>;
  onAdd: () => void;
}

export function ConnectionsSheet({ visible, onClose, workspaceId, noteId, focusedEdgeId, notes, edges, onChanged, onAdd }: ConnectionsSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const byId = new Map(notes.map((n) => [n.id, n]));
  const titleOf = (id: string) => {
    const n = byId.get(id);
    return n ? deriveSummary(n.body).title : 'Nota';
  };
  const mine = edges.filter((e) => e.sourceId === noteId || e.targetId === noteId)
    .sort((a, b) => Number(b.id === focusedEdgeId) - Number(a.id === focusedEdgeId));

  const confirmRemove = (edge: Edge) => {
    const other = edge.sourceId === noteId ? edge.targetId : edge.sourceId;
    const info = EDGE_TYPE_INFO[edge.type as EdgeType];
    Alert.alert(
      'Quitar conexión',
      `¿Quitar la conexión "${info?.label ?? edge.type}" con "${truncate(titleOf(other), 60)}"? Las notas no se eliminan.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Quitar',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeEdge(edge.id, workspaceId);
              await onChanged();
            } catch (e) {
              Alert.alert('No se pudo quitar', e instanceof Error ? e.message : 'Intenta de nuevo.');
            }
          },
        },
      ],
    );
  };

  return (
    <Sheet
      visible={visible}
      title="Conexiones"
      onClose={onClose}
      footer={<Button label="Añadir conexión" icon="link" variant="primary" onPress={onAdd} />}
    >
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        {mine.length === 0 ? 'Esta nota no tiene conexiones todavía.' : `${mine.length} ${mine.length === 1 ? 'conexión confirmada' : 'conexiones confirmadas'}`}
      </Text>
      {mine.map((edge) => {
        const directed = edge.directed;
        const outgoing = edge.sourceId === noteId;
        const otherId = outgoing ? edge.targetId : edge.sourceId;
        const info = EDGE_TYPE_INFO[edge.type as EdgeType];
        let description = info?.description ?? '';
        if (directed) {
          description = outgoing ? `Esta nota → ${truncate(titleOf(otherId), 40)}` : `${truncate(titleOf(otherId), 40)} → esta nota`;
        } else {
          description = `${info?.label ?? edge.type} · ${truncate(titleOf(otherId), 48)}`;
        }
        return (
          <View key={edge.id} style={[styles.row, { borderBottomColor: c.divider, backgroundColor: edge.id === focusedEdgeId ? c.accentSoft : c.surface }]}>
            {edge.id === focusedEdgeId ? <View accessible accessibilityLabel="Conexión seleccionada" style={{ width: 3, alignSelf: 'stretch', backgroundColor: c.accent }} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.label, { color: c.text }]}>{info?.label ?? edge.type}</Text>
              <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}>{description}</Text>
            </View>
            <IconButton icon="trash" label={`Quitar conexión con ${titleOf(otherId)}`} color={c.danger} onPress={() => confirmRemove(edge)} />
          </View>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 52 },
});
