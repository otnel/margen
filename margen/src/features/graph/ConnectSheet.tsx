import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, RowAction } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { TextField } from '@/components/TextField';
import { EDGE_TYPE_INFO, EDGE_TYPE_ORDER, isConnected } from '@/domain/graph';
import type { Edge, EdgeType, NoteWithPlacement } from '@/domain/types';
import { deriveSummary, normalizeText, truncate } from '@/domain/text';
import { addEdge } from '@/infrastructure/db/repository';

interface ConnectSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaceId: string;
  sourceId: string;
  presetTargetId?: string | null;
  notes: NoteWithPlacement[];
  edges: Edge[];
  onConnected: (edge: Edge) => void;
}

export function ConnectSheet(props: ConnectSheetProps) {
  if (!props.visible) return null;
  return <ConnectSheetInner {...props} />;
}

function ConnectSheetInner({ onClose, workspaceId, sourceId, presetTargetId, notes, edges, onConnected }: ConnectSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [type, setType] = useState<EdgeType>('relacionada');
  const [swapped, setSwapped] = useState(false);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const source = notes.find((n) => n.id === sourceId) ?? null;
  const MAX_VISIBLE_CANDIDATES = 30;
  const presetTarget = presetTargetId ? notes.find((n) => n.id === presetTargetId) ?? null : null;
  const info = EDGE_TYPE_INFO[type];

  const candidates = useMemo(() => {
    if (presetTargetId) return [];
    const q = normalizeText(query.trim());
    return notes
      .filter((n) => n.id !== sourceId && !isConnected(edges, sourceId, n.id))
      .filter((n) => {
        if (!q) return true;
        const s = deriveSummary(n.body);
        return normalizeText(s.title + ' ' + n.body).includes(q);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, edges, sourceId, query, presetTargetId]);

  const connect = async (targetId: string) => {
    if (busyId) return;
    if (isConnected(edges, sourceId, targetId)) {
      setError('Estas notas ya están conectadas.');
      return;
    }
    if (!source) {
      setError('La nota de origen ya no está disponible.');
      return;
    }
    const from = swapped ? targetId : sourceId;
    const to = swapped ? sourceId : targetId;
    setBusyId(targetId);
    setError(null);
    try {
      const edge = await addEdge({ workspaceId, sourceId: from, targetId: to, type, provenance: 'manual' });
      onConnected(edge);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la conexión.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmPreset = async () => {
    if (!presetTargetId) return;
    await connect(presetTargetId);
  };

  const visibleCandidates = candidates.slice(0, MAX_VISIBLE_CANDIDATES);
  const sourceTitle = source ? truncate(deriveSummary(source.body).title, 34) : 'Nota';
  const targetTitle = presetTarget ? truncate(deriveSummary(presetTarget.body).title, 34) : 'Nota destino';
  const originTitle = swapped ? targetTitle : sourceTitle;
  const destinationTitle = swapped ? sourceTitle : targetTitle;
  const presetAlreadyConnected = !!presetTargetId && isConnected(edges, sourceId, presetTargetId);

  return (
    <Sheet visible title="Conectar nota" onClose={onClose} testID="connect-sheet">
      <View style={{ gap: 6 }}>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Tipo de relación</Text>
        <View style={[styles.group, { borderColor: c.divider }]}>
          {EDGE_TYPE_ORDER.map((option) => {
            const optInfo = EDGE_TYPE_INFO[option];
            const checked = type === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                accessibilityLabel={`${optInfo.label}. ${optInfo.description} ${optInfo.directed ? 'Con dirección.' : 'Sin dirección.'}`}
                onPress={() => setType(option)}
                style={({ pressed }) => [
                  styles.radioRow,
                  { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : 'transparent' },
                ]}
              >
                <View style={[styles.radioOuter, { borderColor: checked ? c.accent : c.controlBorder }]}>
                  {checked ? <View style={[styles.radioDot, { backgroundColor: c.accent }]} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.label, { color: c.text }]}>{optInfo.label}</Text>
                  <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 1 }]}>
                    {optInfo.description} {optInfo.directed ? 'Con dirección.' : 'Sin dirección.'}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {info.directed ? (
        <View style={[styles.directionBox, { borderColor: c.divider, backgroundColor: c.subtle }]}>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>Dirección</Text>
          <Text style={[theme.typography.label, { color: c.text, marginTop: 2 }]} numberOfLines={2}>
            {originTitle} → {destinationTitle}
          </Text>
          {presetTargetId ? (
            <Button label="Invertir dirección" icon="swap" variant="ghost" onPress={() => setSwapped((s) => !s)} style={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8 }} />
          ) : (
            <Button label="Invertir origen y destino" icon="swap" variant="ghost" onPress={() => setSwapped((s) => !s)} style={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8 }} />
          )}
        </View>
      ) : null}

      {presetAlreadyConnected ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]} accessibilityLiveRegion="polite">
          Estas notas ya tienen una conexión. Selecciona la línea en el lienzo para editarla.
        </Text>
      ) : null}
      {error ? <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}

      {presetTargetId ? (
        <View style={{ gap: 8 }}>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            {info.directed ? `${info.label}: ${originTitle} → ${destinationTitle}` : `${info.label} entre las dos notas seleccionadas.`}
          </Text>
          <Button
            label={busyId ? 'Guardando…' : 'Crear conexión'}
            icon="link"
            variant="primary"
            disabled={!source || !presetTarget || presetAlreadyConnected || !!busyId}
            loading={!!busyId}
            onPress={confirmPreset}
          />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <TextField
            label="Nota destino"
            placeholder="Buscar nota en este espacio"
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {candidates.length === 0 ? (
            <Text style={[theme.typography.metadata, { color: c.muted }]}>
              {query.trim() ? 'Sin resultados en este espacio.' : 'No hay otras notas disponibles para conectar.'}
            </Text>
          ) : (
            visibleCandidates.map((n) => {
              const s = deriveSummary(n.body);
              return (
                <RowAction
                  key={n.id}
                  label={s.title}
                  description={s.excerpt ? truncate(s.excerpt, 90) : undefined}
                  disabled={!!busyId}
                  onPress={() => connect(n.id)}
                  trailing={<Icon name="chevron-right" size={18} color={c.muted} />}
                />
              );
            })
          )}
          {candidates.length > MAX_VISIBLE_CANDIDATES ? (
            <Text style={[theme.typography.metadata, { color: c.muted }]} accessibilityLiveRegion="polite">
              Mostrando {MAX_VISIBLE_CANDIDATES} de {candidates.length} notas. Escribe para encontrar otra nota.
            </Text>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 52, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  directionBox: { borderWidth: 1, borderRadius: 8, padding: 12 },
});
