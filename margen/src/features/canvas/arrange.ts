import type { NoteWithPlacement } from '@/domain/types';
import { rectForNote } from './layout';

export const ARRANGE_GRID_GAP = 24;

export interface ArrangeGridOptions {
  /** Columnas de la cuadrícula; por defecto, una rejilla casi cuadrada. */
  columns?: number;
  /** Separación entre celdas, en unidades de mundo. */
  gap?: number;
  /** Esquina superior izquierda de la cuadrícula; por defecto, la del conjunto actual. */
  origin?: { x: number; y: number };
}

/**
 * Número de columnas sugerido según la proporción del viewport y la cantidad
 * de notas: un viewport apaisado admite más columnas que uno vertical.
 */
export function gridColumnsForViewport(viewport: { width: number; height: number }, count: number): number {
  const total = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (total <= 1) return 1;
  const width = Number.isFinite(viewport.width) && viewport.width > 0 ? viewport.width : 1;
  const height = Number.isFinite(viewport.height) && viewport.height > 0 ? viewport.height : 1;
  const scaled = total * (width / height);
  // Un cociente extremo puede desbordar a Infinity: en ese caso caben todas las
  // notas en una fila; si subdesborda a 0, se agrupan en una sola columna.
  const columns = scaled === Number.POSITIVE_INFINITY
    ? total
    : Math.round(Math.sqrt(scaled > 0 ? scaled : 0));
  return Math.max(1, Math.min(total, columns));
}

/**
 * Coloca las notas en una cuadrícula de filas y columnas conservando el orden
 * de entrada. Cada columna reserva el ancho de su nota más ancha y cada fila
 * el alto de la más alta; las notas quedan alineadas por su esquina superior
 * izquierda sin solaparse. Devuelve una copia con las posiciones actualizadas.
 */
export function arrangeInGrid(
  notes: readonly NoteWithPlacement[],
  options: ArrangeGridOptions = {},
): NoteWithPlacement[] {
  const count = notes.length;
  if (count === 0) return [];

  const gap = options.gap != null && Number.isFinite(options.gap) ? Math.max(0, options.gap) : ARRANGE_GRID_GAP;
  const requested = options.columns != null && Number.isFinite(options.columns)
    ? Math.floor(options.columns)
    : Math.ceil(Math.sqrt(count));
  const columns = Math.max(1, Math.min(count, requested));
  const rows = Math.ceil(count / columns);

  const sizes = notes.map((note) => {
    const rect = rectForNote(note);
    const placementWidth = note.placement.width > 0 ? note.placement.width : 0;
    const placementHeight = note.placement.height > 0 ? note.placement.height : 0;
    return {
      w: Math.max(placementWidth, rect.w),
      h: Math.max(placementHeight, rect.h),
    };
  });

  const colWidths = new Array<number>(columns).fill(0);
  const rowHeights = new Array<number>(rows).fill(0);
  for (let index = 0; index < count; index += 1) {
    const col = index % columns;
    const row = Math.floor(index / columns);
    colWidths[col] = Math.max(colWidths[col], sizes[index].w);
    rowHeights[row] = Math.max(rowHeights[row], sizes[index].h);
  }

  const minX = Math.min(...notes.map((note) => note.placement.x));
  const minY = Math.min(...notes.map((note) => note.placement.y));
  const originX = options.origin && Number.isFinite(options.origin.x) ? options.origin.x : minX;
  const originY = options.origin && Number.isFinite(options.origin.y) ? options.origin.y : minY;

  const colOffsets: number[] = [];
  let cursorX = originX;
  for (let col = 0; col < columns; col += 1) {
    colOffsets.push(cursorX);
    cursorX += colWidths[col] + gap;
  }
  const rowOffsets: number[] = [];
  let cursorY = originY;
  for (let row = 0; row < rows; row += 1) {
    rowOffsets.push(cursorY);
    cursorY += rowHeights[row] + gap;
  }

  return notes.map((note, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = colOffsets[col];
    const y = rowOffsets[row];
    if (note.placement.x === x && note.placement.y === y) return note;
    return { ...note, placement: { ...note.placement, x, y } };
  });
}
