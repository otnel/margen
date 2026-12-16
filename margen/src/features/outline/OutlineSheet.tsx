import React from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import type { CanvasEdge } from '@/domain/knowledge';
import { useTheme } from '@/design/theme';
import { IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { connectionCounts, describeEdge } from '@/domain/graph';
import { deriveSummary, truncate } from '@/domain/text';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import { removeEdge } from '@/infrastructure/db/repository';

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
}

/** Lista accesible de notas y relaciones con acciones equivalentes al mapa. */
export function OutlineSheet({ visible, onClose, workspaceId, notes, edges, selected, onToggleSelect, onOpen, onChanged }: OutlineSheetProps) {
  const theme = useTheme();
  if (!visible) return null;
  const c = theme.colors;
  const counts = connectionCounts(edges);
  const byId = new Map(notes.map(n => [n.id, n]));
  const titles = new Map(notes.map((n) => [n.id, deriveSummary(n.body).title]));
  const sorted = [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const confirmRemoveEdge = (edge: Edge) => {
    Alert.alert('Quitar conexión', `¿Quitar "${describeEdge(edge, titles)}"? Las notas no se eliminan.`, [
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
    ]);
  };

  return (
    <Sheet visible={visible} title="Lista de notas" onClose={onClose} testID="outline-sheet">
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        {notes.length} {notes.length === 1 ? 'nota' : 'notas'} · {edges.length} {edges.length === 1 ? 'conexión' : 'conexiones'}. Marca las casillas para seleccionar varias o toca una nota para abrirla.
      </Text>
      {sorted.length === 0 ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Todavía no hay notas en este espacio.</Text>
      ) : null}
      {sorted.map((n) => {
        const s = deriveSummary(n.body);
        const checked = selected.has(n.id);
        const count = counts.get(n.id) ?? 0;
        return (
          <View key={n.id} style={[styles.row, { borderBottomColor: c.divider }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={`Seleccionar ${s.title}`}
              onPress={() => onToggleSelect(n.id)}
              style={styles.checkboxHit}
            >
              <View style={[styles.checkbox, { borderColor: checked ? c.accent : c.controlBorder, backgroundColor: checked ? c.accent : 'transparent' }]}>
                {checked ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.4} /> : null}
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${s.title}. ${count} ${count === 1 ? 'conexión' : 'conexiones'}.${n.attachmentCount ? ` ${n.attachmentCount} adjuntos.` : ''}`}
              onPress={() => onOpen(n)}
              style={({ pressed }) => [styles.main, { backgroundColor: pressed ? c.subtle : 'transparent' }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.label, { color: c.text, fontSize: 15 }]} numberOfLines={2}>{s.title}</Text>
                {s.excerpt ? <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]} numberOfLines={2}>{truncate(s.excerpt, 120)}</Text> : null}
                <Text style={[theme.typography.caption, { color: c.muted, marginTop: 3 }]}>
                  {count} {count === 1 ? 'conexión' : 'conexiones'}{n.attachmentCount ? ` · ${n.attachmentCount} ${n.attachmentCount === 1 ? 'adjunto' : 'adjuntos'}` : ''}
                </Text>
              </View>
              <Icon name="chevron-right" size={18} color={c.muted} />
            </Pressable>
          </View>
        );
      })}

      <Text style={[theme.typography.label, { color: c.text, marginTop: 14, fontSize: 16 }]} accessibilityRole="header">Conexiones</Text>
      {edges.length === 0 ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Sin conexiones confirmadas.</Text>
      ) : (
        edges.map((edge) => edge.reference ? (
          <Pressable key={edge.id} accessibilityRole="link" accessibilityHint="Abre la nota de destino"
            onPress={() => { const note = byId.get(edge.targetId); if (note) onOpen(note); }}
            style={({ pressed }) => [styles.edgeRow, { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : c.surface }]}>
            <Text style={[theme.typography.metadata, { color: c.accent, flex: 1 }]}>{describeEdge(edge, titles)}</Text>
            <Icon name="chevron-right" size={18} color={c.muted} />
          </Pressable>
        ) : (
          <View key={edge.id} style={[styles.edgeRow, { borderBottomColor: c.divider }]}>
            <Text style={[theme.typography.metadata, { color: c.text, flex: 1 }]}>{describeEdge(edge, titles)}</Text>
            <IconButton icon="trash" label={`Quitar conexión: ${describeEdge(edge, titles)}`} color={c.danger} size={40} iconSize={18} onPress={() => confirmRemoveEdge(edge)} />
          </View>
        ))
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 60 },
  checkboxHit: { width: Platform.OS === 'ios' ? touchTarget : touchTargetAndroid, height: 48, alignItems: 'center', justifyContent: 'center' },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingRight: 4, borderRadius: 8 },
  edgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48, paddingVertical: 4 },
});
