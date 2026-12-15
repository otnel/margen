import { describe, expect, test } from 'bun:test';
import { resizeMediaScale } from '../../src/features/editor/mediaInteraction';
describe('direct media resize',()=>{
  test('horizontal delta maps to document width and clamps to valid range',()=>{
    expect(resizeMediaScale(0.5,100,400)).toBe(0.75);
    expect(resizeMediaScale(0.75,-100,400)).toBe(0.5);
    expect(resizeMediaScale(0.5,1000,400)).toBe(1);
    expect(resizeMediaScale(0.5,-1000,400)).toBe(0.35);
  });
  test('invalid metrics leave the committed scale unchanged',()=>{
    expect(resizeMediaScale(0.75,10,0)).toBe(0.75);
    expect(resizeMediaScale(0.75,Infinity,400)).toBe(0.75);
    expect(resizeMediaScale(0.75,10,NaN)).toBe(0.75);
  });
});
