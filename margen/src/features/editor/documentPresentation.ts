import { spacing, typography } from '../../design/tokens';
import type { HeadingLevel } from '../../domain/markdown';

const headingSizes: Record<HeadingLevel, number> = {
  1: typography.noteHeading.fontSize,
  2: 22,
  3: 19,
  4: 18,
  5: typography.noteBody.fontSize,
  6: 16,
};

/** Una sola familia monoespaciada por plataforma (Menlo en iOS, monospace en el resto). */
export function monoFontFamily(platform: string): string {
  return platform === 'ios' ? 'Menlo' : typography.code.fontFamily;
}

/** Shared typography and spacing for both reading and editing the document. */
export function headingMetrics(level: HeadingLevel) {
  const fontSize = headingSizes[level] ?? headingSizes[6];
  // noteHeading ya define 34 para 26; conserva el mismo interlineado base para niveles menores.
  const lineHeight = level === 1 ? typography.noteHeading.lineHeight : fontSize + spacing.sm;
  const fontWeight = typography.noteHeading.fontWeight;
  return { fontSize, lineHeight, fontWeight };
}

export const documentBlockGap = spacing.md;
