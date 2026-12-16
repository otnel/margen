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
  /** Texto deshabilitado: ≥4.5:1 sobre canvas, surface y subtle sin usar opacidad global. */
  disabledText: string;
  /** Icono deshabilitado: ≥3:1 sobre canvas, surface y subtle. */
  disabledIcon: string;
  /** Fondo del visor de imagen y otros medios a pantalla completa. */
  mediaBackdrop: string;
  /** Texto e iconos sobre mediaBackdrop. */
  onMedia: string;
  /** Velo suave para atenuar contenido sin ocultarlo. */
  scrimSoft: string;
  /** Velo fuerte para modales y confirmaciones destructivas. */
  scrimStrong: string;
}

export const lightColors: ColorTokens = {
  canvas: '#FCFCFC',
  surface: '#FFFFFF',
  subtle: '#F4F4F4',
  text: '#171717',
  muted: '#666666',
  divider: '#E6E6E6',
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
  noteSurface: '#FFFFFF',
  noteHairline: '#E2E2E2',
  disabledText: '#6B6B6B',
  disabledIcon: '#858585',
  mediaBackdrop: 'rgba(0, 0, 0, 0.92)',
  onMedia: '#FFFFFF',
  scrimSoft: 'rgba(23, 23, 23, 0.24)',
  scrimStrong: 'rgba(23, 23, 23, 0.72)',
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
  noteSurface: '#1A1A1A',
  noteHairline: '#2E2E2E',
  disabledText: '#909090',
  disabledIcon: '#7A7A7A',
  mediaBackdrop: 'rgba(0, 0, 0, 0.94)',
  onMedia: '#F5F5F5',
  scrimSoft: 'rgba(0, 0, 0, 0.40)',
  scrimStrong: 'rgba(0, 0, 0, 0.80)',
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
  control: 8,
  md: 8,
  lg: 12,
  /** Radio de tarjeta flotante / panel (12). */
  card: 12,
  /** Radio de notas en el lienzo (12–16 dp). */
  note: 14,
  sheet: 20,
  /** Radio de píldora / chip totalmente redondeado. */
  pill: 999,
  full: 999,
} as const;

export const touchTarget = 44;
export const touchTargetAndroid = 48;
/** Pressed feedback retains text contrast on both canvas themes. */
export const controlPressedOpacity = 0.94;

export const motion = {
  feedback: 120,
  transition: 200,
  slow: 280,
} as const;

/**
 * Curvas M3 explícitas [x1, y1, x2, y2] para `Easing.bezier` (Reanimated y RN Animated).
 * Las espaciales Standard pueden sobrepasar 1.0 en y1 (rebote ~1.06); el resto
 * permanece en [0, 1]. Se mantienen como datos planos importables sin Reanimated.
 */
export const motionCurves = {
  standard: [0.2, 0, 0, 1],
  standardDecelerate: [0, 0, 0, 1],
  standardAccelerate: [0.3, 0, 1, 1],
  emphasizedDecelerate: [0.05, 0.7, 0.1, 1],
  emphasizedAccelerate: [0.3, 0, 0.8, 0.15],
  feedback: [0.31, 0.94, 0.34, 1],
  transition: [0.34, 0.8, 0.34, 1],
  slow: [0.34, 0.88, 0.34, 1],
  spatialFast: [0.27, 1.06, 0.18, 1],
  spatialDefault: [0.27, 1.06, 0.18, 1],
  spatialSlow: [0.27, 1.06, 0.18, 1],
} as const;

/** Duraciones M3: conserva la escala de `motion` y añade los fallbacks espaciales. */
export const motionDurations = {
  feedback: 120,
  transition: 200,
  slow: 280,
  spatialFast: 350,
  spatialDefault: 500,
  spatialSlow: 750,
} as const;

/**
 * Muelles M3 para `withSpring`, siempre con `mass: 1` explícito.
 * Espaciales: ζ≈0.9 (ligero rebote permitido). Efectos: ζ≥1 (nunca sobrepasan).
 */
export const springs = {
  spatial: {
    fast: { stiffness: 1400, damping: 67.3, mass: 1 },
    default: { stiffness: 700, damping: 47.6, mass: 1 },
    slow: { stiffness: 300, damping: 31.2, mass: 1 },
  },
  effects: {
    fast: { stiffness: 3800, damping: 123.3, mass: 1 },
    default: { stiffness: 1600, damping: 80, mass: 1 },
    slow: { stiffness: 800, damping: 56.6, mass: 1 },
  },
} as const;

/** Duración del cambio instantáneo con Reduce Motion (1 ms, nunca 0). */
export const reducedMotionDuration = 1;

export type MotionCurve = readonly [number, number, number, number];
export type MotionCurveName = keyof typeof motionCurves;
export type MotionTimingKind = keyof typeof motionDurations;
export type SpringKind = keyof typeof springs;
export type SpringSize = keyof typeof springs.spatial;

export const iconSizes = {
  sm: 16,
  md: 18,
  lg: 20,
  xl: 22,
  xxl: 24,
} as const;
export const iconStroke = 1.7;

export const typography = {
  noteBody: { fontSize: 17, lineHeight: 26, fontWeight: '400' as const },
  noteHeading: { fontSize: 28, lineHeight: 36, fontWeight: '600' as const },
  nodeTitle: { fontSize: 19, lineHeight: 26, fontWeight: '600' as const },
  /** Título de nodo en zoom compacto (jerarquía reducida, misma familia). */
  noteTitleCompact: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  nodeText: { fontSize: 16, lineHeight: 23, fontWeight: '400' as const },
  nodeExcerpt: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  metadata: { fontSize: 13, lineHeight: 19, fontWeight: '400' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  code: { fontSize: 14, lineHeight: 21, fontWeight: '400' as const, fontFamily: 'monospace' },
  sheetTitle: { fontSize: 20, lineHeight: 26, fontWeight: '600' as const },
  rowLabel: { fontSize: 15, lineHeight: 20, fontWeight: '500' as const },
  searchTitle: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  inputBody: { fontSize: 17, lineHeight: 26, fontWeight: '400' as const },
  canvasHint: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
} as const;

// Medidas de composición: columna de lectura, márgenes del editor y ancho de hojas.
export const layout = {
  maxReadingColumn: 720,
  editorPadding: 24,
  sheetMaxWidth: 520,
} as const;

// Dimensiones de nodos en unidades de mundo.
export const nodeMetrics = {
  width: 260,
  padding: 16,
  gap: 8,
  minHeight: 88,
  maxTitleLines: 3,
  maxExcerptLines: 4,
  thumbnailHeight: 96,
} as const;
