import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, radius, spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';

export interface FloatingPanelProps {
  children: React.ReactNode;
  /** `flow` no posiciona; el resto ancla la capa a un borde del lienzo. */
  position?: 'flow' | 'bottom' | 'top' | 'center';
  /** Margen horizontal mínimo además de las safe areas. */
  horizontalInset?: number;
  /** Separación adicional respecto al borde seguro inferior/superior. */
  bottomOffset?: number;
  topOffset?: number;
  /** Sobrescriben las safe areas laterales/superiores/inferiores. */
  insetsLeft?: number;
  insetsRight?: number;
  insetsBottom?: number;
  insetsTop?: number;
  maxWidth?: number;
  padding?: number;
  style?: StyleProp<ViewStyle>;
  panelStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityLiveRegion?: 'none' | 'polite' | 'assertive';
  testID?: string;
}

/**
 * Tarjeta flotante del lienzo: superficie blanca del tema, hairline `noteHairline`,
 * radio 14, padding cómodo y ancho máximo 520. Respeta las safe areas por sí sola y
 * acepta insets explícitos cuando el llamador ya los calcula.
 */
export function FloatingPanel({
  children,
  position = 'flow',
  horizontalInset = spacing.lg,
  bottomOffset = 0,
  topOffset = 0,
  insetsLeft,
  insetsRight,
  insetsBottom,
  insetsTop,
  maxWidth = layout.sheetMaxWidth,
  padding = spacing.lg,
  style,
  panelStyle,
  accessibilityLabel,
  accessibilityLiveRegion,
  testID,
}: FloatingPanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const left = insetsLeft ?? Math.max(insets.left, horizontalInset);
  const right = insetsRight ?? Math.max(insets.right, horizontalInset);
  const bottom = (insetsBottom ?? Math.max(insets.bottom, spacing.md)) + bottomOffset;
  const top = (insetsTop ?? Math.max(insets.top, spacing.md)) + topOffset;

  const card = (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityLiveRegion={accessibilityLiveRegion}
      style={[
        styles.panel,
        {
          backgroundColor: c.surface,
          borderColor: c.noteHairline,
          borderRadius: radius.note,
          padding,
          maxWidth,
        },
        panelStyle,
      ]}
    >
      {children}
    </View>
  );

  if (position === 'flow') {
    return (
      <View pointerEvents="box-none" style={[styles.flow, style]}>
        {card}
      </View>
    );
  }

  if (position === 'bottom') {
    return (
      <View
        pointerEvents="box-none"
        style={[
          styles.absoluteEdge,
          { bottom, paddingLeft: left, paddingRight: right },
          style,
        ]}
      >
        {card}
      </View>
    );
  }

  if (position === 'top') {
    return (
      <View
        pointerEvents="box-none"
        style={[
          styles.absoluteEdge,
          { top, paddingLeft: left, paddingRight: right },
          style,
        ]}
      >
        {card}
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.absoluteCenter,
        { paddingTop: top, paddingBottom: bottom, paddingLeft: left, paddingRight: right },
        style,
      ]}
    >
      {card}
    </View>
  );
}

const styles = StyleSheet.create({
  flow: { width: '100%', alignItems: 'center' },
  absoluteEdge: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  absoluteCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    width: '100%',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
