import { spacing, typography } from '../../design/tokens';
import type { HeadingLevel } from '../../domain/markdown';

export interface HeadingMetrics {
  fontSize: number;
  lineHeight: number;
  fontWeight: '700' | '600';
  letterSpacing: number;
}

/**
 * Escala editorial del documento: H1 28/36 700, H2 22/30 600, H3 19/26 600
 * y H4–H6 17/24 600. La vista previa y el editor en vivo comparten esta tabla.
 */
const headingScale: Record<HeadingLevel, HeadingMetrics> = {
  1: { fontSize: typography.noteHeading.fontSize, lineHeight: typography.noteHeading.lineHeight, fontWeight: '700', letterSpacing: -0.4 },
  2: { fontSize: 22, lineHeight: 30, fontWeight: '600', letterSpacing: 0 },
  3: { fontSize: typography.nodeTitle.fontSize, lineHeight: typography.nodeTitle.lineHeight, fontWeight: '600', letterSpacing: 0 },
  4: { fontSize: typography.noteBody.fontSize, lineHeight: typography.noteTitleCompact.lineHeight, fontWeight: '600', letterSpacing: 0 },
  5: { fontSize: typography.noteBody.fontSize, lineHeight: typography.noteTitleCompact.lineHeight, fontWeight: '600', letterSpacing: 0 },
  6: { fontSize: typography.noteBody.fontSize, lineHeight: typography.noteTitleCompact.lineHeight, fontWeight: '600', letterSpacing: 0 },
};

/** Una sola familia monoespaciada por plataforma (Menlo en iOS, monospace en el resto). */
export function monoFontFamily(platform: string): string {
  return platform === 'ios' ? 'Menlo' : typography.code.fontFamily;
}

/** Shared typography and spacing for both reading and editing the document. */
export function headingMetrics(level: HeadingLevel): HeadingMetrics {
  return headingScale[level] ?? headingScale[6];
}

/** Ritmo de lectura y geometría de bloques compartidos entre vista previa y edición. */
export const documentMetrics = {
  /** Aire generoso entre párrafos y bloques (16). */
  blockGap: spacing.lg,
  listGap: 6,
  quoteRuleWidth: 2,
  quoteIndent: 14,
  codeRadius: 10,
  codePadding: 14,
  codeLineHeight: 22,
  inlineCodeRadius: 4,
  inlineCodePaddingHorizontal: 4,
  inlineCodePaddingVertical: 2,
  ruleMargin: 20,
} as const;

export const documentBlockGap = documentMetrics.blockGap;
