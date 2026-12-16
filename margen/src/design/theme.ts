import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import {
  darkColors,
  iconSizes,
  iconStroke,
  layout,
  lightColors,
  motion,
  nodeMetrics,
  radius,
  spacing,
  touchTarget,
  typography,
  type ColorTokens,
} from './tokens';

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  touchTarget: number;
  motion: typeof motion;
  iconSizes: typeof iconSizes;
  iconStroke: typeof iconStroke;
  layout: typeof layout;
  nodeMetrics: typeof nodeMetrics;
}

export function buildTheme(scheme: 'light' | 'dark'): Theme {
  return {
    scheme,
    colors: scheme === 'dark' ? darkColors : lightColors,
    spacing,
    radius,
    typography,
    touchTarget,
    motion,
    iconSizes,
    iconStroke,
    layout,
    nodeMetrics,
  };
}

/** Sigue el esquema de color del sistema (modo oscuro incluido). */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  return useMemo(() => buildTheme(scheme === 'dark' ? 'dark' : 'light'), [scheme]);
}

export {
  lightColors,
  darkColors,
  spacing,
  radius,
  typography,
  touchTarget,
  motion,
  iconSizes,
  iconStroke,
  layout,
  nodeMetrics,
};
