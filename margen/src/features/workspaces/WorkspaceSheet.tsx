import React, { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { CenteredModal } from '@/components/CenteredModal';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/Toast';
import type { Workspace } from '@/domain/types';
import { normalizeText } from '@/domain/text';
import { createWorkspace, deleteWorkspace, renameWorkspace } from '@/infrastructure/db/repository';
import { deleteRelativeFiles } from '@/infrastructure/files/fileStore';

interface WorkspaceSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  activeId: string;
  onRefresh: () => Promise<void>;
  onSwitch: (workspaceId: string) => Promise<void>;
}

export function WorkspaceSheet(props: WorkspaceSheetProps) {
  if (!props.visible) return null;
  return <WorkspaceSheetInner {...props} />;
}

function WorkspaceSheetInner({ onClose, workspaces, activeId, onRefresh, onSwitch }: WorkspaceSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { showToast } = useToast();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const switching = useRef(false);

  const shown = useMemo(() => {
    const q = normalizeText(filter.trim());
    if (!q) return workspaces;
    return workspaces.filter((w) => normalizeText(w.name).includes(q));
  }, [workspaces, filter]);

  const handleCreate = async () => {
    if (busy || switching.current) return;
    const name = newName.trim();
    if (!name) {
      setError('Escribe un nombre para el espacio.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ws = await createWorkspace(name);
      await onRefresh();
      setNewName('');
      showToast(`Espacio "${ws.name}" creado.`);
      await onSwitch(ws.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el espacio.');
    } finally {
      setBusy(false);
    }
  };

  const startRename = (ws: Workspace) => {
    if (busy || switching.current) return;
    setEditingId(ws.id);
    setEditName(ws.name);
    setError(null);
  };

  const handleRename = async () => {
    if (!editingId || busy || switching.current) return;
    const name = editName.trim();
    if (!name) {
      setError('El nombre no puede estar vacío.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await renameWorkspace(editingId, name);
      await onRefresh();
      setEditingId(null);
      showToast('Nombre actualizado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo renombrar.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (ws: Workspace) => {
    if (busy || switching.current) return;
    Alert.alert(
      'Eliminar espacio',
      `Se eliminarán "${ws.name}" y todas sus notas, conexiones, adjuntos y bocetos. Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar espacio',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            setError(null);
            try {
              const { localUris } = await deleteWorkspace(ws.id);
              deleteRelativeFiles(localUris);
              await onRefresh();
              if (ws.id === activeId) {
                const next = workspaces.find((w) => w.id !== ws.id);
                if (next) await onSwitch(next.id);
              }
              showToast('Espacio eliminado.');
            } catch (e) {
              setError(e instanceof Error ? e.message : 'No se pudo eliminar el espacio.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <CenteredModal visible title="Espacios" onClose={() => { if (!busy && !switching.current) onClose(); }} testID="workspace-sheet">
      <Text style={[theme.typography.metadata, { color: c.muted }]}>
        Elige un espacio o crea uno nuevo. Cada uno guarda sus propias notas, conexiones y adjuntos.
      </Text>
      {workspaces.length > 5 ? (
        <TextField placeholder="Buscar espacio" value={filter} onChangeText={setFilter} autoCapitalize="none" />
      ) : null}
      <View style={styles.options}>
        {shown.map((ws) => {
          const active = ws.id === activeId;
          if (editingId === ws.id) {
            return (
              <View key={ws.id} style={[styles.editBox, { borderColor: c.divider, backgroundColor: c.subtle }]}>
                <TextField label="Nombre del espacio" value={editName} onChangeText={setEditName} autoFocus maxLength={60} />
                <View style={styles.editActions}>
                  <Button label="Cancelar" variant="ghost" onPress={() => setEditingId(null)} disabled={busy} />
                  <Button label="Guardar" variant="primary" onPress={handleRename} disabled={busy} loading={busy} />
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
                accessibilityLabel={`${ws.name}${active ? ', espacio activo' : ''}. Cambiar a este espacio.`}
                accessibilityState={{ checked: active, disabled: busy }}
                disabled={busy}
                onPress={async () => {
                  if (busy || switching.current) return;
                  if (active) { onClose(); return; }
                  switching.current = true;
                  setBusy(true);
                  setError(null);
                  try {
                    await onSwitch(ws.id);
                    onClose();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'No se pudo cambiar de espacio.');
                  } finally {
                    switching.current = false;
                    setBusy(false);
                  }
                }}
                style={({ pressed }) => [styles.optionMain, { backgroundColor: pressed ? c.subtle : 'transparent' }]}
              >
                <View style={[styles.radioOuter, { borderColor: active ? c.accent : c.controlBorder }]}>
                  {active ? <View style={[styles.radioDot, { backgroundColor: c.accent }]} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.label, { color: c.text, fontSize: 16 }]} numberOfLines={1}>{ws.name}</Text>
                  {active ? <Text style={[theme.typography.metadata, { color: c.accent, marginTop: 2 }]}>Activo</Text> : null}
                </View>
                {active ? <Icon name="check" size={20} color={c.accent} /> : null}
              </Pressable>
              <IconButton icon="edit" label={`Renombrar ${ws.name}`} size={38} iconSize={18} onPress={() => startRename(ws)} disabled={busy} />
              {!active ? (
                <IconButton icon="trash" label={`Eliminar ${ws.name}`} size={38} iconSize={18} color={c.danger} onPress={() => confirmDelete(ws)} disabled={busy} />
              ) : null}
            </View>
          );
        })}
        {shown.length === 0 ? <Text style={[theme.typography.metadata, { color: c.muted, paddingVertical: 8 }]}>Sin espacios que coincidan.</Text> : null}
      </View>

      {error ? <Text style={[theme.typography.metadata, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}
      <View style={[styles.createBox, { borderColor: c.divider, backgroundColor: c.subtle }]}>
        <TextField
          label="Nuevo espacio"
          placeholder="Nombre del espacio"
          value={newName}
          onChangeText={(v) => { setNewName(v); setError(null); }}
          maxLength={60}
          onSubmitEditing={handleCreate}
          returnKeyType="done"
        />
        <Button label="Crear espacio" icon="plus" variant="primary" onPress={handleCreate} disabled={busy || !newName.trim()} loading={busy && !!newName.trim()} />
      </View>
    </CenteredModal>
  );
}

const styles = StyleSheet.create({
  options: { gap: 8 },
  option: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, minHeight: 56, paddingRight: 4, overflow: 'hidden',
  },
  optionMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: 12, paddingVertical: 8 },
  radioOuter: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  editBox: { padding: 12, gap: 8, borderWidth: 1, borderRadius: 12 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  createBox: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 },
});
