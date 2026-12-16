import { expect, test } from 'bun:test';
import { headingMetrics, documentBlockGap } from '../../src/features/editor/documentPresentation';
test('document typography preserves hierarchy and readable line heights', () => {
  const levels = ([1,2,3] as const).map(headingMetrics);
  expect(levels.map(v=>v.fontSize)).toEqual([26,22,19]);
  expect(levels.every(v=>v.lineHeight > v.fontSize)).toBe(true);
  expect(documentBlockGap).toBe(12);
});
