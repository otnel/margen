import { describe, expect, test } from 'bun:test';
import {
  ENTER_DURATION_MS,
  ENTER_MIN_OPACITY,
  ORIGIN_COORD_LIMIT,
  ORIGIN_MAX_SIZE,
  ORIGIN_MIN_SIZE,
  enterOpacityAt,
  enterTransformAt,
  originTransform,
  parseOriginRect,
  type OriginRect,
  type ScreenFrame,
} from '../../src/features/editor/screen/enterTransition';

const SCREEN: ScreenFrame = { width: 400, height: 800 };

/** Proyecta las esquinas del contenido a pantalla completa con el orden de RN: último transform primero. */
function projectCorners(origin: OriginRect, screen: ScreenFrame) {
  const t = originTransform(origin, screen);
  const project = (px: number, py: number) => {
    const scaledX = (px - screen.width / 2) * t.scaleX;
    const scaledY = (py - screen.height / 2) * t.scaleY;
    return {
      x: scaledX + screen.width / 2 + t.translateX,
      y: scaledY + screen.height / 2 + t.translateY,
    };
  };
  return {
    topLeft: project(0, 0),
    topRight: project(screen.width, 0),
    bottomLeft: project(0, screen.height),
    bottomRight: project(screen.width, screen.height),
  };
}

function expectClosePoint(actual: { x: number; y: number }, expected: { x: number; y: number }) {
  expect(actual.x).toBeCloseTo(expected.x, 8);
  expect(actual.y).toBeCloseTo(expected.y, 8);
}

describe('parseOriginRect', () => {
  test('acepta parámetros válidos, decimales y espacios', () => {
    expect(parseOriginRect({ originX: '12.5', originY: ' 40 ', originW: '180', originH: '96.25' })).toEqual({
      x: 12.5, y: 40, w: 180, h: 96.25,
    });
    expect(parseOriginRect({ originX: '-40', originY: '-12', originW: '1', originH: '1' })).toEqual({
      x: -40, y: -12, w: 1, h: 1,
    });
    expect(parseOriginRect({ originX: '0', originY: '0', originW: '400', originH: '800' })).toEqual({
      x: 0, y: 0, w: 400, h: 800,
    });
  });

  test('rechaza valores ausentes, vacíos, no numéricos o no finitos', () => {
    const valid = { originX: '10', originY: '20', originW: '120', originH: '80' };
    expect(parseOriginRect({})).toBeNull();
    expect(parseOriginRect({ ...valid, originX: undefined })).toBeNull();
    expect(parseOriginRect({ ...valid, originY: undefined })).toBeNull();
    expect(parseOriginRect({ ...valid, originW: undefined })).toBeNull();
    expect(parseOriginRect({ ...valid, originH: undefined })).toBeNull();
    expect(parseOriginRect({ ...valid, originX: '' })).toBeNull();
    expect(parseOriginRect({ ...valid, originY: '   ' })).toBeNull();
    expect(parseOriginRect({ ...valid, originW: 'abc' })).toBeNull();
    expect(parseOriginRect({ ...valid, originH: 'NaN' })).toBeNull();
    expect(parseOriginRect({ ...valid, originX: 'Infinity' })).toBeNull();
    expect(parseOriginRect({ ...valid, originY: '-Infinity' })).toBeNull();
  });

  test('rechaza anchos o altos no positivos', () => {
    const valid = { originX: '10', originY: '20', originW: '120', originH: '80' };
    expect(parseOriginRect({ ...valid, originW: '0' })).toBeNull();
    expect(parseOriginRect({ ...valid, originH: '0' })).toBeNull();
    expect(parseOriginRect({ ...valid, originW: '-1' })).toBeNull();
    expect(parseOriginRect({ ...valid, originH: '-0.01' })).toBeNull();
  });

  test('acota coordenadas y tamaños extremos a límites razonables', () => {
    const huge = parseOriginRect({ originX: '999999', originY: '-999999', originW: '1e9', originH: '1e-9' });
    expect(huge).not.toBeNull();
    expect(huge!.x).toBe(ORIGIN_COORD_LIMIT);
    expect(huge!.y).toBe(-ORIGIN_COORD_LIMIT);
    expect(huge!.w).toBe(ORIGIN_MAX_SIZE);
    expect(huge!.h).toBe(ORIGIN_MIN_SIZE);
    expect(huge!.w).toBeGreaterThan(0);
    expect(huge!.h).toBeGreaterThan(0);
  });
});

describe('originTransform', () => {
  test('es identidad cuando el origen cubre toda la pantalla', () => {
    const identity = originTransform({ x: 0, y: 0, w: SCREEN.width, h: SCREEN.height }, SCREEN);
    expect(identity).toEqual({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
    const smallerScreen = originTransform({ x: 0, y: 0, w: 320, h: 640 }, { width: 320, height: 640 });
    expect(smallerScreen).toEqual({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
  });

  test('centra el contenido escalado sobre la nota centrada sin trasladar', () => {
    const t = originTransform({ x: 100, y: 200, w: 200, h: 400 }, SCREEN);
    expect(t.scaleX).toBeCloseTo(0.5, 10);
    expect(t.scaleY).toBeCloseTo(0.5, 10);
    expect(t.translateX).toBeCloseTo(0, 10);
    expect(t.translateY).toBeCloseTo(0, 10);
  });

  test('calcula escala y traslación exactas para la esquina superior izquierda', () => {
    const t = originTransform({ x: 0, y: 0, w: 100, h: 100 }, SCREEN);
    expect(t).toEqual({ translateX: -150, translateY: -350, scaleX: 0.25, scaleY: 0.125 });
  });

  test('calcula traslación desde el centro de pantalla al centro de la nota', () => {
    const t = originTransform({ x: 50, y: 100, w: 100, h: 200 }, SCREEN);
    expect(t.scaleX).toBeCloseTo(0.25, 10);
    expect(t.scaleY).toBeCloseTo(0.25, 10);
    expect(t.translateX).toBeCloseTo(100 - 200, 10); // centro nota (100) - centro pantalla (200)
    expect(t.translateY).toBeCloseTo(200 - 400, 10); // centro nota (200) - centro pantalla (400)
  });

  test('mantiene las invariantes de escala y centro', () => {
    const cases: OriginRect[] = [
      { x: 0, y: 0, w: 100, h: 100 },
      { x: 50, y: 100, w: 100, h: 200 },
      { x: 320, y: 700, w: 60, h: 80 },
      { x: -30, y: 20, w: 150, h: 90 },
      { x: 100, y: 200, w: 200, h: 400 },
    ];
    for (const origin of cases) {
      const t = originTransform(origin, SCREEN);
      expect(t.scaleX).toBeCloseTo(origin.w / SCREEN.width, 10);
      expect(t.scaleY).toBeCloseTo(origin.h / SCREEN.height, 10);
      expect(t.scaleX).toBeGreaterThan(0);
      expect(t.scaleY).toBeGreaterThan(0);
      expect(SCREEN.width / 2 + t.translateX).toBeCloseTo(origin.x + origin.w / 2, 10);
      expect(SCREEN.height / 2 + t.translateY).toBeCloseTo(origin.y + origin.h / 2, 10);
    }
  });

  test('las esquinas del contenido transformado coinciden con el rectángulo de origen', () => {
    const origins: OriginRect[] = [
      { x: 0, y: 0, w: 120, h: 80 },
      { x: 260, y: 640, w: 100, h: 120 },
      { x: 40, y: 90, w: 220, h: 400 },
      { x: 30, y: 10, w: 340, h: 780 },
    ];
    for (const origin of origins) {
      const corners = projectCorners(origin, SCREEN);
      expectClosePoint(corners.topLeft, { x: origin.x, y: origin.y });
      expectClosePoint(corners.topRight, { x: origin.x + origin.w, y: origin.y });
      expectClosePoint(corners.bottomLeft, { x: origin.x, y: origin.y + origin.h });
      expectClosePoint(corners.bottomRight, { x: origin.x + origin.w, y: origin.y + origin.h });
    }
  });

  test('devuelve identidad ante pantalla u origen degenerados sin producir NaN', () => {
    const identity = { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 };
    expect(originTransform({ x: 10, y: 10, w: 20, h: 20 }, { width: 0, height: 800 })).toEqual(identity);
    expect(originTransform({ x: 10, y: 10, w: 20, h: 20 }, { width: 400, height: 0 })).toEqual(identity);
    expect(originTransform({ x: 10, y: 10, w: 0, h: 20 }, SCREEN)).toEqual(identity);
    expect(originTransform({ x: Number.NaN, y: 10, w: 20, h: 20 }, SCREEN)).toEqual(identity);
    expect(originTransform({ x: 10, y: 10, w: 20, h: 20 }, { width: Number.POSITIVE_INFINITY, height: 800 })).toEqual(identity);
  });
});

describe('interpolación de entrada', () => {
  const origin = { x: 50, y: 100, w: 100, h: 200 };
  const transform = originTransform(origin, SCREEN);

  test('en progreso 0 conserva la transformación de origen', () => {
    expect(enterTransformAt(transform, 0)).toEqual(transform);
  });

  test('en progreso 1 la transformación es identidad', () => {
    expect(enterTransformAt(transform, 1)).toEqual({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
  });

  test('interpola linealmente en puntos intermedios y acota el progreso', () => {
    const half = enterTransformAt(transform, 0.5);
    expect(half.translateX).toBeCloseTo(transform.translateX / 2, 10);
    expect(half.translateY).toBeCloseTo(transform.translateY / 2, 10);
    expect(half.scaleX).toBeCloseTo(1 + (transform.scaleX - 1) / 2, 10);
    expect(half.scaleY).toBeCloseTo(1 + (transform.scaleY - 1) / 2, 10);
    expect(enterTransformAt(transform, -1)).toEqual(transform);
    expect(enterTransformAt(transform, 2)).toEqual({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
    expect(enterTransformAt(transform, Number.NaN)).toEqual({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
  });

  test('opacidad parte de 0.4, termina en 1 y es monótona', () => {
    expect(enterOpacityAt(0)).toBeCloseTo(ENTER_MIN_OPACITY, 10);
    expect(enterOpacityAt(1)).toBe(1);
    expect(enterOpacityAt(0.5)).toBeCloseTo(0.4 + 0.6 * 0.5, 10);
    expect(enterOpacityAt(-1)).toBeCloseTo(ENTER_MIN_OPACITY, 10);
    expect(enterOpacityAt(2)).toBe(1);
    expect(enterOpacityAt(0.25)).toBeLessThan(enterOpacityAt(0.75));
  });

  test('la duración de la animación es breve y no bloqueante', () => {
    expect(ENTER_DURATION_MS).toBeGreaterThanOrEqual(120);
    expect(ENTER_DURATION_MS).toBeLessThanOrEqual(280);
  });
});
