export interface PopoverRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PopoverMargins {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
  margin?: number;
  gap?: number;
}

/** Coloca un menú contextual junto a la nota sin cubrir el lienzo ni salir del área segura. */
export function placePopover(
  anchor: PopoverRect,
  size: { w: number; h: number },
  viewport: { width: number; height: number },
  insets: PopoverMargins,
): { x: number; y: number } {
  const margin = insets.margin ?? 12;
  const gap = insets.gap ?? 10;
  const minX = (insets.left ?? 0) + margin;
  const maxX = viewport.width - (insets.right ?? 0) - margin - size.w;
  const minY = insets.top + margin;
  const maxY = viewport.height - insets.bottom - margin - size.h;

  const clampX = (x: number) => Math.min(Math.max(x, minX), Math.max(minX, maxX));
  const clampY = (y: number) => Math.min(Math.max(y, minY), Math.max(minY, maxY));
  const centeredX = clampX(anchor.x + (anchor.w - size.w) / 2);
  const centeredY = clampY(anchor.y + (anchor.h - size.h) / 2);
  const candidates = [
    { x: centeredX, y: anchor.y + anchor.h + gap },
    { x: centeredX, y: anchor.y - size.h - gap },
    { x: anchor.x - size.w - gap, y: centeredY },
    { x: anchor.x + anchor.w + gap + 24, y: centeredY },
  ];
  const fits = candidates.find(q => q.x >= minX && q.x <= maxX && q.y >= minY && q.y <= maxY);
  if (fits) return fits;
  // On very small screens minimize coverage of the source object.
  const overlap = (q: { x: number; y: number }) =>
    Math.max(0, Math.min(q.x + size.w, anchor.x + anchor.w) - Math.max(q.x, anchor.x)) *
    Math.max(0, Math.min(q.y + size.h, anchor.y + anchor.h) - Math.max(q.y, anchor.y));
  return candidates.map(q => ({ x: clampX(q.x), y: clampY(q.y) }))
    .sort((a, b) => overlap(a) - overlap(b))[0];
}
