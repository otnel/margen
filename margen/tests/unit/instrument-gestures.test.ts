import { describe, expect, test } from 'bun:test';
import { advanceCompassSweep, rulerFromParams, rulerParams, translateRuler } from '../../src/domain/geometry';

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
