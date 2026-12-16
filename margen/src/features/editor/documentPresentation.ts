/** Shared typography and spacing for both reading and editing the document. */
export function headingMetrics(level: 1 | 2 | 3) {
  const fontSize = level === 1 ? 26 : level === 2 ? 22 : 19;
  return { fontSize, lineHeight: fontSize + 8 };
}

export const documentBlockGap = 12;
