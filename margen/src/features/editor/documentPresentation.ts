/** Shared typography and spacing for both reading and editing the document. */
export function headingMetrics(level: import('../../domain/markdown').HeadingLevel) {
  const fontSize = [26, 22, 19, 18, 17, 16][level - 1];
  return { fontSize, lineHeight: fontSize + 8 };
}

export const documentBlockGap = 12;
