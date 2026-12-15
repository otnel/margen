import { clampWidthScale } from '../../domain/mediaTokens';

/** Horizontal movement is expressed in document-width units, not image pixels. */
export function resizeMediaScale(initial: number, dx: number, availableWidth: number): number {
  const base=clampWidthScale(initial);
  if (!Number.isFinite(dx) || !Number.isFinite(availableWidth) || availableWidth<=0) return base;
  return clampWidthScale(base+dx/availableWidth);
}
