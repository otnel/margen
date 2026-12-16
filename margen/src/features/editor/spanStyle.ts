import { Platform, type TextStyle } from 'react-native';
import type { Theme } from '@/design/theme';
import { documentMetrics, headingMetrics, monoFontFamily } from './documentPresentation';
import type { LiveSpan } from './liveMarkdown';

const boldFontWeight = '700' as const;

export function spanStyle(span: LiveSpan, theme: Theme): TextStyle {
  const c = theme.colors;
  const t = theme.typography;
  if (span.syntax) return { color: c.canvas, fontSize: 1 };
  const style: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
  if (span.heading) Object.assign(style, headingMetrics(span.heading));
  if (span.callout) Object.assign(style, span.marker
    ? { color: c.accent, fontWeight: t.noteHeading.fontWeight, backgroundColor: c.accentSoft }
    : { color: c.text, backgroundColor: c.accentSoft });
  if (span.quote) Object.assign(style, { color: c.muted, fontStyle: 'italic' });
  if (span.bold) style.fontWeight = boldFontWeight;
  if (span.italic) style.fontStyle = 'italic';
  if (span.code) Object.assign(style, {
    fontFamily: monoFontFamily(Platform.OS),
    fontSize: t.code.fontSize,
    backgroundColor: c.subtle,
    borderRadius: documentMetrics.inlineCodeRadius,
    paddingHorizontal: documentMetrics.inlineCodePaddingHorizontal,
    paddingVertical: documentMetrics.inlineCodePaddingVertical,
  });
  if (span.link || span.noteId) Object.assign(style, { color: c.accent, textDecorationLine: 'underline' });
  if (span.tag || span.marker) Object.assign(style, { color: c.accent, fontWeight: t.noteHeading.fontWeight });
  if (span.highlight) style.backgroundColor = c.highlight;
  if (span.strike || span.checked) Object.assign(style, { textDecorationLine: 'line-through', color: c.muted });
  return style;
}
