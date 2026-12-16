import { expect, test } from 'bun:test';
import { documentBlockGap, documentMetrics, headingMetrics } from '../../src/features/editor/documentPresentation';
import { liveMarkdown } from '../../src/features/editor/liveMarkdown';

test('document typography preserves hierarchy and readable line heights', () => {
  expect(headingMetrics(1)).toMatchObject({ fontSize: 28, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4 });
  expect(headingMetrics(2)).toMatchObject({ fontSize: 22, lineHeight: 30, fontWeight: '600' });
  expect(headingMetrics(3)).toMatchObject({ fontSize: 19, lineHeight: 26, fontWeight: '600' });
  for (const level of [4, 5, 6] as const) {
    expect(headingMetrics(level)).toMatchObject({ fontSize: 17, lineHeight: 24, fontWeight: '600' });
  }
  const levels = ([1, 2, 3, 4, 5, 6] as const).map(headingMetrics);
  expect(levels.every(v => v.lineHeight > v.fontSize)).toBe(true);
  // Ritmo generoso de lectura y geometría de bloques.
  expect(documentBlockGap).toBe(16);
  expect(documentMetrics.listGap).toBe(6);
  expect(documentMetrics.quoteRuleWidth).toBe(2);
  expect(documentMetrics.quoteIndent).toBe(14);
  expect(documentMetrics.codeRadius).toBe(10);
  expect(documentMetrics.codePadding).toBe(14);
  expect(documentMetrics.ruleMargin).toBe(20);
});

test('a heading typed in the live editor carries the same scale as the preview', () => {
  for (const level of [1, 2, 3, 4, 5, 6] as const) {
    const spans = liveMarkdown('#'.repeat(level) + ' Título');
    expect(spans[0]).toMatchObject({ syntax: true, heading: level });
    const content = spans.find(span => !span.syntax && span.heading === level);
    expect(content?.text).toBe('Título');
    expect(headingMetrics(content!.heading!)).toEqual(headingMetrics(level));
  }
});
