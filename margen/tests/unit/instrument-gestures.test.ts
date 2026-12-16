import { describe, expect, test } from 'bun:test';
import {
  advanceCompassSweep, createArc, createCircle, createSegment,
  rulerFromParams, rulerParams, translateRuler,
} from '../../src/domain/geometry';
import {
  formatAngle, formatMeasurement, gridLinePositions, gridLines, measureAngle, measureBetween, measureElement,
  measureSegment, pointAtAngle, protractorArcParams, snapDrawingPoint,
} from '../../src/features/sketch/sketchTools';

describe('instrument gestures', () => {
  test('moving the ruler preserves its angle and length', () => {
    const original = rulerFromParams(10,20,300,37);
    const moved = translateRuler(original,-60,40);
    expect(moved.p1).toEqual({x:-50,y:60});
    expect(rulerParams(moved).length).toBeCloseTo(300);
    expect(rulerParams(moved).angleDeg).toBeCloseTo(37);
    expect(original.p1).toEqual({x:10,y:20});
  });
  test('the compass crosses zero and supports arcs above 180 degrees', () => {
    expect(advanceCompassSweep(180,359,1)).toBe(182);
    expect(advanceCompassSweep(-180,1,359)).toBe(-182);
    expect(advanceCompassSweep(350,350,20)).toBe(360);
    expect(advanceCompassSweep(-350,20,350)).toBe(-360);
  });
});

describe('measure, protractor and grid helpers', () => {
  test('measureBetween reports distance, angle and document-unit labels', () => {
    const m = measureBetween({ x: 0, y: 0 }, { x: 30, y: 40 });
    expect(m.distance).toBeCloseTo(50);
    expect(m.dx).toBe(30);
    expect(m.dy).toBe(40);
    expect(m.angleDeg).toBeCloseTo(53.13, 1);
    expect(m.label).toBe('50 u');
    expect(m.angleLabel).toBe('53.13°');
    const seg = measureSegment(createSegment(10, 10, 10, 40, 's'));
    expect(seg.distance).toBeCloseTo(30);
    expect(seg.angleDeg).toBeCloseTo(90);
    expect(seg.label).toBe('30 u');
    expect(formatMeasurement(12.3456, 'mm')).toBe('12.346 mm');
    expect(formatAngle(45)).toBe('45°');
    expect(() => measureBetween({ x: Number.NaN, y: 0 }, { x: 1, y: 1 })).toThrow();
  });
  test('measureAngle measures the interior angle between two rays', () => {
    const right = measureAngle({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 });
    expect(right.angleDeg).toBeCloseTo(90);
    expect(right.label).toBe('90°');
    const straight = measureAngle({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: -10, y: 0 });
    expect(straight.angleDeg).toBeCloseTo(180);
    const degenerate = measureAngle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 });
    expect(degenerate.angleDeg).toBe(0);
    const ray = pointAtAngle({ x: 10, y: 20 }, 90, 30);
    expect(ray.x).toBeCloseTo(10);
    expect(ray.y).toBeCloseTo(50);
  });
  test('grid lines stay on multiples of the step and respect the line cap', () => {
    expect(gridLinePositions(0, 100, 50)).toEqual([0, 50, 100]);
    expect(gridLinePositions(25, 75, 50)).toEqual([50]);
    expect(gridLinePositions(0, 10, 0)).toEqual([]);
    expect(gridLinePositions(0, 1000, 0.5, 100)).toEqual([]);
    expect(gridLinePositions(100, -100, 50)).toEqual([]);
    const lines = gridLines({ minX: 0, minY: 0, maxX: 100, maxY: 200 }, 50);
    expect(lines.vertical).toEqual([0, 50, 100]);
    expect(lines.horizontal).toEqual([0, 50, 100, 150, 200]);
  });
  test('snapDrawingPoint prioritizes points over the grid and falls back to free', () => {
    const targets = [{ x: 100, y: 100 }];
    expect(snapDrawingPoint({ point: { x: 104, y: 104 }, targets, tolerance: 10, gridSize: 50 })).toEqual({
      point: { x: 100, y: 100 }, kind: 'point', targetIndex: 0,
    });
    expect(snapDrawingPoint({ point: { x: 74, y: 21 }, targets, tolerance: 5, gridSize: 50 })).toEqual({
      point: { x: 50, y: 0 }, kind: 'grid', targetIndex: null,
    });
    expect(snapDrawingPoint({ point: { x: 74, y: 21 }, targets, tolerance: 5 })).toEqual({
      point: { x: 74, y: 21 }, kind: 'free', targetIndex: null,
    });
  });
  test('measureElement reads a segment length or a circle/arc radius', () => {
    const segment = createSegment(0, 0, 30, 40, 'seg');
    expect(measureElement(segment).label).toBe('50 u');
    expect(measureElement(segment).angleDeg).toBeCloseTo(53.13, 1);
    const circle = createCircle(10, 20, 25, 'circ');
    const measuredCircle = measureElement(circle);
    expect(measuredCircle.start).toEqual({ x: 10, y: 20 });
    expect(measuredCircle.end).toEqual({ x: 35, y: 20 });
    expect(measuredCircle.label).toBe('25 u');
    const arc = createArc(0, 0, 12, 0, Math.PI / 2, 'arc');
    expect(measureElement(arc).label).toBe('12 u');
  });
  test('protractorArcParams yields an arc matching the interior angle', () => {
    const vertex = { x: 100, y: 100 };
    const right = protractorArcParams(vertex, { x: 200, y: 100 }, { x: 100, y: 200 });
    expect(right.cx).toBe(100);
    expect(right.cy).toBe(100);
    expect(right.r).toBe(100);
    expect(right.startRad).toBeCloseTo(0);
    expect(right.sweepRad).toBeCloseTo(Math.PI / 2);
    // El arco resultante es válido para createArc y conserva el ángulo medido.
    const el = createArc(right.cx, right.cy, right.r, right.startRad, right.sweepRad, 'arc');
    expect(el.sweepRad).toBeCloseTo(Math.PI / 2);
    // Rayos invertidos: barrido negativo y radio igual al rayo más corto.
    const reversed = protractorArcParams(vertex, { x: 100, y: 150 }, { x: 40, y: 100 });
    expect(reversed.startRad).toBeCloseTo(Math.PI / 2);
    expect(reversed.sweepRad).toBeCloseTo(Math.PI / 2);
    expect(reversed.r).toBe(50);
    const clockwise = protractorArcParams(vertex, { x: 100, y: 200 }, { x: 200, y: 100 });
    expect(clockwise.startRad).toBeCloseTo(Math.PI / 2);
    expect(clockwise.sweepRad).toBeCloseTo(-Math.PI / 2);
    // Ángulo llano y radio explícito.
    const flat = protractorArcParams(vertex, { x: 200, y: 100 }, { x: 0, y: 100 }, 40);
    expect(flat.r).toBe(40);
    expect(flat.sweepRad).toBeCloseTo(Math.PI);
    expect(() => protractorArcParams(vertex, { x: 100, y: 100 }, { x: 200, y: 100 })).toThrow();
    expect(() => protractorArcParams(vertex, { x: 200, y: 100 }, { x: 300, y: 100 })).toThrow();
    expect(() => protractorArcParams(vertex, { x: 200, y: 100 }, { x: 100, y: 200 }, 0)).toThrow();
    expect(() => protractorArcParams(vertex, { x: 200, y: 100 }, { x: 100, y: 200 }, Number.NaN)).toThrow();
  });
});
