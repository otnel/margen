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

  const rightX = anchor.x + anchor.w + gap;
  const leftX = anchor.x - size.w - gap;
  let x: number;
  if (rightX <= maxX) x = rightX;
  else if (leftX >= minX) x = leftX;
  else x = anchor.x + anchor.w / 2 - size.w / 2;

  const belowY = anchor.y + anchor.h + gap;
  const aboveY = anchor.y - size.h - gap;
  let y: number;
  if (belowY <= maxY) y = belowY;
  else if (aboveY >= minY) y = aboveY;
  else y = anchor.y + anchor.h / 2 - size.h / 2;

  return {
    x: Math.min(Math.max(x, minX), Math.max(minX, maxX)),
    y: Math.min(Math.max(y, minY), Math.max(minY, maxY)),
  };
}
