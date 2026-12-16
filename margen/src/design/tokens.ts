// Tokens derivados de DESIGN.md (fuente única de verdad visual).
// Monocromía como base; azul solo para foco, acciones, selección y sugerencias.

export interface ColorTokens {
  canvas: string;
  surface: string;
  subtle: string;
  text: string;
  muted: string;
  divider: string;
  controlBorder: string;
  connector: string;
  accent: string;
  accentSoft: string;
  highlight: string;
  onAccent: string;
  danger: string;
  success: string;
  backdrop: string;
  scrim: string;
  /** Superficie de papel para notas en el lienzo (distinta del blanco del lienzo). */
  noteSurface: string;
  /** Línea de hoja muy tenue que separa la nota del lienzo sin parecer un campo de formulario. */
  noteHairline: string;
}

export const lightColors: ColorTokens = {
  canvas: '#FFFFFF',
  surface: '#FFFFFF',
  subtle: '#F5F5F5',
  text: '#171717',
  muted: '#666666',
  divider: '#E5E5E5',
  controlBorder: '#767676',
  connector: '#767676',
  accent: '#0066CC',
  accentSoft: '#EAF3FF',
  highlight: '#FFF0A8',
  onAccent: '#FFFFFF',
  danger: '#B42318',
  success: '#146C43',
  backdrop: 'rgba(23, 23, 23, 0.32)',
  scrim: 'rgba(23, 23, 23, 0.45)',
  noteSurface: '#F7F7F7',
  noteHairline: '#E8E8E8',
};

export const darkColors: ColorTokens = {
  canvas: '#101010',
  surface: '#171717',
  subtle: '#242424',
  text: '#F5F5F5',
  muted: '#B0B0B0',
  divider: '#333333',
  controlBorder: '#929292',
  connector: '#929292',
  accent: '#80BFFF',
  accentSoft: '#182C42',
  highlight: '#604D19',
  onAccent: '#101010',
  danger: '#FFB4AB',
  success: '#83D6A4',
  backdrop: 'rgba(0, 0, 0, 0.55)',
  scrim: 'rgba(0, 0, 0, 0.65)',
  noteSurface: '#1B1B1B',
  noteHairline: '#2C2C2C',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  section: 48,
} as const;

export const radius = {
  none: 0,
  sm: 6,
  md: 8,
  lg: 12,
  sheet: 20,
  full: 999,
} as const;

export const touchTarget = 44;
export const touchTargetAndroid = 48;
/** Pressed feedback retains text contrast on both canvas themes. */
export const controlPressedOpacity = 0.94;

export const motion = {
  feedback: 120,
  transition: 200,
} as const;

export const typography = {
  noteBody: { fontSize: 17, lineHeight: 26, fontWeight: '400' as const },
  noteHeading: { fontSize: 26, lineHeight: 34, fontWeight: '600' as const },
  nodeTitle: { fontSize: 15, lineHeight: 21, fontWeight: '600' as const },
  nodeText: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
  nodeExcerpt: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  metadata: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  code: { fontSize: 14, lineHeight: 21, fontWeight: '400' as const, fontFamily: 'monospace' },
} as const;

// Dimensiones de nodos en unidades de mundo.
export const nodeMetrics = {
  width: 208,
  padding: 12,
  gap: 4,
  minHeight: 76,
  maxTitleLines: 3,
  maxExcerptLines: 2,
  thumbnailHeight: 72,
} as const;
