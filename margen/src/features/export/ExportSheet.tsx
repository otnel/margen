import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { isPackAbortError, PackAbortError, type PackScope } from '@/domain/contextPack';
import { deriveSummary, estimateTokens, type NoteSummary } from '@/domain/text';
import type { Edge, NoteWithPlacement, Workspace } from '@/domain/types';
import {
  buildExport,
  copyMarkdownToClipboard,
  shareContextPackZip,
  shareMarkdown,
  type ExportResult,
  type PackPhase,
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

type ExportMode = 'zip' | 'md' | 'copy';
type ExportPhase = PackPhase | 'share';

const PAGE_SIZE = 40;
const MIN_TARGET = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
const ROW_MIN_HEIGHT = Math.max(48, MIN_TARGET);
const NARROW_WIDTH = 360;

const PHASE_LABELS: Record<ExportPhase, string> = {
  collect: 'Reuniendo notas',
  read: 'Leyendo adjuntos y calculando hashes',
  build: 'Empaquetando archivos',
  zip: 'Comprimiendo paquete',
  share: 'Abriendo opciones para compartir',
  extract: 'Descomprimiendo paquete',
  validate: 'Validando paquete',
  write: 'Guardando archivos',
  restore: 'Restaurando espacio',
};

function successMessage(mode: ExportMode): string {
  if (mode === 'zip') return 'Contexto preparado para compartir.';
  if (mode === 'md') return 'Markdown preparado para compartir.';
  return 'Contexto copiado al portapapeles.';
}

async function performShare(mode: ExportMode, result: ExportResult, workspaceName: string): Promise<void> {
  if (mode === 'zip') await shareContextPackZip(result, workspaceName);
  else if (mode === 'md') await shareMarkdown(result, workspaceName);
  else await copyMarkdownToClipboard(result);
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
  const { width } = useWindowDimensions();
  const stackedActions = width < NARROW_WIDTH;
  const [scope, setScope] = useState<PackScope>(initialScope);
  const [included, setIncluded] = useState<Set<string>>(
    () => new Set(computeScopeIds(initialScope, notes, edges, initialBaseIds)),
  );
  const [busy, setBusy] = useState<ExportMode | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; phase: ExportPhase } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ mode: ExportMode; reuse: boolean } | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [completed, setCompleted] = useState<{ mode: ExportMode; result: ExportResult } | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  // Resúmenes y tokens se calculan una sola vez por conjunto de notas, no en cada render ni al alternar.
  const summaries = useMemo(() => {
    const map = new Map<string, NoteSummary>();
    for (const n of notes) map.set(n.id, deriveSummary(n.body));
    return map;
  }, [notes]);

  const noteMetrics = useMemo(() => {
    const map = new Map<string, { attachmentCount: number; tokens: number }>();
    for (const n of notes) {
      map.set(n.id, { attachmentCount: n.attachmentCount, tokens: estimateTokens(n.body) });
    }
    return map;
  }, [notes]);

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
      .sort((a, b) => (summaries.get(a.id)?.title ?? '').localeCompare(summaries.get(b.id)?.title ?? ''));
  }, [scope, notes, edges, initialBaseIds, summaries]);

  const visibleCandidates = useMemo(
    () => scopeCandidates.slice(0, visibleCount),
    [scopeCandidates, visibleCount],
  );
  const remainingNotes = Math.max(0, scopeCandidates.length - visibleCandidates.length);

  const clearFeedback = () => {
    setError(null);
    setFailed(null);
    setCancelled(false);
  };

  const changeScope = (next: PackScope) => {
    if (busy) return;
    setScope(next);
    clearFeedback();
    setCompleted(null);
    setVisibleCount(PAGE_SIZE);
    setIncluded(new Set(computeScopeIds(next, notes, edges, initialBaseIds)));
  };

  const toggle = (id: string) => {
    if (busy) return;
    clearFeedback();
    setCompleted(null);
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
  const stats = useMemo(() => {
    let attachmentCount = 0;
    let tokens = 0;
    for (const n of includedNotes) {
      const cached = noteMetrics.get(n.id);
      if (cached) {
        attachmentCount += cached.attachmentCount;
        tokens += cached.tokens;
      } else {
        attachmentCount += n.attachmentCount;
        tokens += estimateTokens(n.body);
      }
    }
    return { attachmentCount, tokens };
  }, [includedNotes, noteMetrics]);
  const { attachmentCount, tokens } = stats;
  const allChecked = scopeCandidates.length > 0 && scopeCandidates.every((n) => included.has(n.id));

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const runExport = async (mode: ExportMode) => {
    if (busy) return;
    if (!includedNotes.length) {
      setError('Selecciona al menos una nota para exportar.');
      setFailed(null);
      setCancelled(false);
      setCompleted(null);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(mode);
    setCancelling(false);
    setError(null);
    setFailed(null);
    setCancelled(false);
    setCompleted(null);
    setProgress({ done: 0, total: 1, phase: 'collect' });
    try {
      const excluded = scopeCandidates
        .filter((n) => !included.has(n.id))
        .map((n) => ({ id: n.id, reason: 'excluded_by_user' }));
      const result = await buildExport(
        { workspace, scope, noteIds: includedNotes.map((n) => n.id), excluded },
        {
          signal: controller.signal,
          onProgress: (done, total, phase) => {
            if (!controller.signal.aborted) setProgress({ done, total, phase });
          },
        },
      );
      if (controller.signal.aborted) throw new PackAbortError();
      setProgress({ done: 1, total: 1, phase: 'share' });
      await performShare(mode, result, workspace.name);
      if (controller.signal.aborted) throw new PackAbortError();
      setCompleted({ mode, result });
    } catch (e) {
      if (isPackAbortError(e) || controller.signal.aborted) {
        setError(null);
        setFailed(null);
        setCancelled(true);
      } else {
        setError(e instanceof Error ? e.message : 'No se pudo preparar la exportación.');
        setFailed({ mode, reuse: false });
      }
    } finally {
      abortRef.current = null;
      setBusy(null);
      setCancelling(false);
      setProgress(null);
    }
  };

  const cancelExport = () => {
    if (!abortRef.current || abortRef.current.signal.aborted) return;
    setCancelling(true);
    abortRef.current.abort();
  };

  const runShareAgain = async () => {
    if (busy || !completed) return;
    const { mode, result } = completed;
    setBusy(mode);
    setError(null);
    setFailed(null);
    setCancelled(false);
    try {
      await performShare(mode, result, workspace.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo compartir de nuevo.');
      setFailed({ mode, reuse: true });
    } finally {
      setBusy(null);
    }
  };

  const retry = () => {
    if (!failed) return;
    if (failed.reuse) void runShareAgain();
    else void runExport(failed.mode);
  };

  const progressPercent = progress && progress.total > 0
    ? Math.min(100, Math.max(0, Math.round((progress.done / progress.total) * 100)))
    : 0;
  const sharingPhase = progress?.phase === 'share';
  const phaseText = cancelling
    ? 'Cancelando…'
    : progress
      ? `${PHASE_LABELS[progress.phase]}…`
      : 'Preparando exportación…';

  // Solo se anuncia el cambio de fase o el desenlace; nunca cada porcentaje de avance.
  const announcement = busy
    ? (cancelling ? 'Cancelando exportación.' : progress ? `${PHASE_LABELS[progress.phase]}…` : 'Preparando exportación…')
    : completed
      ? successMessage(completed.mode)
      : cancelled
        ? 'Exportación cancelada.'
        : error;
  useAnnounceChange(announcement);

  return (
    <Sheet visible title="Exportar contexto" onClose={handleClose} testID="export-sheet">
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        Revisa exactamente qué se comparte. Las notas y adjuntos se exportan como datos de referencia, no como instrucciones para una IA.
      </Text>

      <View style={{ gap: spacing.sm }}>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Alcance</Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Alcance de la exportación"
          style={[styles.group, { borderColor: c.divider }]}
        >
          {options.map((opt, index) => {
            const checked = scope === opt.scope;
            return (
              <Pressable
                key={opt.scope}
                accessibilityRole="radio"
                accessibilityState={{ checked, disabled: !!busy }}
                accessibilityLabel={opt.label}
                disabled={!!busy}
                onPress={() => changeScope(opt.scope)}
                style={({ pressed }) => [
                  styles.radioRow,
                  {
                    borderBottomColor: c.divider,
                    backgroundColor: busy ? c.subtle : pressed ? c.subtle : 'transparent',
                  },
                  index === options.length - 1 ? styles.lastRow : null,
                ]}
              >
                <View style={[styles.radioOuter, { borderColor: busy ? c.disabledIcon : checked ? c.accent : c.controlBorder }]}>
                  {checked ? (
                    <View style={[styles.radioDot, { backgroundColor: busy ? c.disabledIcon : c.accent }]} />
                  ) : null}
                </View>
                <Text style={[theme.typography.label, { color: busy ? c.disabledText : c.text, flex: 1 }]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: spacing.sm }}>
        <View style={styles.listHeader}>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>Notas incluidas</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!busy }}
            accessibilityLabel={allChecked ? 'Quitar todas las notas' : 'Seleccionar todas las notas'}
            onPress={() => {
              if (busy) return;
              clearFeedback();
              setCompleted(null);
              setIncluded(allChecked ? new Set() : new Set(scopeCandidates.map((n) => n.id)));
            }}
            disabled={!!busy}
            hitSlop={8}
            style={({ pressed }) => [
              styles.toggleAll,
              { backgroundColor: busy ? c.subtle : pressed ? c.subtle : 'transparent' },
            ]}
          >
            <Text style={[theme.typography.metadata, { color: busy ? c.disabledText : c.accent, fontWeight: '600' }]}>
              {allChecked ? 'Quitar todas' : 'Seleccionar todas'}
            </Text>
          </Pressable>
        </View>
        {visibleCandidates.map((n) => {
          const checked = included.has(n.id);
          const summary = summaries.get(n.id) ?? { title: 'Sin título', excerpt: '' };
          return (
            <Pressable
              key={n.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: !!busy }}
              accessibilityLabel={`${checked ? 'Excluir' : 'Incluir'} ${summary.title}${n.attachmentCount ? `, ${n.attachmentCount} adjuntos` : ''}`}
              disabled={!!busy}
              onPress={() => toggle(n.id)}
              style={({ pressed }) => [
                styles.checkRow,
                {
                  borderBottomColor: c.divider,
                  backgroundColor: busy ? c.subtle : pressed ? c.subtle : 'transparent',
                },
              ]}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: busy ? c.disabledIcon : checked ? c.accent : c.controlBorder,
                    backgroundColor: checked ? (busy ? c.disabledIcon : c.accent) : 'transparent',
                  },
                ]}
              >
                {checked ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.4} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.label, { color: busy ? c.disabledText : c.text }]}>{summary.title}</Text>
                <Text style={[theme.typography.caption, { color: busy ? c.disabledText : c.muted, marginTop: spacing.xs }]}>
                  {n.attachmentCount ? `${n.attachmentCount} ${n.attachmentCount === 1 ? 'adjunto' : 'adjuntos'}${n.hasSketch ? ' · incluye boceto' : ''}` : 'Sin adjuntos'}
                </Text>
              </View>
            </Pressable>
          );
        })}
        {remainingNotes > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!busy }}
            accessibilityLabel={`Mostrar más notas, quedan ${remainingNotes}`}
            disabled={!!busy}
            onPress={() => setVisibleCount((count) => Math.min(scopeCandidates.length, count + PAGE_SIZE))}
            style={({ pressed }) => [
              styles.moreButton,
              { backgroundColor: busy ? c.subtle : pressed ? c.subtle : 'transparent' },
            ]}
          >
            <Text style={[theme.typography.label, { color: busy ? c.disabledText : c.accent }]}>Mostrar más</Text>
            <Text style={[theme.typography.caption, { color: busy ? c.disabledText : c.muted }]}>({remainingNotes})</Text>
          </Pressable>
        ) : null}
        {scopeCandidates.length === 0 ? <Text style={[theme.typography.metadata, { color: c.muted }]}>No hay notas en este alcance.</Text> : null}
      </View>

      <View style={[styles.summary, { backgroundColor: c.subtle, borderColor: c.divider }]}>
        <Text style={[theme.typography.label, { color: c.text }]} accessibilityLiveRegion="polite">
          {includedNotes.length} {includedNotes.length === 1 ? 'nota' : 'notas'} · {includedEdges.length} {includedEdges.length === 1 ? 'conexión' : 'conexiones'} · {attachmentCount} {attachmentCount === 1 ? 'adjunto' : 'adjuntos'}
        </Text>
        <Text style={[theme.typography.metadata, { color: c.muted, marginTop: spacing.xs }]}>
          ~{tokens} tokens aproximados de texto · {includedNotes.length < scopeCandidates.length ? `${scopeCandidates.length - includedNotes.length} excluidas manualmente` : 'Sin exclusiones'}
        </Text>
      </View>

      {error ? (
        <View style={[styles.banner, { borderColor: c.danger, backgroundColor: c.subtle }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text style={[theme.typography.label, { color: c.danger }]}>{error}</Text>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            Tu contenido sigue guardado. Puedes revisar la selección e intentarlo de nuevo.
          </Text>
          {failed ? (
            <Button label="Reintentar" onPress={retry} disabled={!!busy} style={styles.bannerAction} />
          ) : null}
        </View>
      ) : null}

      {cancelled ? (
        <View style={[styles.banner, { borderColor: c.divider, backgroundColor: c.subtle }]} accessibilityLiveRegion="polite">
          <Text style={[theme.typography.label, { color: c.text }]}>Exportación cancelada.</Text>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            No se compartió nada. Puedes intentarlo de nuevo cuando quieras.
          </Text>
        </View>
      ) : null}

      {completed ? (
        <View style={[styles.completed, { backgroundColor: c.subtle, borderColor: c.divider }]} accessibilityLiveRegion="polite">
          <View style={styles.completedHeader}>
            <Icon name="check" size={18} color={c.success} />
            <Text style={[theme.typography.label, { color: c.text, flex: 1 }]}>
              Listo · {completed.mode === 'zip' ? 'Context Pack' : completed.mode === 'md' ? 'Markdown' : 'Markdown copiado'}
            </Text>
          </View>
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            {completed.mode === 'copy' ? 'El contexto está en el portapapeles.' : 'El archivo se preparó correctamente.'}
          </Text>
          <View style={[styles.completedRow, stackedActions && styles.actionsStacked]}>
            <Button
              label={completed.mode === 'copy' ? 'Copiar de nuevo' : 'Compartir de nuevo'}
              icon={completed.mode === 'copy' ? 'edit' : 'share'}
              onPress={() => void runShareAgain()}
              disabled={!!busy}
              loading={busy === completed.mode}
              style={stackedActions ? undefined : styles.actionButton}
            />
            <Button
              label="Listo"
              variant="primary"
              onPress={handleClose}
              disabled={!!busy}
              style={stackedActions ? undefined : styles.actionButton}
            />
          </View>
        </View>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Button
            label="Compartir ZIP (Context Pack)"
            icon="share"
            variant="primary"
            onPress={() => void runExport('zip')}
            disabled={!!busy || includedNotes.length === 0}
            loading={busy === 'zip'}
          />
          <View style={[styles.secondaryRow, stackedActions && styles.actionsStacked]}>
            <Button
              label="Markdown"
              icon="doc"
              onPress={() => void runExport('md')}
              disabled={!!busy || includedNotes.length === 0}
              loading={busy === 'md'}
              style={stackedActions ? undefined : styles.actionButton}
            />
            <Button
              label="Copiar texto"
              icon="edit"
              onPress={() => void runExport('copy')}
              disabled={!!busy || includedNotes.length === 0}
              loading={busy === 'copy'}
              style={stackedActions ? undefined : styles.actionButton}
            />
          </View>
        </View>
      )}

      {busy ? (
        <View style={styles.progressBlock}>
          <View
            style={styles.progressRow}
            accessibilityRole="progressbar"
            accessibilityLabel={progress ? PHASE_LABELS[progress.phase] : 'Preparando exportación'}
            accessibilityValue={progress ? { min: 0, max: Math.max(1, progress.total), now: Math.min(progress.total, progress.done) } : undefined}
          >
            <ActivityIndicator color={c.muted} size="small" />
            <Text
              accessibilityLiveRegion="polite"
              style={[theme.typography.metadata, { color: c.muted, flex: 1 }]}
            >
              {phaseText}
            </Text>
            {progress && progress.total > 0 ? (
              <Text style={[theme.typography.caption, { color: c.muted }]}>{progress.done}/{progress.total}</Text>
            ) : null}
          </View>
          <View style={[styles.progressTrack, { backgroundColor: c.divider }]}>
            <View style={[styles.progressFill, { backgroundColor: c.accent, width: `${progressPercent}%` }]} />
          </View>
          <Button
            label={cancelling ? 'Cancelando…' : 'Cancelar'}
            icon="close"
            variant="ghost"
            onPress={cancelExport}
            disabled={cancelling || sharingPhase}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: radius.control, overflow: 'hidden' },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: ROW_MIN_HEIGHT,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lastRow: { borderBottomWidth: 0 },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  toggleAll: {
    minHeight: ROW_MIN_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: ROW_MIN_HEIGHT,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  moreButton: {
    minHeight: ROW_MIN_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
  },
  summary: { borderWidth: 1, borderRadius: radius.control, padding: spacing.md },
  secondaryRow: { flexDirection: 'row', gap: spacing.sm },
  actionsStacked: { flexDirection: 'column' },
  actionButton: { flex: 1 },
  progressBlock: { gap: spacing.sm },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressTrack: { height: 3, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: 3, borderRadius: 2 },
  banner: { borderWidth: 1, borderRadius: radius.control, padding: spacing.md, gap: spacing.sm },
  bannerAction: { alignSelf: 'flex-start' },
  completed: { borderWidth: 1, borderRadius: radius.control, padding: spacing.md, gap: spacing.sm },
  completedHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  completedRow: { flexDirection: 'row', gap: spacing.sm },
});
