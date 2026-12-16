import { Platform, type TextStyle } from 'react-native';
import type { Theme } from '@/design/theme';
import { headingMetrics } from './documentPresentation';
import type { LiveSpan } from './liveMarkdown';

export function spanStyle(span: LiveSpan, theme: Theme): TextStyle {
  const c = theme.colors;
  if (span.syntax) return { color: c.canvas, fontSize: 1 };
  const style: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
  if (span.heading) Object.assign(style, headingMetrics(span.heading), { fontWeight: '600' });
  if (span.callout) Object.assign(style, { color: c.accent, fontWeight: '600', backgroundColor: c.accentSoft });
  if (span.quote) Object.assign(style, { color: c.muted, fontStyle: 'italic' });
  if (span.bold) style.fontWeight = '700';
  if (span.italic) style.fontStyle = 'italic';
  if (span.code) Object.assign(style, { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 15, backgroundColor: c.subtle });
  if (span.link || span.noteId) Object.assign(style, { color: c.accent, textDecorationLine: 'underline' });
  if (span.tag || span.marker) Object.assign(style, { color: c.accent, fontWeight: '600' });
  if (span.highlight) style.backgroundColor = c.highlight;
  if (span.strike || span.checked) Object.assign(style, { textDecorationLine: 'line-through', color: c.muted });
  return style;
}
