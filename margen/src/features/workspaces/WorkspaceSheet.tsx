import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import { Button, IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { CenteredModal } from '@/components/CenteredModal';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/Toast';
import { useDialog } from '@/components/Dialog';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { selection } from '@/design/haptics';
import type { Workspace } from '@/domain/types';
import { normalizeText } from '@/domain/text';
import { createWorkspace, deleteWorkspace, renameWorkspace } from '@/infrastructure/db/repository';
import { deleteRelativeFiles } from '@/infrastructure/files/fileStore';

const MIN_TARGET = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
const ACTION_TARGET = Math.max(MIN_TARGET, touchTargetAndroid);

interface WorkspaceSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  activeId: string;
  onRefresh: () => Promise<void>;
  onSwitch: (workspaceId: string) => Promise<void>;
}

type PendingAction = 'create' | 'rename' | 'switch';

type RetryAction =
  | { kind: 'create' }
  | { kind: 'rename' }
  | { kind: 'switch'; workspace: Workspace; refresh: boolean }
  | { kind: 'finish-create'; workspace: Workspace };

interface ErrorState {
  message: string;
  retry?: RetryAction;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export function WorkspaceSheet(props: WorkspaceSheetProps) {
  if (!props.visible) return null;
  return <WorkspaceSheetInner {...props} />;
}

function WorkspaceSheetInner({ onClose, workspaces, activeId, onRefresh, onSwitch }: WorkspaceSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { showToast } = useToast();
  const dialog = useDialog();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<ErrorState | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const busyRef = useRef(false);
  const switching = useRef(false);
  const busy = pending !== null;
  useAnnounceChange(error?.message);

  const begin = (action: PendingAction) => {
    busyRef.current = true;
    setPending(action);
  };
  const end = () => {
    busyRef.current = false;
    setPending(null);
  };

  const shown = useMemo(() => {
    const q = normalizeText(filter.trim());
    if (!q) return workspaces;
    return workspaces.filter((w) => normalizeText(w.name).includes(q));
  }, [workspaces, filter]);

  const switchTo = async (ws: Workspace, refresh = false) => {
    if (busyRef.current || switching.current) return;
    switching.current = true;
    begin('switch');
    setError(null);
    try {
      if (refresh) await onRefresh();
      await onSwitch(ws.id);
      selection();
      onClose();
    } catch (e) {
      setError({
        message: errorMessage(e, 'No se pudo cambiar de espacio.'),
        retry: { kind: 'switch', workspace: ws, refresh },
      });
    } finally {
      switching.current = false;
      end();
    }
  };

  const finishCreate = async (ws: Workspace) => {
    try {
      await onRefresh();
      setNewName('');
      await onSwitch(ws.id);
      showToast(`Espacio "${ws.name}" creado.`);
      selection();
      onClose();
    } catch (e) {
      setError({
        message: errorMessage(e, 'El espacio se creó, pero no se pudo abrir.'),
        retry: { kind: 'finish-create', workspace: ws },
      });
    }
  };

  const handleCreate = async () => {
    if (busyRef.current || switching.current) return;
    const name = newName.trim();
    if (!name) {
      setError({ message: 'Escribe un nombre para el espacio.' });
      return;
    }
    begin('create');
    setError(null);
    try {
      const ws = await createWorkspace(name);
      await finishCreate(ws);
    } catch (e) {
      setError({
        message: errorMessage(e, 'No se pudo crear el espacio.'),
        retry: { kind: 'create' },
      });
    } finally {
      end();
    }
  };

  const retryFinishCreate = async (ws: Workspace) => {
    if (busyRef.current || switching.current) return;
    begin('switch');
    setError(null);
    try {
      await finishCreate(ws);
    } finally {
      end();
    }
  };

  const startRename = (ws: Workspace) => {
    if (busyRef.current || switching.current) return;
    setEditingId(ws.id);
    setEditName(ws.name);
    setError(null);
  };

  const handleRename = async () => {
    if (!editingId || busyRef.current || switching.current) return;
    const name = editName.trim();
    if (!name) {
      setError({ message: 'El nombre no puede estar vacío.' });
      return;
    }
    begin('rename');
    setError(null);
    try {
      await renameWorkspace(editingId, name);
      await onRefresh();
      setEditingId(null);
      showToast('Nombre actualizado.');
    } catch (e) {
      setError({
        message: errorMessage(e, 'No se pudo renombrar.'),
        retry: { kind: 'rename' },
      });
    } finally {
      end();
    }
  };

  const confirmDelete = (ws: Workspace) => {
    if (busyRef.current || switching.current) return;
    let deleted = false;
    dialog.confirm({
      title: 'Eliminar espacio',
      message: `Se eliminarán "${ws.name}" y todas sus notas, conexiones, adjuntos y bocetos. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar espacio',
      destructive: true,
      onConfirm: async () => {
        if (!deleted) {
          const { localUris } = await deleteWorkspace(ws.id);
          deleteRelativeFiles(localUris);
          deleted = true;
        }
        await onRefresh();
        if (ws.id === activeId) {
          const next = workspaces.find((w) => w.id !== ws.id);
          if (next) await onSwitch(next.id);
        }
        showToast('Espacio eliminado.');
      },
    });
  };

  const selectWorkspace = (ws: Workspace) => {
    if (busyRef.current || switching.current) return;
    if (ws.id === activeId) {
      onClose();
      return;
    }
    void switchTo(ws);
  };

  const retry = () => {
    const action = error?.retry;
    if (!action) return;
    if (action.kind === 'create') void handleCreate();
    else if (action.kind === 'rename') void handleRename();
    else if (action.kind === 'switch') void switchTo(action.workspace, action.refresh);
    else void retryFinishCreate(action.workspace);
  };

  return (
    <CenteredModal
      visible
      title="Espacios"
      onClose={() => {
        if (!busyRef.current && !switching.current) onClose();
      }}
      testID="workspace-sheet"
    >
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        Elige un espacio o crea uno nuevo. Cada uno guarda sus propias notas, conexiones y adjuntos.
      </Text>
      {workspaces.length > 5 ? (
        <TextField
          placeholder="Buscar espacio"
          accessibilityLabel="Buscar espacio"
          value={filter}
          onChangeText={setFilter}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
      ) : null}
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Espacios">
        {shown.map((ws) => {
          const active = ws.id === activeId;
          if (editingId === ws.id) {
            return (
              <View key={ws.id} style={[styles.editBox, { borderColor: c.divider, backgroundColor: c.subtle }]}>
                <TextField
                  label="Nombre del espacio"
                  value={editName}
                  onChangeText={setEditName}
                  autoFocus
                  maxLength={60}
                  editable={!busy}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleRename()}
                />
                <View style={styles.editActions}>
                  <Button
                    label="Cancelar"
                    variant="ghost"
                    onPress={() => {
                      setEditingId(null);
                      setError(null);
                    }}
                    disabled={busy}
                  />
                  <Button
                    label="Guardar"
                    variant="primary"
                    onPress={() => void handleRename()}
                    disabled={busy}
                    loading={pending === 'rename'}
                  />
                </View>
              </View>
            );
          }
          return (
            <View
              key={ws.id}
              style={[
                styles.option,
                { borderColor: active ? c.accent : c.divider, backgroundColor: active ? c.accentSoft : c.surface },
              ]}
            >
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={`${ws.name}${active ? ', espacio activo' : ''}. ${active ? 'Cerrar espacios.' : 'Cambiar a este espacio.'}`}
                accessibilityState={{ checked: active, disabled: busy }}
                disabled={busy}
                onPress={() => selectWorkspace(ws)}
                android_ripple={busy ? undefined : { color: c.subtle }}
                style={({ pressed }) => [styles.optionMain, { backgroundColor: pressed && !busy ? c.subtle : 'transparent' }]}
              >
                <View style={[styles.radioOuter, { borderColor: active ? (busy ? c.disabledIcon : c.accent) : c.controlBorder }]}>
                  {active ? <View style={[styles.radioDot, { backgroundColor: busy ? c.disabledIcon : c.accent }]} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.rowLabel, { color: busy ? c.disabledText : c.text }]} numberOfLines={2}>{ws.name}</Text>
                  {active ? <Text style={[theme.typography.metadata, { color: busy ? c.disabledText : c.accent, marginTop: 2 }]}>Activo</Text> : null}
                </View>
                {active ? <Icon name="check" size={20} color={busy ? c.disabledIcon : c.accent} /> : null}
              </Pressable>
              <IconButton
                icon="edit"
                label={`Renombrar ${ws.name}`}
                size={ACTION_TARGET}
                iconSize={18}
                onPress={() => startRename(ws)}
                disabled={busy}
              />
              {!active ? (
                <IconButton
                  icon="trash"
                  label={`Eliminar ${ws.name}`}
                  size={ACTION_TARGET}
                  iconSize={18}
                  color={c.danger}
                  onPress={() => confirmDelete(ws)}
                  disabled={busy}
                />
              ) : null}
            </View>
          );
        })}
        {shown.length === 0 ? (
          <Text style={[theme.typography.metadata, { color: c.muted, paddingVertical: 8 }]}>Sin espacios que coincidan.</Text>
        ) : null}
      </View>

      {pending === 'switch' ? (
        <View style={styles.status} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={c.muted} />
          <Text style={[theme.typography.metadata, { color: c.muted }]}>Cambiando de espacio…</Text>
        </View>
      ) : null}
      {error ? (
        <View style={styles.errorBox} accessibilityLiveRegion="polite">
          <Text style={[theme.typography.metadata, { color: c.danger, flex: 1 }]}>{error.message}</Text>
          {error.retry ? (
            <Button label="Reintentar" variant="ghost" onPress={retry} disabled={busy} style={styles.retryButton} />
          ) : null}
        </View>
      ) : null}
      <View style={[styles.createBox, { borderColor: c.divider, backgroundColor: c.subtle }]}>
        <TextField
          label="Nuevo espacio"
          placeholder="Nombre del espacio"
          value={newName}
          onChangeText={(v) => {
            setNewName(v);
            if (error && !error.retry) setError(null);
          }}
          maxLength={60}
          editable={!busy}
          onSubmitEditing={() => void handleCreate()}
          returnKeyType="done"
        />
        <Button
          label="Crear espacio"
          icon="plus"
          variant="primary"
          onPress={() => void handleCreate()}
          disabled={busy || !newName.trim()}
          loading={pending === 'create'}
        />
      </View>
    </CenteredModal>
  );
}

const styles = StyleSheet.create({
  options: { gap: 8 },
  option: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingRight: 2, overflow: 'hidden',
  },
  optionMain: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10,
    minHeight: Math.max(54, MIN_TARGET + 6), paddingHorizontal: 12, paddingVertical: 8,
  },
  radioOuter: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  editBox: { padding: 12, gap: 8, borderWidth: 1, borderRadius: 12 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  retryButton: { paddingHorizontal: 10 },
  createBox: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 },
});
