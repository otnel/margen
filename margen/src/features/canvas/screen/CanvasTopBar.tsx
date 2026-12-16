import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { Theme } from '@/design/theme';
import { iconSizes, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import type { Workspace } from '@/domain/types';
import { LENS_META, type LensId } from '@/features/lenses/lensPresentation';
import { LensPill } from './LensControl';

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
  lens: LensId;
  lensHighlightCount: number;
  lensTotal: number;
  onOpenLens: () => void;
  onOpenWorkspace: () => void;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
}

/** Accesos discretos: lente activa, espacio activo, búsqueda y acciones del lienzo. */
export function CanvasTopBar({
  theme, insets, workspaces, workspace, loading, hasError,
  selectionMode, movingNoteId, connectMode, suggestionFlow,
  lens, lensHighlightCount, lensTotal, onOpenLens,
  onOpenWorkspace, onOpenSearch, onOpenMenu,
}: CanvasTopBarProps) {
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const actionTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
  // Reserva el ancho aproximado de la píldora de lente (crece con el texto ampliado)
  // además de las dos acciones de icono, huecos y safe areas.
  const scale = Math.max(1, fontScale);
  const lensActive = lens !== 'explorar';
  const lensLabelWidth = LENS_META[lens].label.length
    * theme.typography.label.fontSize * 0.62 * scale;
  const lensCountWidth = lensActive
    ? `${lensHighlightCount}/${lensTotal}`.length
      * theme.typography.metadata.fontSize * 0.62 * scale
    : 0;
  const lensReserve = Math.min(
    196,
    Math.max(
      112,
      spacing.md * 2 + iconSizes.sm + spacing.xs + lensLabelWidth
        + (lensActive ? spacing.xs + lensCountWidth : 0),
    ),
  );
  const workspaceMaxWidth = Math.max(
    80,
    Math.min(
      240,
      windowWidth - insets.left - insets.right - actionTarget * 2 - 40 - lensReserve - spacing.xs,
    ),
  );
  return (
    <View style={[styles.topBar, { backgroundColor: c.canvas, paddingTop: insets.top + 4, paddingBottom: spacing.xs, paddingLeft: Math.max(insets.left, spacing.sm), paddingRight: Math.max(insets.right, spacing.sm) }]} pointerEvents="box-none">
      <LensPill
        lens={lens}
        result={{ highlightedCount: lensHighlightCount, totalCount: lensTotal }}
        onPress={onOpenLens}
        disabled={loading || hasError}
      />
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
            { maxWidth: workspaceMaxWidth, backgroundColor: pressed && !loading ? c.subtle : 'transparent' },
            focusRingStyle(c.accent, focused, -2),
          ]}
        >
          <Text
            style={[theme.typography.searchTitle, { color: loading ? c.disabledText : c.text, flexShrink: 1 }]}
            numberOfLines={2}
          >
            {workspace?.name ?? ''}
          </Text>
          <Icon name="chevron-down" size={16} color={loading ? c.disabledIcon : c.muted} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }} />
      <IconButton
        icon="search"
        label="Buscar notas"
        variant="plain"
        onPress={onOpenSearch}
        disabled={loading || hasError || selectionMode || !!movingNoteId || !!connectMode || !!suggestionFlow}
        testID="canvas-search"
      />
      <IconButton
        icon="more"
        label="Acciones del lienzo"
        variant="plain"
        onPress={onOpenMenu}
        disabled={loading || hasError}
        testID="open-canvas-menu"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute', left: 0, right: 0, top: 0, zIndex: 20, flexDirection: 'row', alignItems: 'center',
    paddingLeft: spacing.sm, paddingRight: spacing.sm, gap: spacing.xs,
  },
  workspaceButton: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radius.control, flexShrink: 1, maxWidth: 240, overflow: 'hidden',
  },
});
