import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { Theme } from '@/design/theme';
import { IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import type { Workspace } from '@/domain/types';

interface CanvasTopBarProps {
  theme: Theme;
  insets: EdgeInsets;
  workspaces: Workspace[];
  workspace: Workspace | null;
  loading: boolean;
  hasError: boolean;
  selectionMode: boolean;
  movingNoteId: string | null;
  connectMode: unknown | null;
  suggestionFlow: unknown | null;
  onOpenWorkspace: () => void;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
}

/** Accesos discretos: espacio activo, búsqueda y acciones del lienzo. */
export function CanvasTopBar({
  theme, insets, workspaces, workspace, loading, hasError,
  selectionMode, movingNoteId, connectMode, suggestionFlow,
  onOpenWorkspace, onOpenSearch, onOpenMenu,
}: CanvasTopBarProps) {
  const c = theme.colors;
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 4, left: insets.left, right: insets.right }]} pointerEvents="box-none">
      {workspaces.length > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Espacio activo: ${workspace?.name ?? 'Personal'}. Cambiar espacio`}
          onPress={onOpenWorkspace}
          disabled={loading}
          accessibilityState={{ disabled: loading }}
          style={({ pressed }) => [styles.workspaceButton, { backgroundColor: pressed ? c.subtle : c.canvas }]}
        >
          <Text style={[theme.typography.label, { color: c.text, fontWeight: '600', flexShrink: 1 }]} numberOfLines={1}>
            {workspace?.name ?? ''}
          </Text>
          <Icon name="chevron-down" size={16} color={c.muted} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }} />
      <IconButton
        icon="search"
        label="Buscar notas"
        onPress={onOpenSearch}
        disabled={loading || hasError || selectionMode || !!movingNoteId || !!connectMode || !!suggestionFlow}
        testID="canvas-search"
        style={{ backgroundColor: c.canvas }}
      />
      <IconButton
        icon="more"
        label="Acciones del lienzo"
        onPress={onOpenMenu}
        color={c.text}
        disabled={loading || hasError}
        testID="open-canvas-menu"
        style={{ backgroundColor: c.canvas }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center',
    paddingLeft: 12, paddingRight: 8, gap: 2,
  },
  workspaceButton: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 8, flexShrink: 1, maxWidth: 240,
  },
});
