import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { motion, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { Button, IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useDialog } from '@/components/Dialog';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { EDGE_TYPE_INFO, EDGE_TYPE_ORDER } from '@/domain/graph';
import type { EdgeType, NoteWithPlacement } from '@/domain/types';
import type { CanvasEdge } from '@/domain/knowledge';
import { deriveSummary, truncate } from '@/domain/text';
import { removeEdge, updateEdgeRelation } from '@/infrastructure/db/repository';

const MIN_TARGET = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
// La hoja tarda 160 ms en salir; esperamos a que termine antes de abrir «Conectar nota».
const HANDOFF_DELAY = motion.transition;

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

type ReferenceDirection = 'mutual' | 'outgoing' | 'incoming';

interface RelationRow {
  edge: CanvasEdge;
  otherId: string;
  otherTitle: string;
  label: string;
  description: string;
}

interface ReferenceRow {
  edge: CanvasEdge;
  otherId: string;
  title: string;
  direction: ReferenceDirection;
  directionLabel: string;
}

interface ReferenceGroup {
  key: ReferenceDirection;
  label: string;
  rows: ReferenceRow[];
}

interface EditError {
  message: string;
  edgeId: string;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export function ConnectionsSheet(props: ConnectionsSheetProps) {
  if (!props.visible) return null;
  return <ConnectionsSheetInner key={props.noteId} {...props} />;
}

function ConnectionsSheetInner({ visible, onClose, workspaceId, noteId, focusedEdgeId, notes, edges, onChanged, onAdd, onOpen }: ConnectionsSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const dialog = useDialog();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] = useState<EdgeType>('relacionada');
  const [reverse, setReverse] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<EditError | null>(null);
  const [handoff, setHandoff] = useState(false);
  const onAddRef = useRef(onAdd);

  useEffect(() => {
    onAddRef.current = onAdd;
  }, [onAdd]);

  // Cierra esta hoja y espera a la transición antes de que el padre abra Conectar nota.
  useEffect(() => {
    if (!handoff) return;
    const timer = setTimeout(() => {
      try {
        onAddRef.current();
      } finally {
        setHandoff(false);
      }
    }, HANDOFF_DELAY);
    return () => clearTimeout(timer);
  }, [handoff]);

  const titles = useMemo(() => {
    const map = new Map<string, string>();
    for (const note of notes) map.set(note.id, deriveSummary(note.body).title);
    return map;
  }, [notes]);

  const derived = useMemo(() => {
    const relations: RelationRow[] = [];
    const references: ReferenceRow[] = [];
    const mine = edges
      .filter((e) => e.sourceId === noteId || e.targetId === noteId)
      .sort((a, b) => Number(b.id === focusedEdgeId) - Number(a.id === focusedEdgeId));
    for (const edge of mine) {
      const outgoing = edge.sourceId === noteId;
      const otherId = outgoing ? edge.targetId : edge.sourceId;
      const otherTitle = titles.get(otherId) ?? 'Nota';
      if (edge.reference) {
        const direction: ReferenceDirection =
          edge.reference === 'mutual' ? 'mutual' : outgoing ? 'outgoing' : 'incoming';
        const directionLabel =
          direction === 'mutual' ? 'Enlace mutuo' : direction === 'outgoing' ? 'Enlaza a' : 'Enlace desde';
        references.push({ edge, otherId, title: otherTitle, direction, directionLabel });
        continue;
      }
      const info = EDGE_TYPE_INFO[edge.type as EdgeType];
      const label = info?.label ?? edge.type;
      const description = edge.directed
        ? outgoing
          ? `De esta nota a ${truncate(otherTitle, 40)}`
          : `De ${truncate(otherTitle, 40)} a esta nota`
        : `${label} · ${truncate(otherTitle, 48)}`;
      relations.push({ edge, otherId, otherTitle, label, description });
    }
    const referenceGroups: ReferenceGroup[] = (
      [
        { key: 'mutual' as const, label: 'Enlace mutuo' },
        { key: 'outgoing' as const, label: 'Enlaza a' },
        { key: 'incoming' as const, label: 'Enlace desde' },
      ]
    )
      .map((group) => ({ ...group, rows: references.filter((row) => row.direction === group.key) }))
      .filter((group) => group.rows.length > 0);
    return { relations, referenceGroups, count: mine.length };
  }, [edges, noteId, focusedEdgeId, titles]);

  const countText =
    derived.count === 0
      ? 'Esta nota no tiene conexiones todavía.'
      : `${derived.count} ${derived.count === 1 ? 'conexión' : 'conexiones'}`;
  useAnnounceChange(countText);
  useAnnounceChange(error?.message);

  const edit = (edge: CanvasEdge) => {
    if (busyRef.current || handoff) return;
    setEditingId(edge.id);
    setEditType(edge.type);
    setReverse(false);
    setError(null);
  };

  const cancelEdit = () => {
    if (busyRef.current) return;
    setEditingId(null);
    setError(null);
  };

  const save = async (edge: CanvasEdge) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await updateEdgeRelation(edge.id, workspaceId, editType, reverse);
      await onChanged();
      setEditingId(null);
    } catch (e) {
      setError({ message: errorMessage(e, 'No se pudo actualizar la conexión.'), edgeId: edge.id });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const confirmRemove = (edge: CanvasEdge) => {
    if (busyRef.current || handoff) return;
    const otherId = edge.sourceId === noteId ? edge.targetId : edge.sourceId;
    const info = EDGE_TYPE_INFO[edge.type as EdgeType];
    const title = titles.get(otherId) ?? 'Nota';
    let removed = false;
    dialog.confirm({
      title: 'Quitar conexión',
      message: `¿Quitar la conexión "${info?.label ?? edge.type}" con "${truncate(title, 60)}"? Las notas no se eliminan.`,
      confirmLabel: 'Quitar',
      destructive: true,
      onConfirm: async () => {
        if (!removed) {
          await removeEdge(edge.id, workspaceId);
          removed = true;
        }
        await onChanged();
      },
    });
  };

  const handleAdd = () => {
    if (busyRef.current || editingId || handoff) return;
    setHandoff(true);
  };

  const openReference = (otherId: string) => {
    if (busyRef.current || editingId || handoff) return;
    onOpen(otherId);
  };

  const titleOf = (id: string) => titles.get(id) ?? 'Nota';

  return (
    <Sheet
      visible={visible && !handoff}
      title="Conexiones"
      onClose={() => {
        if (!busyRef.current && !handoff) onClose();
      }}
      footer={
        <Button
          label="Añadir conexión"
          icon="link"
          variant="primary"
          onPress={handleAdd}
          disabled={busy || !!editingId || handoff}
        />
      }
    >
      <Text accessibilityLiveRegion="polite" style={[theme.typography.metadata, { color: c.muted }]}>
        {countText}
      </Text>

      {derived.relations.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[theme.typography.rowLabel, { color: c.text }]}>
            Relaciones
          </Text>
          {derived.relations.map((row) => {
            const { edge, otherTitle, label, description } = row;
            if (editingId === edge.id) {
              const from = reverse ? edge.targetId : edge.sourceId;
              const to = reverse ? edge.sourceId : edge.targetId;
              return (
                <View
                  key={edge.id}
                  style={[styles.editBox, { borderColor: c.divider, backgroundColor: c.subtle }]}
                >
                  <Text style={[theme.typography.label, { color: c.text }]}>Tipo de relación</Text>
                  <View
                    style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
                    accessibilityRole="radiogroup"
                    accessibilityLabel="Tipo de relación"
                  >
                    {EDGE_TYPE_ORDER.map((type) => {
                      const checked = type === editType;
                      const optInfo = EDGE_TYPE_INFO[type];
                      const hint = optInfo.directed ? 'Con dirección.' : 'Sin dirección.';
                      return (
                        <Pressable
                          key={type}
                          accessibilityRole="radio"
                          accessibilityState={{ checked, disabled: busy }}
                          accessibilityLabel={`${optInfo.label}. ${optInfo.description} ${hint}`}
                          disabled={busy}
                          onPress={() => setEditType(type)}
                          android_ripple={busy ? undefined : { color: c.divider }}
                          style={[
                            styles.typeChip,
                            {
                              borderColor: checked ? c.accent : c.controlBorder,
                              backgroundColor: checked ? c.accentSoft : c.surface,
                            },
                          ]}
                        >
                          {checked ? (
                            <Icon name="check" size={16} color={busy ? c.disabledIcon : c.accent} />
                          ) : null}
                          <Text style={[theme.typography.label, { color: busy ? c.disabledText : c.text }]}>
                            {optInfo.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {EDGE_TYPE_INFO[editType].directed ? (
                    <>
                      <Text style={[theme.typography.label, { color: c.text }]} numberOfLines={3}>
                        {`De ${titleOf(from)} a ${titleOf(to)}`}
                      </Text>
                      <Button
                        label="Invertir dirección"
                        icon="swap"
                        variant="ghost"
                        disabled={busy}
                        onPress={() => setReverse((v) => !v)}
                      />
                    </>
                  ) : null}
                  {error && error.edgeId === edge.id ? (
                    <View style={styles.errorBox} accessibilityLiveRegion="polite">
                      <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>
                        {error.message}
                      </Text>
                      <Button
                        label="Reintentar"
                        variant="ghost"
                        onPress={() => void save(edge)}
                        disabled={busy}
                        style={styles.retryButton}
                      />
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Button label="Cancelar" onPress={cancelEdit} disabled={busy} />
                    <Button
                      label="Guardar cambios"
                      variant="primary"
                      onPress={() => void save(edge)}
                      disabled={busy}
                      loading={busy}
                    />
                  </View>
                </View>
              );
            }
            const focused = edge.id === focusedEdgeId;
            return (
              <View
                key={edge.id}
                style={[
                  styles.row,
                  { borderBottomColor: c.divider, backgroundColor: focused ? c.accentSoft : c.surface },
                ]}
              >
                {focused ? (
                  <View
                    accessible
                    accessibilityLabel="Conexión seleccionada"
                    style={{ width: 3, alignSelf: 'stretch', backgroundColor: c.accent }}
                  />
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.rowLabel, { color: c.text }]}>{label}</Text>
                  <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}>
                    {description}
                  </Text>
                </View>
                <IconButton
                  icon="edit"
                  label={`Editar conexión con ${otherTitle}`}
                  size={MIN_TARGET}
                  iconSize={18}
                  disabled={busy || !!editingId || handoff}
                  onPress={() => edit(edge)}
                />
                <IconButton
                  icon="trash"
                  label={`Quitar conexión con ${otherTitle}`}
                  color={c.danger}
                  size={MIN_TARGET}
                  iconSize={18}
                  disabled={busy || !!editingId || handoff}
                  onPress={() => confirmRemove(edge)}
                />
              </View>
            );
          })}
        </View>
      ) : null}

      {derived.referenceGroups.map((group) => (
        <View key={group.key} style={styles.section}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.muted }]}>
            {group.label}
          </Text>
          {group.rows.map((row) => (
            <Pressable
              key={row.edge.id}
              accessibilityRole="link"
              accessibilityLabel={`${row.directionLabel}: ${row.title}`}
              accessibilityHint="Abre la otra nota. Para quitar una referencia, edita el texto que la contiene."
              disabled={busy || !!editingId || handoff}
              onPress={() => openReference(row.otherId)}
              android_ripple={busy || editingId || handoff ? undefined : { color: c.subtle }}
              style={({ pressed }) => [
                styles.row,
                {
                  borderBottomColor: c.divider,
                  backgroundColor: pressed && !busy && !editingId ? c.subtle : c.surface,
                },
              ]}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={[theme.typography.rowLabel, { color: c.accent }]}>
                  {row.title}
                </Text>
              </View>
              <Icon name="chevron-right" size={18} color={c.muted} />
            </Pressable>
          ))}
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { gap: 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: Math.max(56, MIN_TARGET + 8),
  },
  editBox: { padding: 12, gap: 8, borderWidth: 1, borderRadius: 8 },
  typeChip: {
    minHeight: Math.max(48, MIN_TARGET), minWidth: MIN_TARGET,
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 8, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  retryButton: { paddingHorizontal: 10 },
});
