import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { Sheet } from '@/components/Sheet';
import { EDGE_TYPE_INFO, EDGE_TYPE_ORDER } from '@/domain/graph';
import type { Edge, EdgeType, NoteWithPlacement } from '@/domain/types';
import type { CanvasEdge } from '@/domain/knowledge';
import { deriveSummary, truncate } from '@/domain/text';
import { removeEdge, updateEdgeRelation } from '@/infrastructure/db/repository';

interface ConnectionsSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaceId: string;
  noteId: string;
  focusedEdgeId?: string | null;
  notes: NoteWithPlacement[];
  edges: CanvasEdge[];
  onOpen: (id: string) => void;
  onChanged: () => void | Promise<void>;
  onAdd: () => void;
}

export function ConnectionsSheet(props: ConnectionsSheetProps) {
  if (!props.visible) return null;
  return <ConnectionsSheetInner {...props} />;
}

function ConnectionsSheetInner({ visible, onClose, workspaceId, noteId, focusedEdgeId, notes, edges, onChanged, onAdd, onOpen }: ConnectionsSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] = useState<EdgeType>('relacionada');
  const [reverse, setReverse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(notes.map((n) => [n.id, n]));
  const titleOf = (id: string) => {
    const n = byId.get(id);
    return n ? deriveSummary(n.body).title : 'Nota';
  };
  const mine = edges.filter((e) => e.sourceId === noteId || e.targetId === noteId)
    .sort((a, b) => Number(b.id === focusedEdgeId) - Number(a.id === focusedEdgeId));

  const edit = (edge: Edge) => {
    setEditingId(edge.id); setEditType(edge.type); setReverse(false); setError(null);
  };
  const save = async (edge: Edge) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await updateEdgeRelation(edge.id, workspaceId, editType, reverse);
      await onChanged();
      setEditingId(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo actualizar la conexión.'); }
    finally { setBusy(false); }
  };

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
      onClose={() => { if (!busy) onClose(); }}
      footer={<Button label="Añadir conexión" icon="link" variant="primary" onPress={onAdd} disabled={busy || !!editingId} />}
    >
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        {mine.length === 0 ? 'Esta nota no tiene conexiones todavía.' : `${mine.length} ${mine.length === 1 ? 'conexión' : 'conexiones'}`}
      </Text>
      {mine.map((edge) => {
        const directed = edge.directed;
        const outgoing = edge.sourceId === noteId;
        const otherId = outgoing ? edge.targetId : edge.sourceId;
        if (edge.reference) {
          const label = edge.reference === 'mutual' ? 'Enlace mutuo' : outgoing ? 'Enlaza a' : 'Enlace desde';
          const title = titleOf(otherId);
          return (
            <Pressable key={edge.id} accessibilityRole="link" accessibilityLabel={label + ' ' + title}
              accessibilityHint="Abre la otra nota. Para quitar una referencia, edita el texto que la contiene."
              disabled={busy || !!editingId} onPress={() => onOpen(otherId)}
              style={({ pressed }) => [styles.row, { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : c.surface }]}>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.metadata, { color: c.muted }]}>{label}</Text>
                <Text numberOfLines={2} style={[theme.typography.label, { color: c.accent }]}>{title}</Text>
              </View>
            </Pressable>
          );
        }
        const info = EDGE_TYPE_INFO[edge.type as EdgeType];
        let description = info?.description ?? '';
        if (directed) {
          description = outgoing ? `Esta nota → ${truncate(titleOf(otherId), 40)}` : `${truncate(titleOf(otherId), 40)} → esta nota`;
        } else {
          description = `${info?.label ?? edge.type} · ${truncate(titleOf(otherId), 48)}`;
        }
        if (editingId === edge.id) {
          const from = reverse ? edge.targetId : edge.sourceId;
          const to = reverse ? edge.sourceId : edge.targetId;
          return <View key={edge.id} style={{ gap: 8, paddingVertical: 12 }}>
            <Text style={[theme.typography.label, { color: c.text }]}>Tipo de relación</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {EDGE_TYPE_ORDER.map(type => <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: type === editType, disabled: busy }} disabled={busy} onPress={() => setEditType(type)} style={{ minHeight: 48, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: type === editType ? c.accent : c.controlBorder, backgroundColor: type === editType ? c.accentSoft : c.surface }}>
                <Text style={[theme.typography.label, { color: c.text }]}>{EDGE_TYPE_INFO[type].label}</Text>
              </Pressable>)}
            </View>
            {EDGE_TYPE_INFO[editType].directed ? <>
              <Text style={[theme.typography.label, { color: c.text }]}>{titleOf(from)} → {titleOf(to)}</Text>
              <Button label="Invertir dirección" icon="swap" variant="ghost" disabled={busy} onPress={() => setReverse(v => !v)} />
            </> : null}
            {error ? <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="assertive">{error}</Text> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button label="Cancelar" onPress={() => setEditingId(null)} disabled={busy} />
              <Button label="Guardar cambios" variant="primary" onPress={() => void save(edge)} loading={busy} />
            </View>
          </View>;
        }
        return (
          <View key={edge.id} style={[styles.row, { borderBottomColor: c.divider, backgroundColor: edge.id === focusedEdgeId ? c.accentSoft : c.surface }]}>
            {edge.id === focusedEdgeId ? <View accessible accessibilityLabel="Conexión seleccionada" style={{ width: 3, alignSelf: 'stretch', backgroundColor: c.accent }} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.label, { color: c.text }]}>{info?.label ?? edge.type}</Text>
              <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}>{description}</Text>
            </View>
            <IconButton icon="edit" label={`Editar conexión con ${titleOf(otherId)}`} disabled={busy || !!editingId} onPress={() => edit(edge)} />
            <IconButton icon="trash" label={`Quitar conexión con ${titleOf(otherId)}`} color={c.danger} disabled={busy || !!editingId} onPress={() => confirmRemove(edge)} />
          </View>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 52 },
});
