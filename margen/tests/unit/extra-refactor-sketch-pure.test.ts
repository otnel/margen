import { describe, expect, test } from 'bun:test';
import { LiveInkStore, liveStrokeWidth, type LiveInkSnapshot } from '../../src/features/sketch/screen/liveInk';
import {
  DEFAULT_STROKE_WIDTH,
  buildStrokePath,
  createStroke,
  strokeAveragePressure,
  strokeRenderWidth,
} from '../../src/domain/sketch';
import { DEG_TO_RAD, createArc, createCircle, createSegment, radToDeg } from '../../src/domain/geometry';
import type { GeometryElement, StrokePoint } from '../../src/domain/types';
import {
  DEFAULT_GRID_SIZE,
  EMPTY_PROTRACTOR,
  MAX_HISTORY,
  SKETCH_INK,
  angleDegOf,
  compassFormFromGuide,
  elementFromForm,
  elementToForm,
  fmt,
  paramValue,
  parseNum,
  rulerFormFromGuide,
  type ElementForm,
} from '../../src/features/sketch/screen/sketchScreenTypes';

const point = (x: number, y: number, p: number): StrokePoint => ({ x, y, p });

function errorMessage(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('Se esperaba una excepción');
}

function arcOf(element: GeometryElement) {
  expect(element.type).toBe('arc');
  if (element.type !== 'arc') throw new Error('Se esperaba un arco');
  return element;
}

describe('liveInk.liveStrokeWidth', () => {
  test('sin stylus conserva el ancho base y escala con la presión media', () => {
    expect(liveStrokeWidth(0.5)).toBeCloseTo(DEFAULT_STROKE_WIDTH, 12);
    expect(liveStrokeWidth(0)).toBeCloseTo(DEFAULT_STROKE_WIDTH * 0.7, 12);
    expect(liveStrokeWidth(1)).toBeCloseTo(DEFAULT_STROKE_WIDTH * 1.3, 12);
    expect(liveStrokeWidth(0.25)).toBeCloseTo(DEFAULT_STROKE_WIDTH * 0.85, 12);
  });

  test('presiones no finitas usan 0.5 y los extremos se acotan a [0.6, 1.5]', () => {
    expect(liveStrokeWidth(Number.NaN, 10)).toBeCloseTo(10, 12);
    expect(liveStrokeWidth(Number.POSITIVE_INFINITY)).toBeCloseTo(DEFAULT_STROKE_WIDTH, 12);
    expect(liveStrokeWidth(Number.NEGATIVE_INFINITY, 8)).toBeCloseTo(8, 12);
    expect(liveStrokeWidth(-2, 10)).toBeCloseTo(6, 12);
    expect(liveStrokeWidth(4, 10)).toBeCloseTo(15, 12);
    expect(liveStrokeWidth(0.5, 0)).toBe(0);
  });

  test('coincide con strokeRenderWidth para trazos con presión válida', () => {
    const pressureSets = [[0.5], [0, 1], [0.1, 0.2, 0.9], [1, 1], [0], [0.25, 0.75, 0.33]];
    for (const pressures of pressureSets) {
      const stroke = createStroke(
        pressures.map((p, index) => point(index * 10, index * 5, p)),
        { width: 4.25 },
      );
      expect(liveStrokeWidth(strokeAveragePressure(stroke), stroke.width)).toBeCloseTo(
        strokeRenderWidth(stroke),
        12,
      );
    }
  });
});

describe('liveInk.LiveInkStore', () => {
  test('estado inicial, append inactivo y suscripción', () => {
    const store = new LiveInkStore();
    const initial = store.getSnapshot();
    expect(initial).toEqual({ active: false, path: '', width: DEFAULT_STROKE_WIDTH });
    expect(store.getPoints()).toEqual([]);
    expect(store.getLastPoint()).toBeNull();
    expect(store.append(point(1, 2, 0.5))).toBe(false);
    expect(store.getSnapshot()).toBe(initial);

    let calls = 0;
    const seen: LiveInkSnapshot[] = [];
    const unsubscribe = store.subscribe(snapshot => {
      calls += 1;
      seen.push(snapshot);
    });
    store.append(point(1, 2, 0.5));
    expect(calls).toBe(0);
    store.start(point(0, 0, 0.5));
    expect(calls).toBe(1);
    expect(seen[0]).toBe(store.getSnapshot());
    expect(seen[0].active).toBe(true);
    unsubscribe();
    store.append(point(5, 5, 0.5));
    expect(calls).toBe(1);
  });

  test('start inicia el trazo con el primer punto y formatea a 3 decimales', () => {
    const store = new LiveInkStore();
    store.start(point(1.23456, 0.0004, 0.9), 4);
    const snapshot = store.getSnapshot();
    expect(snapshot.active).toBe(true);
    expect(snapshot.path).toBe('M1.235 0l0.01 0');
    expect(snapshot.path).toBe(buildStrokePath([point(1.23456, 0.0004, 0.9)]));
    expect(snapshot.width).toBeCloseTo(liveStrokeWidth(0.9, 4), 12);
    expect(store.getLastPoint()).toEqual(point(1.23456, 0.0004, 0.9));
  });

  test('dos puntos producen una línea recta equivalente a buildStrokePath', () => {
    const points = [point(0, 0, 0.5), point(10, 0, 0.8)];
    const store = new LiveInkStore();
    store.start(points[0]);
    expect(store.getSnapshot().path).toBe(buildStrokePath(points.slice(0, 1)));
    expect(store.append(points[1])).toBe(true);
    expect(store.getSnapshot().path).toBe('M0 0L10 0');
    expect(store.getSnapshot().path).toBe(buildStrokePath(points));
  });

  test('la ruta incremental coincide con buildStrokePath en cada prefijo', () => {
    const points = [
      point(0, 0, 0.5),
      point(10, 1.25, 0.8),
      point(20.5, -4, 0.2),
      point(30.12345, 6.789, 1),
      point(-3.5, 2, 0),
      point(4, 4, Number.NaN),
      point(4, 4, 0.5),
    ];
    const baseWidth = 3.5;
    const store = new LiveInkStore();
    store.start(points[0], baseWidth);
    const cleaned = points.map(pt => ({
      x: pt.x,
      y: pt.y,
      p: Number.isFinite(pt.p) ? pt.p : 0.5,
    }));
    for (let index = 0; index < points.length; index += 1) {
      if (index > 0) expect(store.append(points[index])).toBe(true);
      expect(store.getSnapshot().path).toBe(buildStrokePath(points.slice(0, index + 1)));
      expect(store.getSnapshot().path).toBe(buildStrokePath(cleaned.slice(0, index + 1)));
      const sum = cleaned
        .slice(0, index + 1)
        .reduce((total, pt) => total + Math.min(1, Math.max(0, pt.p)), 0);
      expect(store.getSnapshot().width).toBeCloseTo(
        liveStrokeWidth(sum / (index + 1), baseWidth),
        12,
      );
      expect(store.getLastPoint()).toEqual(cleaned[index]);
    }
    expect(store.getPoints()).toEqual(cleaned);
  });

  test('sanea presiones NaN o infinitas a 0.5 y acota el promedio a [0, 1]', () => {
    const store = new LiveInkStore();
    store.start(point(0, 0, Number.NaN));
    expect(store.getSnapshot().width).toBeCloseTo(liveStrokeWidth(0.5), 12);
    expect(store.getLastPoint()).toEqual(point(0, 0, 0.5));

    store.reset();
    store.start(point(0, 0, Number.POSITIVE_INFINITY));
    expect(store.getSnapshot().width).toBeCloseTo(liveStrokeWidth(0.5), 12);

    store.reset();
    store.start(point(0, 0, 2), 10);
    expect(store.getSnapshot().width).toBeCloseTo(liveStrokeWidth(1, 10), 12);

    store.reset();
    store.start(point(0, 0, -3), 10);
    expect(store.getSnapshot().width).toBeCloseTo(liveStrokeWidth(0, 10), 12);
  });

  test('start reinicia por completo un trazo activo anterior', () => {
    const store = new LiveInkStore();
    store.start(point(1, 2, 0.5));
    store.append(point(3, 4, 0.5));
    store.start(point(9, 8, 0.5));
    expect(store.getPoints()).toEqual([point(9, 8, 0.5)]);
    expect(store.getLastPoint()).toEqual(point(9, 8, 0.5));
    expect(store.getSnapshot().path).toBe('M9 8l0.01 0');
    expect(store.getSnapshot().width).toBeCloseTo(DEFAULT_STROKE_WIDTH, 12);
  });

  test('reset libera el trazo, conserva baseWidth y emite estado inactivo una vez', () => {
    const store = new LiveInkStore();
    store.start(point(0, 0, 0.5), 12);
    store.append(point(10, 0, 0.5));
    expect(store.getPoints()).toHaveLength(2);
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.reset();
    expect(calls).toBe(1);
    expect(store.getSnapshot()).toEqual({ active: false, path: '', width: 12 });
    expect(store.getPoints()).toEqual([]);
    expect(store.getLastPoint()).toBeNull();
    expect(store.append(point(1, 1, 0.5))).toBe(false);
    // Un segundo reset sin actividad no vuelve a emitir.
    store.reset();
    expect(calls).toBe(1);
  });

  test('getPoints devuelve una copia y las instantáneas previas no se mutan', () => {
    const store = new LiveInkStore();
    store.start(point(1, 2, 0.5));
    store.append(point(3, 4, 0.7));
    const previous = store.getSnapshot();
    expect(previous.path).toBe('M1 2L3 4');
    const copy = store.getPoints();
    copy[0].x = 99;
    copy[1].p = 0;
    expect(store.getPoints()).toEqual([point(1, 2, 0.5), point(3, 4, 0.7)]);
    store.append(point(5, 6, 0.2));
    expect(previous.path).toBe('M1 2L3 4');
    expect(previous.active).toBe(true);
    expect(store.getSnapshot().path).toBe(
      buildStrokePath([point(1, 2, 0.5), point(3, 4, 0.7), point(5, 6, 0.2)]),
    );
    expect(store.getLastPoint()).toEqual(point(5, 6, 0.2));
  });

  test('múltiples oyentes reciben cada cambio y unsubscribe solo afecta al suyo', () => {
    const store = new LiveInkStore();
    const pathsA: string[] = [];
    const pathsB: string[] = [];
    const unsubscribeA = store.subscribe(snapshot => {
      pathsA.push(`${snapshot.active}:${snapshot.path}:${snapshot.width.toFixed(2)}`);
    });
    store.subscribe(snapshot => {
      pathsB.push(snapshot.path);
    });
    store.start(point(0, 0, 0.5));
    store.append(point(2, 0, 0.5));
    unsubscribeA();
    store.append(point(4, 0, 0.5));
    expect(pathsA).toHaveLength(2);
    expect(pathsB).toHaveLength(3);
    expect(pathsA[0]).toBe(`true:M0 0l0.01 0:${DEFAULT_STROKE_WIDTH.toFixed(2)}`);
    expect(pathsB[2]).toBe(
      buildStrokePath([point(0, 0, 0.5), point(2, 0, 0.5), point(4, 0, 0.5)]),
    );
    store.reset();
    expect(pathsA).toHaveLength(2);
    expect(pathsB).toHaveLength(4);
    expect(pathsB[3]).toBe('');
  });
});

describe('sketchScreenTypes constantes y utilidades', () => {
  test('constantes del editor y estado vacío del transportador', () => {
    expect(DEFAULT_GRID_SIZE).toBe(50);
    expect(SKETCH_INK).toBe('#171717');
    expect(MAX_HISTORY).toBe(40);
    expect(EMPTY_PROTRACTOR).toEqual({ points: [], measurement: null });
  });

  test('paramValue acepta cadena, arreglo o ausencia', () => {
    expect(paramValue('hola')).toBe('hola');
    expect(paramValue(['a', 'b'])).toBe('a');
    expect(paramValue(['solo'])).toBe('solo');
    expect(paramValue([])).toBeUndefined();
    expect(paramValue(undefined)).toBeUndefined();
    expect(paramValue('')).toBe('');
  });

  test('fmt redondea a dos decimales y evita -0', () => {
    expect(fmt(0)).toBe('0');
    expect(fmt(-0)).toBe('0');
    expect(fmt(-0.001)).toBe('0');
    expect(fmt(-0.004)).toBe('0');
    expect(fmt(1e-7)).toBe('0');
    expect(fmt(1.234)).toBe('1.23');
    expect(fmt(1.235)).toBe('1.24');
    expect(fmt(-1.236)).toBe('-1.24');
    expect(fmt(12.345)).toBe('12.35');
    expect(fmt(-45.678)).toBe('-45.68');
    expect(fmt(360)).toBe('360');
  });

  test('parseNum acepta coma decimal, signos y espacios; rechaza prefijos y exponentes', () => {
    expect(parseNum('12')).toBe(12);
    expect(parseNum(' -3.5 ')).toBe(-3.5);
    expect(parseNum('+4')).toBe(4);
    expect(parseNum('.5')).toBe(0.5);
    expect(parseNum('-.5')).toBe(-0.5);
    expect(parseNum('12,5')).toBe(12.5);
    expect(parseNum(' 0,25 ')).toBe(0.25);
    expect(parseNum('0')).toBe(0);
    for (const invalid of [
      '', ' ', '-', '.', '-.', 'abc', '1,2,3', '1.2.3', 'NaN', 'Infinity', '-Infinity', '1e', '1 2',
      '1e3', '1E3', '2e-3', '0x10', '0X10', '+0x10', '-0x10', '0b101', '0B11', '0o17', '0O7', '12,5e1',
    ]) {
      expect(parseNum(invalid)).toBeNull();
    }
  });

  test('angleDegOf devuelve grados normalizados en [0, 360) para las cuatro direcciones y diagonales', () => {
    const center = { x: 10, y: 20 };
    expect(angleDegOf(center, { x: 20, y: 20 })).toBe(0);
    expect(angleDegOf(center, { x: 10, y: 30 })).toBe(90);
    expect(angleDegOf(center, { x: 0, y: 20 })).toBe(180);
    expect(angleDegOf(center, { x: 10, y: 10 })).toBe(270);
    expect(angleDegOf(center, { x: 20, y: 30 })).toBeCloseTo(45, 12);
    expect(angleDegOf(center, { x: 0, y: 10 })).toBeCloseTo(225, 12);
    expect(angleDegOf(center, { x: 20, y: 10 })).toBeCloseTo(315, 12);
    expect(angleDegOf(center, center)).toBe(0);
    for (const target of [{ x: 30, y: 7 }, { x: -4, y: 40 }, { x: 11, y: -5 }]) {
      const angle = angleDegOf(center, target);
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(360);
    }
  });
});

describe('sketchScreenTypes formularios de elementos, regla y compás', () => {
  test('elementToForm formatea segmentos, círculos y arcos', () => {
    expect(elementToForm(createSegment(0, 0, 100, 0, 's1'))).toEqual({
      kind: 'segment', x1: '0', y1: '0', x2: '100', y2: '0',
    });
    expect(elementToForm({ id: 's2', type: 'segment', x1: 1.23456, y1: -0.001, x2: 10.999, y2: 2.5 })).toEqual({
      kind: 'segment', x1: '1.23', y1: '0', x2: '11', y2: '2.5',
    });
    expect(elementToForm({ id: 'c', type: 'circle', cx: 50.126, cy: -0.004, r: 20 })).toEqual({
      kind: 'circle', cx: '50.13', cy: '0', r: '20',
    });
    expect(elementToForm({ id: 'a', type: 'arc', cx: 0, cy: 0, r: 10, startRad: -90 * DEG_TO_RAD, sweepRad: 180 * DEG_TO_RAD })).toEqual({
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '270', sweep: '180',
    });
    expect(elementToForm({ id: 'b', type: 'arc', cx: 5, cy: 6, r: 7, startRad: 370 * DEG_TO_RAD, sweepRad: -45 * DEG_TO_RAD })).toEqual({
      kind: 'arc', cx: '5', cy: '6', r: '7', start: '10', sweep: '-45',
    });
    expect(elementToForm({ id: 'c', type: 'arc', cx: 0, cy: 0, r: 1, startRad: 0, sweepRad: Math.PI * 2 })).toEqual({
      kind: 'arc', cx: '0', cy: '0', r: '1', start: '0', sweep: '360',
    });
  });

  test('elementFromForm crea segmentos, conserva id y mensajes en español', () => {
    const original: GeometryElement = { id: 'seg-1', type: 'segment', x1: 0, y1: 0, x2: 1, y2: 1 };
    const created = elementFromForm(original, {
      kind: 'segment', x1: ' 2,5 ', y1: '-3', x2: '10', y2: '-.5',
    });
    expect(created).toEqual({ id: 'seg-1', type: 'segment', x1: 2.5, y1: -3, x2: 10, y2: -0.5 });
    expect(created).not.toBe(original);
    const invalidForms: ElementForm[] = [
      { kind: 'segment', x1: '', y1: '0', x2: '1', y2: '1' },
      { kind: 'segment', x1: '0', y1: '-', x2: '1', y2: '1' },
      { kind: 'segment', x1: '0', y1: '0', x2: 'x', y2: '1' },
      { kind: 'segment', x1: '0', y1: '0', x2: '1' },
    ];
    for (const form of invalidForms) {
      expect(errorMessage(() => elementFromForm(original, form))).toBe('Introduce coordenadas válidas.');
    }
    expect(errorMessage(() => elementFromForm(original, { kind: 'segment', x1: '1', y1: '1', x2: '1', y2: '1' })))
      .toBe('El segmento necesita una longitud mayor que cero.');
  });

  test('elementFromForm crea círculos y valida centro y radio', () => {
    const original: GeometryElement = { id: 'c1', type: 'circle', cx: 0, cy: 0, r: 5 };
    expect(elementFromForm(original, { kind: 'circle', cx: '1,5', cy: '-2', r: '3.25' })).toEqual({
      id: 'c1', type: 'circle', cx: 1.5, cy: -2, r: 3.25,
    });
    const invalidForms: ElementForm[] = [
      { kind: 'circle', cx: '', cy: '0', r: '1' },
      { kind: 'circle', cx: '0', cy: '.-', r: '1' },
      { kind: 'circle', cx: '0', cy: '0' },
      { kind: 'circle', cx: '0', cy: '0', r: 'abc' },
    ];
    for (const form of invalidForms) {
      expect(errorMessage(() => elementFromForm(original, form))).toBe('Introduce centro y radio válidos.');
    }
    expect(errorMessage(() => elementFromForm(original, { kind: 'circle', cx: '0', cy: '0', r: '0' })))
      .toBe('El radio debe ser mayor que cero.');
    expect(errorMessage(() => elementFromForm(original, { kind: 'circle', cx: '0', cy: '0', r: '-2' })))
      .toBe('El radio debe ser mayor que cero.');
    expect(errorMessage(() => elementFromForm(original, { kind: 'circle', cx: '0', cy: '0', r: '1000001' })))
      .toBe('El radio es demasiado grande.');
  });

  test('elementFromForm convierte ángulos de grados a radianes y valida aperturas', () => {
    const original: GeometryElement = { id: 'a1', type: 'arc', cx: 0, cy: 0, r: 10, startRad: 0, sweepRad: 1 };
    const created = arcOf(elementFromForm(original, {
      kind: 'arc', cx: '1', cy: '2', r: '3', start: '350', sweep: '40',
    }));
    expect(created.id).toBe('a1');
    expect(created.cx).toBe(1);
    expect(created.cy).toBe(2);
    expect(created.r).toBe(3);
    expect(created.startRad).toBeCloseTo(350 * DEG_TO_RAD, 12);
    expect(radToDeg(created.startRad)).toBeCloseTo(350, 12);
    expect(created.sweepRad).toBeCloseTo(40 * DEG_TO_RAD, 12);

    const negative = arcOf(elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '-90', sweep: '-180',
    }));
    expect(radToDeg(negative.startRad)).toBeCloseTo(270, 10);
    expect(radToDeg(negative.sweepRad)).toBeCloseTo(-180, 10);

    const wrapped = arcOf(elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '370', sweep: '90',
    }));
    expect(radToDeg(wrapped.startRad)).toBeCloseTo(10, 10);

    const full = arcOf(elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '0', sweep: '360',
    }));
    expect(full.sweepRad).toBeCloseTo(2 * Math.PI, 10);

    const partial = arcOf(elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '0', sweep: '45,5',
    }));
    expect(radToDeg(partial.sweepRad)).toBeCloseTo(45.5, 10);

    const invalidForms: ElementForm[] = [
      { kind: 'arc', cx: '', cy: '0', r: '10', start: '0', sweep: '90' },
      { kind: 'arc', cx: '0', cy: '0', r: '10', start: 'x', sweep: '90' },
      { kind: 'arc', cx: '0', cy: '0', r: '10', start: '0' },
      { kind: 'arc', cx: '0', cy: '0', r: '10', start: '0', sweep: '-' },
    ];
    for (const form of invalidForms) {
      expect(errorMessage(() => elementFromForm(original, form))).toBe('Introduce valores válidos para el arco.');
    }
    expect(errorMessage(() => elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '0', sweep: '0',
    }))).toBe('El arco necesita una apertura distinta de cero.');
    expect(errorMessage(() => elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '0', sweep: '361',
    }))).toBe('La apertura de un arco no puede superar 360°.');
    expect(errorMessage(() => elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '10', start: '0', sweep: '-361',
    }))).toBe('La apertura de un arco no puede superar 360°.');
    expect(errorMessage(() => elementFromForm(original, {
      kind: 'arc', cx: '0', cy: '0', r: '0', start: '0', sweep: '90',
    }))).toBe('El radio debe ser mayor que cero.');
  });

  test('round-trip elementToForm → elementFromForm conserva geometría de dos decimales', () => {
    const segment = createSegment(1.25, -3.5, 10.75, 2.5, 'seg');
    expect(elementFromForm(segment, elementToForm(segment))).toEqual(segment);

    const circle = createCircle(50, 60, 20, 'circ');
    expect(elementFromForm(circle, elementToForm(circle))).toEqual(circle);

    const arc = createArc(10, 20, 30, 270 * DEG_TO_RAD, -135 * DEG_TO_RAD, 'arc');
    const back = arcOf(elementFromForm(arc, elementToForm(arc)));
    expect(back.id).toBe('arc');
    expect(back.cx).toBe(10);
    expect(back.cy).toBe(20);
    expect(back.r).toBe(30);
    expect(back.startRad).toBeCloseTo(arc.startRad, 12);
    expect(back.sweepRad).toBeCloseTo(arc.sweepRad, 12);
  });

  test('rulerFormFromGuide formatea origen, longitud y ángulo normalizado', () => {
    expect(rulerFormFromGuide({ p1: { x: 10, y: 20 }, p2: { x: 110, y: 20 } }))
      .toEqual({ x: '10', y: '20', length: '100', angle: '0' });
    expect(rulerFormFromGuide({ p1: { x: 0, y: 0 }, p2: { x: 3, y: 4 } }))
      .toEqual({ x: '0', y: '0', length: '5', angle: '53.13' });
    expect(rulerFormFromGuide({ p1: { x: 0, y: 0 }, p2: { x: 0, y: -10 } }))
      .toEqual({ x: '0', y: '0', length: '10', angle: '270' });
    expect(rulerFormFromGuide({ p1: { x: 0, y: 0 }, p2: { x: -10, y: 0 } }))
      .toEqual({ x: '0', y: '0', length: '10', angle: '180' });
    expect(rulerFormFromGuide({ p1: { x: 1.5, y: 2.5 }, p2: { x: 4.5, y: 6.5 } }))
      .toEqual({ x: '1.5', y: '2.5', length: '5', angle: '53.13' });
    expect(rulerFormFromGuide({ p1: { x: 10.126, y: -0.004 }, p2: { x: 10.126, y: -0.004 } }))
      .toEqual({ x: '10.13', y: '0', length: '0', angle: '0' });
  });

  test('compassFormFromGuide formatea centro, radio y ángulos sin normalizarlos', () => {
    expect(compassFormFromGuide({ cx: 100, cy: 200, r: 50, arc: true, startDeg: -90, sweepDeg: 180 }))
      .toEqual({ x: '100', y: '200', r: '50', start: '-90', sweep: '180' });
    expect(compassFormFromGuide({ cx: 1.234, cy: -0.001, r: 0.005, arc: false, startDeg: 370, sweepDeg: -45 }))
      .toEqual({ x: '1.23', y: '0', r: '0.01', start: '370', sweep: '-45' });
    expect(compassFormFromGuide({ cx: 0, cy: 0, r: 25.006, arc: true, startDeg: 0, sweepDeg: 360 }))
      .toEqual({ x: '0', y: '0', r: '25.01', start: '0', sweep: '360' });
  });
});
