import React from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { useTheme } from '@/design/theme';
import {
  controlPressedOpacity,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import { truncate } from '@/domain/text';
import type { TextSelection } from './useNoteDocument';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

/** Devuelve el fragmento seleccionado (sin recortar) solo si tiene texto visible. */
export function selectedFragment(body: string, selection: TextSelection | null | undefined): string | null {
  if (!selection) return null;
  const start = Math.max(0, Math.min(selection.start, selection.end));
  const end = Math.min(body.length, Math.max(selection.start, selection.end));
  if (!(end > start)) return null;
  const text = body.slice(start, end);
  return text.trim() ? text : null;
}

/** Vista previa de una línea: colapsa espacios y acota el texto sin romper grafemas. */
export function selectionPreview(fragment: string): string {
  return truncate(fragment.replace(/\s+/g, ' ').trim(), 80);
}

export interface DetachActionBarProps {
  /** Texto seleccionado vigente; solo se muestra si tiene contenido visible. */
  fragment: string;
  busy?: boolean;
  onDetach: () => void;
  testID?: string;
}

/**
 * Acción contextual discreta para extraer la selección a una nota nueva enlazada.
 * Píldora no modal sobre la fila contextual; una sola acción para no competir con
 * la escritura. La vista previa es silenciosa para lectores de pantalla.
 */
export function DetachActionBar({
  fragment,
  busy = false,
  onDetach,
  testID = 'detach-action-bar',
}: DetachActionBarProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const preview = selectionPreview(fragment);

  if (!preview) return null;

  const fg = busy ? c.disabledText : c.accent;
  return (
    <View style={styles.wrap}>
      <View style={[styles.pill, { backgroundColor: c.surface, borderColor: c.noteHairline }]}>
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={styles.previewWrap}
        >
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[theme.typography.caption, styles.preview, { color: c.muted }]}
          >
            {preview}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Desprender en nota nueva"
          accessibilityHint="Crea una nota nueva con el texto seleccionado y una referencia a esta nota"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={onDetach}
          onFocus={onFocus}
          onBlur={onBlur}
          testID={testID}
          android_ripple={busy ? undefined : { color: c.accentSoft }}
          style={({ pressed }) => {
            const active = pressed && !busy;
            return [
              styles.action,
              { minHeight: minimumTarget },
              active ? { backgroundColor: c.accentSoft, opacity: controlPressedOpacity } : null,
              focused ? styles.focusOverflow : null,
              focusRingStyle(c.accent, focused),
            ];
          }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={c.accent} />
          ) : (
            <Icon name="expand" size={theme.iconSizes.lg} color={fg} />
          )}
          <Text style={[theme.typography.label, styles.label, { color: fg }]}>
            {busy ? 'Desprendiendo…' : 'Desprender en nota nueva'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: spacing.xs },
  pill: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 24,
    borderWidth: 1,
    marginBottom: 10,
  },
  previewWrap: { paddingHorizontal: spacing.xs },
  preview: { textAlign: 'center' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  focusOverflow: { overflow: 'visible' },
  label: { flexShrink: 1, textAlign: 'center' },
});
