import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, RowAction } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { TextField } from '@/components/TextField';
import { useAnnounce, useAnnounceChange } from '@/hooks/useAnnounce';
import { selection } from '@/design/haptics';
import { EDGE_TYPE_INFO, EDGE_TYPE_ORDER, isConnected } from '@/domain/graph';
import type { Edge, EdgeType, NoteWithPlacement } from '@/domain/types';
import { deriveSummary, normalizeText, truncate } from '@/domain/text';
import { addEdge } from '@/infrastructure/db/repository';

const PAGE_SIZE = 40;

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

interface NoteSummaryEntry {
  title: string;
  excerpt: string;
  search: string;
}

interface CandidateRow {
  note: NoteWithPlacement;
  title: string;
  excerpt: string;
  search: string;
}

interface ConnectError {
  message: string;
  /** Nota destino con la que repetir el intento de conexión. */
  retryTargetId?: string;
  /** Conexión ya guardada cuyo aviso falló; reintentar solo actualiza la vista. */
  savedEdge?: Edge;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export function ConnectSheet(props: ConnectSheetProps) {
  if (!props.visible) return null;
  return <ConnectSheetInner key={`${props.sourceId}:${props.presetTargetId ?? ''}`} {...props} />;
}

function ConnectSheetInner({ onClose, workspaceId, sourceId, presetTargetId, notes, edges, onConnected }: ConnectSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [type, setType] = useState<EdgeType>('relacionada');
  const [swapped, setSwapped] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [error, setError] = useState<ConnectError | null>(null);
  const announce = useAnnounce();

  const source = useMemo(() => notes.find((n) => n.id === sourceId) ?? null, [notes, sourceId]);
  const presetTarget = useMemo(
    () => (presetTargetId ? notes.find((n) => n.id === presetTargetId) ?? null : null),
    [notes, presetTargetId],
  );
  const info = EDGE_TYPE_INFO[type];

  // Resúmenes y texto normalizado se calculan una sola vez por lista de notas.
  const summaries = useMemo(() => {
    const map = new Map<string, NoteSummaryEntry>();
    for (const note of notes) {
      const summary = deriveSummary(note.body);
      map.set(note.id, {
        title: summary.title,
        excerpt: summary.excerpt ? truncate(summary.excerpt, 90) : '',
        search: normalizeText(summary.title + ' ' + note.body),
      });
    }
    return map;
  }, [notes]);

  const connectedIds = useMemo(() => {
    const set = new Set<string>();
    for (const edge of edges) {
      if (edge.sourceId === sourceId) set.add(edge.targetId);
      else if (edge.targetId === sourceId) set.add(edge.sourceId);
    }
    return set;
  }, [edges, sourceId]);

  const candidates = useMemo<CandidateRow[]>(() => {
    if (presetTargetId) return [];
    return notes
      .filter(
        (n) =>
          n.id !== sourceId &&
          (!workspaceId || n.workspaceId === workspaceId) &&
          !connectedIds.has(n.id),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((note) => {
        const summary = summaries.get(note.id);
        return {
          note,
          title: summary?.title ?? 'Nota',
          excerpt: summary?.excerpt ?? '',
          search: summary?.search ?? normalizeText(note.body),
        };
      });
  }, [notes, workspaceId, sourceId, connectedIds, presetTargetId, summaries]);

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return candidates;
    return candidates.filter((row) => row.search.includes(q));
  }, [candidates, query]);

  const visibleCandidates = filtered.slice(0, visibleCount);
  const remaining = Math.max(0, filtered.length - visibleCandidates.length);

  const finishConnect = (edge: Edge) => {
    try {
      announce('Conexión guardada.');
      onConnected(edge);
      onClose();
    } catch (e) {
      setError({
        message: errorMessage(e, 'La conexión se guardó, pero no se pudo actualizar la vista.'),
        savedEdge: edge,
      });
    }
  };

  const connect = async (targetId: string) => {
    if (busyRef.current) return;
    if (targetId === sourceId) {
      setError({ message: 'Una nota no puede conectarse consigo misma.' });
      return;
    }
    if (isConnected(edges, sourceId, targetId)) {
      setError({ message: 'Estas notas ya están conectadas.' });
      return;
    }
    if (!source) {
      setError({ message: 'La nota de origen ya no está disponible.' });
      return;
    }
    if (!notes.some((n) => n.id === targetId)) {
      setError({ message: 'La nota destino ya no está disponible.' });
      return;
    }
    const from = swapped ? targetId : sourceId;
    const to = swapped ? sourceId : targetId;
    busyRef.current = true;
    setBusyId(targetId);
    setError(null);
    try {
      const edge = await addEdge({ workspaceId, sourceId: from, targetId: to, type, provenance: 'manual' });
      selection();
      finishConnect(edge);
    } catch (e) {
      setError({
        message: errorMessage(e, 'No se pudo guardar la conexión.'),
        retryTargetId: targetId,
      });
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const confirmPreset = () => {
    if (!presetTargetId || busyRef.current) return;
    void connect(presetTargetId);
  };

  const retry = () => {
    if (!error || busyRef.current) return;
    if (error.savedEdge) {
      const edge = error.savedEdge;
      setError(null);
      finishConnect(edge);
      return;
    }
    if (error.retryTargetId) void connect(error.retryTargetId);
  };

  const changeQuery = (text: string) => {
    setQuery(text);
    setVisibleCount(PAGE_SIZE);
  };

  const sourceTitle = truncate(summaries.get(sourceId)?.title ?? 'Nota', 34);
  const targetTitle = truncate(summaries.get(presetTargetId ?? '')?.title ?? 'Nota destino', 34);
  const originTitle = swapped ? targetTitle : sourceTitle;
  const destinationTitle = swapped ? sourceTitle : targetTitle;
  const presetIsSelf = !!presetTargetId && presetTargetId === sourceId;
  const presetAlreadyConnected =
    !!presetTargetId && !presetIsSelf && isConnected(edges, sourceId, presetTargetId);
  const presetNotice = presetIsSelf
    ? 'Elige otra nota destino: una nota no puede conectarse consigo misma.'
    : presetAlreadyConnected
      ? 'Estas notas ya tienen una conexión. Selecciona la línea en el lienzo para editarla.'
      : null;
  useAnnounceChange(error?.message ?? presetNotice);

  return (
    <Sheet visible title="Conectar nota" onClose={() => { if (!busyRef.current) onClose(); }} testID="connect-sheet">
      <View style={{ gap: 6 }}>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Tipo de relación</Text>
        <View
          style={[styles.group, { borderColor: c.divider }]}
          accessibilityRole="radiogroup"
          accessibilityLabel="Tipo de relación"
        >
          {EDGE_TYPE_ORDER.map((option, index) => {
            const optInfo = EDGE_TYPE_INFO[option];
            const checked = type === option;
            const hint = optInfo.directed ? 'Con dirección.' : 'Sin dirección.';
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked, disabled: !!busyId }}
                accessibilityLabel={`${optInfo.label}. ${optInfo.description} ${hint}`}
                disabled={!!busyId}
                onPress={() => setType(option)}
                android_ripple={busyId ? undefined : { color: c.subtle }}
                style={({ pressed }) => [
                  styles.radioRow,
                  { borderBottomColor: c.divider, backgroundColor: pressed && !busyId ? c.subtle : 'transparent' },
                  index === EDGE_TYPE_ORDER.length - 1 ? styles.radioRowLast : null,
                ]}
              >
                <View style={[styles.radioOuter, { borderColor: checked ? c.accent : c.controlBorder, borderWidth: checked ? 2 : 1.5 }]}>
                  {checked ? <View style={[styles.radioDot, { backgroundColor: c.accent }]} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.label, { color: busyId ? c.disabledText : c.text }]}>
                    {optInfo.label}
                  </Text>
                  <Text style={[theme.typography.metadata, { color: busyId ? c.disabledText : c.muted, marginTop: 1 }]}>
                    {optInfo.description} {hint}
                  </Text>
                </View>
                {checked ? (
                  <Icon name="check" size={18} color={busyId ? c.disabledIcon : c.accent} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {info.directed ? (
        <View style={[styles.directionBox, { borderColor: c.divider, backgroundColor: c.subtle }]}>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>Dirección</Text>
          <Text style={[theme.typography.label, { color: c.text, marginTop: 2 }]} numberOfLines={3}>
            {`De ${originTitle} a ${destinationTitle}`}
          </Text>
          <Button
            label={presetTargetId ? 'Invertir dirección' : 'Invertir origen y destino'}
            icon="swap"
            variant="ghost"
            disabled={!!busyId}
            onPress={() => setSwapped((s) => !s)}
            style={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8 }}
          />
        </View>
      ) : null}

      {presetNotice ? (
        <Text
          style={[theme.typography.metadata, { color: presetIsSelf ? c.danger : c.muted }]}
          accessibilityLiveRegion="polite"
        >
          {presetNotice}
        </Text>
      ) : null}
      {error ? (
        <View style={styles.errorBox} accessibilityLiveRegion="polite">
          <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>{error.message}</Text>
          {error.retryTargetId || error.savedEdge ? (
            <Button label="Reintentar" variant="ghost" onPress={retry} disabled={!!busyId} style={styles.retryButton} />
          ) : null}
        </View>
      ) : null}

      {presetTargetId ? (
        <View style={{ gap: 8 }}>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            {info.directed ? `${info.label}: de ${originTitle} a ${destinationTitle}` : `${info.label} entre las dos notas seleccionadas.`}
          </Text>
          <Button
            label="Crear conexión"
            icon="link"
            variant="primary"
            disabled={!source || !presetTarget || presetIsSelf || presetAlreadyConnected || !!busyId}
            loading={!!busyId}
            onPress={confirmPreset}
          />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <TextField
            label="Nota destino"
            placeholder="Buscar nota en este espacio"
            accessibilityLabel="Buscar nota destino en este espacio"
            value={query}
            onChangeText={changeQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            editable={!busyId}
            maxLength={80}
          />
          {!source ? (
            <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="polite">
              La nota de origen ya no está disponible.
            </Text>
          ) : null}
          {filtered.length === 0 ? (
            <Text style={[theme.typography.metadata, { color: c.muted }]}>
              {query.trim() ? 'Sin resultados en este espacio.' : 'No hay otras notas disponibles para conectar.'}
            </Text>
          ) : (
            <>
              <Text
                style={[theme.typography.caption, { color: c.muted }]}
                accessibilityLiveRegion="polite"
                testID="connect-count"
              >
                {remaining > 0
                  ? `Mostrando ${visibleCandidates.length} de ${filtered.length} notas.`
                  : `${filtered.length} ${filtered.length === 1 ? 'nota disponible' : 'notas disponibles'}.`}
              </Text>
              {visibleCandidates.map((row) => (
                <RowAction
                  key={row.note.id}
                  label={row.title}
                  description={row.excerpt || undefined}
                  disabled={!!busyId || !source}
                  onPress={() => void connect(row.note.id)}
                  trailing={
                    busyId === row.note.id ? (
                      <ActivityIndicator size="small" color={c.muted} />
                    ) : (
                      <Icon name="chevron-right" size={18} color={busyId || !source ? c.disabledIcon : c.muted} />
                    )
                  }
                />
              ))}
              {remaining > 0 ? (
                <Button
                  label="Mostrar más notas"
                  variant="secondary"
                  disabled={!!busyId}
                  onPress={() => setVisibleCount((count) => count + PAGE_SIZE)}
                  testID="connect-load-more"
                />
              ) : null}
            </>
          )}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  radioRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12,
    minHeight: 52, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  radioRowLast: { borderBottomWidth: 0 },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  directionBox: { borderWidth: 1, borderRadius: 8, padding: 12 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  retryButton: { paddingHorizontal: 10 },
});
