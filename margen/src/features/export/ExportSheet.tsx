import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import type { PackScope } from '@/domain/contextPack';
import { deriveSummary, estimateTokens } from '@/domain/text';
import type { Edge, NoteWithPlacement, Workspace } from '@/domain/types';
import {
  buildExport,
  copyMarkdownToClipboard,
  shareContextPackZip,
  shareMarkdown,
} from '@/infrastructure/export/packService';

interface ExportSheetProps {
  visible: boolean;
  onClose: () => void;
  workspace: Workspace;
  notes: NoteWithPlacement[];
  edges: Edge[];
  initialScope: PackScope;
  initialBaseIds: string[];
}

interface ScopeOption {
  scope: PackScope;
  label: string;
}

function computeScopeIds(
  target: PackScope,
  notes: NoteWithPlacement[],
  edges: Edge[],
  baseIds: string[],
): string[] {
  const existing = new Set(notes.map((n) => n.id));
  if (target === 'workspace') return notes.map((n) => n.id);
  if (target === 'selection') return baseIds.filter((id) => existing.has(id));
  if (target === 'note') return baseIds.filter((id) => existing.has(id)).slice(0, 1);
  const bases = new Set(baseIds.filter((id) => existing.has(id)));
  const result = new Set(bases);
  for (const e of edges) {
    if (bases.has(e.sourceId)) result.add(e.targetId);
    if (bases.has(e.targetId)) result.add(e.sourceId);
  }
  return [...result].filter((id) => existing.has(id));
}

export function ExportSheet(props: ExportSheetProps) {
  if (!props.visible) return null;
  return <ExportSheetInner {...props} />;
}

function ExportSheetInner({ onClose, workspace, notes, edges, initialScope, initialBaseIds }: ExportSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { showToast } = useToast();
  const [scope, setScope] = useState<PackScope>(initialScope);
  const [included, setIncluded] = useState<Set<string>>(
    () => new Set(computeScopeIds(initialScope, notes, edges, initialBaseIds)),
  );
  const [busy, setBusy] = useState<'zip' | 'md' | 'copy' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo<ScopeOption[]>(() => {
    const list: ScopeOption[] = [];
    if (initialScope === 'note' || initialScope === 'neighbors') {
      list.push({ scope: 'note', label: 'Solo esta nota' });
      list.push({ scope: 'neighbors', label: 'Esta nota y sus notas conectadas' });
    }
    if (initialScope === 'selection') {
      const count = initialBaseIds.length;
      list.push({ scope: 'selection', label: `Selección (${count} ${count === 1 ? 'nota' : 'notas'})` });
    }
    list.push({ scope: 'workspace', label: `Todo el espacio (${notes.length} ${notes.length === 1 ? 'nota' : 'notas'})` });
    return list;
  }, [initialScope, initialBaseIds, notes.length]);

  const scopeCandidates = useMemo(() => {
    const ids = new Set(computeScopeIds(scope, notes, edges, initialBaseIds));
    return notes
      .filter((n) => ids.has(n.id))
      .sort((a, b) => deriveSummary(a.body).title.localeCompare(deriveSummary(b.body).title));
  }, [scope, notes, edges, initialBaseIds]);

  const changeScope = (next: PackScope) => {
    setScope(next);
    setError(null);
    setIncluded(new Set(computeScopeIds(next, notes, edges, initialBaseIds)));
  };

  const toggle = (id: string) => {
    setError(null);
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const includedNotes = useMemo(() => notes.filter((n) => included.has(n.id)), [notes, included]);
  const includedEdges = useMemo(
    () => edges.filter((e) => included.has(e.sourceId) && included.has(e.targetId)),
    [edges, included],
  );
  const attachmentCount = includedNotes.reduce((sum, n) => sum + n.attachmentCount, 0);
  const tokens = includedNotes.reduce((sum, n) => sum + estimateTokens(n.body), 0);
  const allChecked = scopeCandidates.length > 0 && scopeCandidates.every((n) => included.has(n.id));

  const runExport = async (mode: 'zip' | 'md' | 'copy') => {
    if (!includedNotes.length) {
      setError('Selecciona al menos una nota para exportar.');
      return;
    }
    setBusy(mode);
    setError(null);
    try {
      const excluded = scopeCandidates
        .filter((n) => !included.has(n.id))
        .map((n) => ({ id: n.id, reason: 'excluded_by_user' }));
      const result = await buildExport({ workspace, scope, noteIds: includedNotes.map((n) => n.id), excluded });
      if (mode === 'zip') {
        await shareContextPackZip(result, workspace.name);
        showToast('Contexto preparado para compartir.');
      } else if (mode === 'md') {
        await shareMarkdown(result, workspace.name);
        showToast('Markdown preparado para compartir.');
      } else {
        await copyMarkdownToClipboard(result);
        showToast('Contexto copiado al portapapeles.');
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo preparar la exportación.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet visible title="Exportar contexto" onClose={onClose} testID="export-sheet">
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        Revisa exactamente qué se comparte. Las notas y adjuntos se exportan como datos de referencia, no como instrucciones para una IA.
      </Text>

      <View style={{ gap: 6 }}>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Alcance</Text>
        <View style={[styles.group, { borderColor: c.divider }]}>
          {options.map((opt) => {
            const checked = scope === opt.scope;
            return (
              <Pressable
                key={opt.scope}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                accessibilityLabel={opt.label}
                onPress={() => changeScope(opt.scope)}
                style={({ pressed }) => [styles.radioRow, { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : 'transparent' }]}
              >
                <View style={[styles.radioOuter, { borderColor: checked ? c.accent : c.controlBorder }]}>
                  {checked ? <View style={[styles.radioDot, { backgroundColor: c.accent }]} /> : null}
                </View>
                <Text style={[theme.typography.label, { color: c.text, flex: 1 }]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <View style={styles.listHeader}>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>Notas incluidas</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allChecked ? 'Quitar todas las notas' : 'Seleccionar todas las notas'}
            onPress={() => setIncluded(allChecked ? new Set() : new Set(scopeCandidates.map((n) => n.id)))}
            hitSlop={8}
            style={styles.toggleAll}
          >
            <Text style={[theme.typography.metadata, { color: c.accent, fontWeight: '600' }]}>{allChecked ? 'Quitar todas' : 'Seleccionar todas'}</Text>
          </Pressable>
        </View>
        {scopeCandidates.map((n) => {
          const checked = included.has(n.id);
          const s = deriveSummary(n.body);
          return (
            <Pressable
              key={n.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={`${checked ? 'Incluir' : 'Excluir'} ${s.title}${n.attachmentCount ? `, ${n.attachmentCount} adjuntos` : ''}`}
              onPress={() => toggle(n.id)}
              style={({ pressed }) => [styles.checkRow, { borderBottomColor: c.divider, backgroundColor: pressed ? c.subtle : 'transparent' }]}
            >
              <View style={[styles.checkbox, { borderColor: checked ? c.accent : c.controlBorder, backgroundColor: checked ? c.accent : 'transparent' }]}>
                {checked ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.4} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.label, { color: c.text }]} numberOfLines={2}>{s.title}</Text>
                <Text style={[theme.typography.caption, { color: c.muted, marginTop: 2 }]}>
                  {n.attachmentCount ? `${n.attachmentCount} ${n.attachmentCount === 1 ? 'adjunto' : 'adjuntos'}${n.hasSketch ? ' · incluye boceto' : ''}` : 'Sin adjuntos'}
                </Text>
              </View>
            </Pressable>
          );
        })}
        {scopeCandidates.length === 0 ? <Text style={[theme.typography.metadata, { color: c.muted }]}>No hay notas en este alcance.</Text> : null}
      </View>

      <View style={[styles.summary, { backgroundColor: c.subtle, borderColor: c.divider }]}>
        <Text style={[theme.typography.label, { color: c.text }]} accessibilityLiveRegion="polite">
          {includedNotes.length} {includedNotes.length === 1 ? 'nota' : 'notas'} · {includedEdges.length} {includedEdges.length === 1 ? 'conexión' : 'conexiones'} · {attachmentCount} {attachmentCount === 1 ? 'adjunto' : 'adjuntos'}
        </Text>
        <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}>
          ~{tokens} tokens aproximados de texto · {includedNotes.length < scopeCandidates.length ? `${scopeCandidates.length - includedNotes.length} excluidas manualmente` : 'Sin exclusiones'}
        </Text>
      </View>

      {error ? <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}

      <View style={{ gap: 8 }}>
        <Button
          label={busy === 'zip' ? 'Preparando paquete…' : 'Compartir ZIP (Context Pack)'}
          icon="share"
          variant="primary"
          onPress={() => runExport('zip')}
          disabled={!!busy || includedNotes.length === 0}
          loading={busy === 'zip'}
        />
        <View style={styles.secondaryRow}>
          <Button
            label="Markdown"
            icon="doc"
            onPress={() => runExport('md')}
            disabled={!!busy || includedNotes.length === 0}
            loading={busy === 'md'}
            style={{ flex: 1 }}
          />
          <Button
            label="Copiar texto"
            icon="edit"
            onPress={() => runExport('copy')}
            disabled={!!busy || includedNotes.length === 0}
            loading={busy === 'copy'}
            style={{ flex: 1 }}
          />
        </View>
        {busy ? (
          <View style={styles.progressRow}>
            <ActivityIndicator color={c.muted} size="small" />
            <Text style={[theme.typography.metadata, { color: c.muted }]}>Leyendo adjuntos y calculando hashes…</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 46, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  toggleAll: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  summary: { borderWidth: 1, borderRadius: 8, padding: 12 },
  secondaryRow: { flexDirection: 'row', gap: 8 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
