import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { darkColors, lightColors, motion, radius, spacing, touchTarget, typography, type ColorTokens } from './tokens';

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  touchTarget: number;
  motion: typeof motion;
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
  };
}

/** Sigue el esquema de color del sistema (modo oscuro incluido). */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  return useMemo(() => buildTheme(scheme === 'dark' ? 'dark' : 'light'), [scheme]);
}

export { lightColors, darkColors, spacing, radius, typography, touchTarget, motion };
