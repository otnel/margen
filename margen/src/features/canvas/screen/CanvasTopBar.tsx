import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { Theme } from '@/design/theme';
import { radius } from '@/design/tokens';
import { IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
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
  const { focused, onFocus, onBlur } = useFocusRing();
  const { width: windowWidth } = useWindowDimensions();
  // Reserve room for the two icon actions and safe areas; grow with large text.
  const workspaceMaxWidth = Math.max(96, Math.min(240, windowWidth - insets.left - insets.right - 112));
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 4, left: insets.left, right: insets.right }]} pointerEvents="box-none">
      {workspaces.length > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Espacio activo: ${workspace?.name ?? 'Personal'}. Cambiar espacio`}
          onPress={onOpenWorkspace}
          onFocus={onFocus}
          onBlur={onBlur}
          disabled={loading}
          accessibilityState={{ disabled: loading }}
          android_ripple={loading ? undefined : { color: c.subtle }}
          style={({ pressed }) => [
            styles.workspaceButton,
            { maxWidth: workspaceMaxWidth, backgroundColor: pressed && !loading ? c.subtle : c.canvas },
            focusRingStyle(c.accent, focused, -2),
          ]}
        >
          <Text style={[theme.typography.label, { color: loading ? c.disabledText : c.text, fontWeight: '600', flexShrink: 1 }]} numberOfLines={2}>
            {workspace?.name ?? ''}
          </Text>
          <Icon name="chevron-down" size={16} color={loading ? c.disabledIcon : c.muted} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }} />
      <IconButton
        icon="search"
        label="Buscar notas"
        variant="canvas"
        onPress={onOpenSearch}
        disabled={loading || hasError || selectionMode || !!movingNoteId || !!connectMode || !!suggestionFlow}
        testID="canvas-search"
      />
      <IconButton
        icon="more"
        label="Acciones del lienzo"
        variant="canvas"
        onPress={onOpenMenu}
        disabled={loading || hasError}
        testID="open-canvas-menu"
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
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: radius.control, flexShrink: 1, maxWidth: 240, overflow: 'hidden',
  },
});
