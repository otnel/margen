import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { controlPressedOpacity } from '@/design/tokens';
import { IconButton } from '@/components/buttons';
import { EDGE_TYPE_INFO, EDGE_TYPE_ORDER } from '@/domain/graph';
import type { Edge, EdgeType, NoteWithPlacement } from '@/domain/types';
import { deriveSummary, truncate } from '@/domain/text';
import { AnchoredPopover } from './CanvasOverlays';

export interface RelationPopoverState {
  edgeId: string;
  fromId: string;
  toId: string;
  /** true si la conexión se acaba de crear y aún no se elige tipo definitivo. */
  isNew?: boolean;
}

interface RelationPopoverProps {
  state: RelationPopoverState;
  edges: Edge[];
  notes: NoteWithPlacement[];
  /** Punto de anclaje en coordenadas de pantalla (dp). */
  anchor: { x: number; y: number; w: number; h: number };
  onChangeType: (type: EdgeType) => void;
  onSwapDirection: () => void;
  onRemove: () => void;
  onClose: () => void;
  /** Optional custom back handler forwarded to the anchored popover. */
  onRequestClose?: () => void;
}

const POPOVER_W = 264;
const POPOVER_H = 354;

/** Control contextual de una relación: tipo, dirección y quitar. Sustituye formularios y hojas. */
export function RelationPopover({ state, edges, notes, anchor, onChangeType, onSwapDirection, onRemove, onClose, onRequestClose }: RelationPopoverProps) {
  const theme = useTheme();
  const c = theme.colors;
  const touchMin = Platform.OS === 'android' ? 48 : 44;
  const edge = edges.find((e) => e.id === state.edgeId) ?? null;
  const currentType: EdgeType = edge?.type ?? 'relacionada';
  const info = EDGE_TYPE_INFO[currentType];
  const titleOf = (id: string) => {
    const n = notes.find((x) => x.id === id);
    return n ? truncate(deriveSummary(n.body).title, 26) : 'Nota';
  };
  const fromTitle = titleOf(state.fromId);
  const toTitle = titleOf(state.toId);
  return (
    <AnchoredPopover anchor={anchor} size={{ w: POPOVER_W, h: POPOVER_H }} onClose={onClose} onRequestClose={onRequestClose} testID="relation-popover">
      <View style={styles.header}>
        <Text style={[theme.typography.label, { color: c.text, flex: 1, fontWeight: '600' }]}>{state.isNew ? 'Nueva relación' : 'Relación'}</Text>
        <IconButton icon="close" label="Cerrar relación" onPress={onClose} size={touchMin} iconSize={18} />
      </View>
      <View style={[styles.direction, { backgroundColor: c.noteSurface, borderColor: c.noteHairline }]}>
        <Text style={[theme.typography.metadata, { color: c.muted, flex: 1 }]} numberOfLines={2}>
          {info.directed ? `${fromTitle} → ${toTitle}` : `${fromTitle} — ${toTitle}`}
        </Text>
        {info.directed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Invertir dirección de la relación"
            onPress={onSwapDirection}
            android_ripple={{ color: c.subtle }}
            style={({ pressed }) => [
              styles.swapBtn,
              {
                minHeight: touchMin,
                backgroundColor: pressed ? c.subtle : 'transparent',
                borderColor: c.controlBorder,
                opacity: pressed ? controlPressedOpacity : 1,
              },
            ]}
          >
            <Text style={[theme.typography.caption, { color: c.text, fontWeight: '600' }]}>Invertir</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={[theme.typography.metadata, { color: c.muted, marginHorizontal: 12, marginBottom: 5 }]}>Tipo de relación</Text>
      <View style={styles.types} accessibilityRole="radiogroup">
        {EDGE_TYPE_ORDER.map((type) => {
          const opt = EDGE_TYPE_INFO[type];
          const checked = type === currentType;
          return (
            <Pressable
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={`${opt.label}. ${opt.description}`}
              onPress={() => onChangeType(type)}
              android_ripple={{ color: c.subtle }}
              style={({ pressed }) => [
                styles.typeChip,
                {
                  minHeight: touchMin,
                  borderColor: checked ? c.accent : c.controlBorder,
                  backgroundColor: checked ? c.accentSoft : pressed ? c.subtle : c.surface,
                  opacity: pressed ? controlPressedOpacity : 1,
                },
              ]}
            >
              <Text style={[theme.typography.metadata, { color: checked ? c.accent : c.text, fontWeight: checked ? '600' : '500' }]} numberOfLines={1}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quitar conexión"
          onPress={onRemove}
          style={({ pressed }) => [
            styles.removeBtn,
            { minHeight: touchMin, backgroundColor: pressed ? c.subtle : 'transparent', opacity: pressed ? controlPressedOpacity : 1 },
          ]}
        >
          <Text style={[theme.typography.metadata, { color: c.danger, fontWeight: '500' }]}>Quitar conexión</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Listo"
          onPress={onClose}
          style={({ pressed }) => [
            styles.doneBtn,
            { minHeight: touchMin, backgroundColor: c.accent, opacity: pressed ? controlPressedOpacity : 1 },
          ]}
        >
          <Text style={[theme.typography.label, { color: c.onAccent }]}>Listo</Text>
        </Pressable>
      </View>
    </AnchoredPopover>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 2, paddingVertical: 2 },
  direction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 10,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  swapBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1 },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 10 },
  typeChip: {
    width: '48%',
    flexGrow: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingTop: 10, paddingBottom: 6, gap: 8 },
  removeBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6, borderRadius: 8 },
  doneBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 8 },
});
