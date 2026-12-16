import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing, withAlpha } from '@/components/interaction';
import { RadioRow } from '@/components/RadioRow';
import { Sheet } from '@/components/Sheet';
import { useTheme } from '@/design/theme';
import {
  controlPressedOpacity,
  iconSizes,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import {
  LENS_META,
  LENS_ORDER,
  type LensId,
  type LensResult,
} from '@/features/lenses/lensPresentation';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export type LensPillResult = Pick<LensResult, 'highlightedCount' | 'totalCount'>;
export type LensSheetResult = Pick<LensResult, 'highlightedCount' | 'totalCount' | 'hint'>;

/** «3 de 10 notas destacadas» (singular si solo hay una nota en el espacio). */
export function lensCountLabel(result: LensPillResult): string {
  const noun = result.totalCount === 1 ? 'nota destacada' : 'notas destacadas';
  return `${result.highlightedCount} de ${result.totalCount} ${noun}`;
}

export function lensPillLabel(lens: LensId, result: LensPillResult): string {
  const meta = LENS_META[lens];
  if (lens === 'explorar') return `Lente: ${meta.label}. Cambiar lente`;
  return `Lente de pensamiento: ${meta.label}. ${lensCountLabel(result)}. Cambiar lente`;
}

export interface LensPillProps {
  lens: LensId;
  result: LensPillResult;
  onPress: () => void;
  disabled?: boolean;
}

/**
 * Chip compacto de la barra superior: icono y nombre de la lente activa, más el
 * recuento de notas destacadas cuando hay una lente distinta de «Explorar».
 * El recuento en texto evita depender solo del color para señalar el estado.
 */
export function LensPill({ lens, result, onPress, disabled = false }: LensPillProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const meta = LENS_META[lens];
  const active = lens !== 'explorar';
  const fg = disabled ? c.disabledText : active ? c.accent : c.text;
  const iconColor = disabled ? c.disabledIcon : active ? c.accent : c.muted;
  const borderColor = disabled ? c.divider : active ? c.accent : c.noteHairline;
  const rippleColor = active
    ? withAlpha(c.accent, theme.scheme === 'dark' ? 0.28 : 0.16)
    : c.divider;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={lensPillLabel(lens, result)}
      accessibilityHint="Abre las lentes de pensamiento para cambiar cómo se destacan las notas"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID="lens-pill"
      android_ripple={disabled ? undefined : { color: rippleColor }}
      style={({ pressed }) => [
        styles.pill,
        {
          minHeight: minimumTarget,
          backgroundColor: disabled
            ? 'transparent'
            : active
              ? c.accentSoft
              : pressed
                ? c.subtle
                : 'transparent',
          borderColor: !disabled && pressed && !active ? c.controlBorder : borderColor,
        },
        pressed && !disabled ? styles.pillPressed : null,
        focusRingStyle(c.accent, focused, -2),
      ]}
    >
      <Icon name={meta.icon} size={iconSizes.sm} color={iconColor} />
      <Text style={[theme.typography.label, { color: fg, flexShrink: 1 }]} numberOfLines={2}>
        {meta.label}
      </Text>
      {active ? (
        <Text
          style={[theme.typography.metadata, { color: disabled ? c.disabledText : c.muted }]}
          numberOfLines={1}
        >
          {`${result.highlightedCount}/${result.totalCount}`}
        </Text>
      ) : null}
    </Pressable>
  );
}

export interface LensSheetProps {
  visible: boolean;
  lens: LensId;
  result: LensSheetResult;
  onSelect: (lens: LensId) => void;
  onClose: () => void;
}

/** Hoja de lentes de pensamiento: cinco modos de percepción sin mover las notas. */
export function LensSheet({ visible, lens, result, onSelect, onClose }: LensSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const active = lens !== 'explorar';
  const hintText = result.hint || lensCountLabel(result);

  return (
    <Sheet visible={visible} title="Lentes de pensamiento" onClose={onClose} testID="lens-sheet">
      <View style={styles.sheet}>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>
          Cambia cómo miras el espacio sin mover tus notas.
        </Text>
        <View
          style={styles.options}
          accessibilityRole="radiogroup"
          accessibilityLabel="Lentes de pensamiento"
        >
          {LENS_ORDER.map((id) => {
            const meta = LENS_META[id];
            const selected = id === lens;
            return (
              <RadioRow
                key={id}
                selected={selected}
                label={meta.label}
                description={meta.description}
                onPress={() => onSelect(id)}
                testID={`lens-option-${id}`}
                trailing={
                  <Icon
                    name={meta.icon}
                    size={iconSizes.md}
                    color={selected ? c.accent : c.muted}
                  />
                }
              />
            );
          })}
        </View>
        {active ? (
          <View style={[styles.result, { borderTopColor: c.divider }]}>
            <Text
              style={[theme.typography.metadata, styles.resultText, { color: c.muted }]}
              accessibilityLabel={`Resultado de la lente: ${hintText}`}
            >
              {hintText}
            </Text>
            <Button
              label="Mostrar todo"
              variant="ghost"
              onPress={() => onSelect('explorar')}
              testID="lens-show-all"
            />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: 'hidden',
    flexShrink: 1,
    maxWidth: 184,
  },
  pillPressed: {
    opacity: controlPressedOpacity,
    transform: [{ scale: 0.98 }],
  },
  sheet: { gap: spacing.md },
  options: { gap: spacing.xs },
  result: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
  resultText: { flex: 1, minWidth: 140 },
});
