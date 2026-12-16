/**
 * Continuidad visual lienzo → editor: matemática pura de la animación de
 * entrada de la nota. Sin dependencias de React Native para poder probarla
 * con `bun test`.
 *
 * Convenciones de coordenadas:
 * - Lienzo: `screen = world * z + (camera.x, camera.y)`. La cámara son los
 *   desplazamientos de pan en píxeles sobre un viewport a pantalla completa.
 * - Editor: `originX/Y/W/H` es el rectángulo de la nota en píxeles de pantalla,
 *   tal como se veía en el lienzo justo antes de abrirla.
 * - Transformación de React Native: las transformaciones se aplican alrededor
 *   del centro de la vista y en arreglo `[A, B]` equivalen a `A(B(punto))`,
 *   es decir, la última entrada se aplica primero al punto. Con
 *   `[translateX, translateY, scaleX, scaleY]` el contenido se escala alrededor
 *   de su centro y después se traslada ese centro hasta el de la nota.
 */

export interface OriginRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScreenFrame {
  width: number;
  height: number;
}

export interface OriginTransform {
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
}

/** Duración breve y reversible de la transición (DESIGN.md: 120–200 ms como guía). */
export const ENTER_DURATION_MS = 220;
/** Opacidad inicial del contenido; nunca desaparece por completo. */
export const ENTER_MIN_OPACITY = 0.4;

/** Límites defensivos para parámetros de ruta no confiables. */
export const ORIGIN_COORD_LIMIT = 10000;
export const ORIGIN_MIN_SIZE = 1;
export const ORIGIN_MAX_SIZE = 10000;

function parseFinite(raw: string | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Lee el rectángulo de origen desde parámetros de ruta (strings). Devuelve
 * `null` si falta algún valor, no es finito o el ancho/alto no es positivo.
 * Los valores válidos se acotan a un rango razonable para evitar escalas o
 * desplazamientos desbordados.
 */
export function parseOriginRect(params: {
  originX?: string;
  originY?: string;
  originW?: string;
  originH?: string;
}): OriginRect | null {
  const x = parseFinite(params.originX);
  const y = parseFinite(params.originY);
  const w = parseFinite(params.originW);
  const h = parseFinite(params.originH);
  if (x === null || y === null || w === null || h === null) return null;
  if (w <= 0 || h <= 0) return null;
  return {
    x: clamp(x, -ORIGIN_COORD_LIMIT, ORIGIN_COORD_LIMIT),
    y: clamp(y, -ORIGIN_COORD_LIMIT, ORIGIN_COORD_LIMIT),
    w: clamp(w, ORIGIN_MIN_SIZE, ORIGIN_MAX_SIZE),
    h: clamp(h, ORIGIN_MIN_SIZE, ORIGIN_MAX_SIZE),
  };
}

const IDENTITY_TRANSFORM: OriginTransform = { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 };

function isValidFrame(screen: ScreenFrame): boolean {
  return Number.isFinite(screen.width) && screen.width > 0
    && Number.isFinite(screen.height) && screen.height > 0;
}

function isValidOrigin(origin: OriginRect): boolean {
  return Number.isFinite(origin.x) && Number.isFinite(origin.y)
    && Number.isFinite(origin.w) && Number.isFinite(origin.h)
    && origin.w > 0 && origin.h > 0;
}

/**
 * Transformación que lleva el contenido del editor a pantalla completa hasta
 * el rectángulo de origen de la nota:
 * - `scaleX = origin.w / screen.width`, `scaleY = origin.h / screen.height`
 * - tras escalar alrededor del centro, se traslada el centro del contenido al
 *   centro del rectángulo de origen: `translate = originCenter - screenCenter`.
 *
 * Con `screen` u `origin` degenerados devuelve la identidad (sin NaN).
 */
export function originTransform(origin: OriginRect, screen: ScreenFrame): OriginTransform {
  if (!isValidOrigin(origin) || !isValidFrame(screen)) return { ...IDENTITY_TRANSFORM };
  const scaleX = origin.w / screen.width;
  const scaleY = origin.h / screen.height;
  const originCenterX = origin.x + origin.w / 2;
  const originCenterY = origin.y + origin.h / 2;
  return {
    translateX: originCenterX - screen.width / 2,
    translateY: originCenterY - screen.height / 2,
    scaleX,
    scaleY,
  };
}

function clampProgress(progress: number): number {
  'worklet';
  if (!Number.isFinite(progress)) return 1;
  return progress < 0 ? 0 : progress > 1 ? 1 : progress;
}

/**
 * Interpola entre el origen (`progress = 0`) y la pantalla completa
 * (`progress = 1`). En `progress = 1` la transformación es la identidad.
 */
export function enterTransformAt(transform: OriginTransform, progress: number): OriginTransform {
  'worklet';
  const remaining = 1 - clampProgress(progress);
  if (remaining === 0) return { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 };
  return {
    translateX: transform.translateX * remaining,
    translateY: transform.translateY * remaining,
    scaleX: 1 + (transform.scaleX - 1) * remaining,
    scaleY: 1 + (transform.scaleY - 1) * remaining,
  };
}

/** Opacidad del contenido: 0.4 en el origen, 1 al asentarse. */
export function enterOpacityAt(progress: number): number {
  'worklet';
  return 0.4 + 0.6 * clampProgress(progress);
}
