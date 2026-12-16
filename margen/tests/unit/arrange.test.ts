import { describe, expect, test } from 'bun:test';
import {
  ARRANGE_GRID_GAP,
  arrangeInGrid,
  gridColumnsForViewport,
} from '../../src/features/canvas/arrange';
import type { NoteWithPlacement } from '../../src/domain/types';

function makeNote(
  id: string,
  x: number,
  y: number,
  width = 300,
  height = 120,
  body = 'Nota de prueba',
): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    placement: { noteId: id, workspaceId: 'w', x, y, width, height },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
  };
}

describe('arrangeInGrid', () => {
  test('sin notas no inventa posiciones', () => {
    expect(arrangeInGrid([])).toEqual([]);
  });

  test('una sola nota permanece en su posición actual', () => {
    const note = makeNote('a', 140, 90);
    const result = arrangeInGrid([note]);
    expect(result).toHaveLength(1);
    expect(result[0].placement.x).toBe(140);
    expect(result[0].placement.y).toBe(90);
    expect(note.placement).toEqual({ noteId: 'a', workspaceId: 'w', x: 140, y: 90, width: 300, height: 120 });
  });

  test('cuatro notas forman una rejilla 2×2 por defecto y conservan el orden de entrada', () => {
    const notes = [
      makeNote('a', 900, 800),
      makeNote('b', 100, 50),
      makeNote('c', 400, 300),
      makeNote('d', 700, 700),
    ];
    const result = arrangeInGrid(notes);
    // Origen en la esquina superior izquierda actual del conjunto.
    expect(result.map((n) => [n.id, n.placement.x, n.placement.y])).toEqual([
      ['a', 100, 50],
      ['b', 100 + 300 + ARRANGE_GRID_GAP, 50],
      ['c', 100, 50 + 120 + ARRANGE_GRID_GAP],
      ['d', 100 + 300 + ARRANGE_GRID_GAP, 50 + 120 + ARRANGE_GRID_GAP],
    ]);
    // No muta las notas originales.
    expect(notes[0].placement.x).toBe(900);
    expect(notes[0].placement.y).toBe(800);
    expect(notes[1].placement.x).toBe(100);
  });

  test('respeta columnas y separación explícitas', () => {
    const notes = ['a', 'b', 'c', 'd', 'e'].map((id, index) => makeNote(id, index * 50, index * 20));
    const result = arrangeInGrid(notes, { columns: 3, gap: 10 });
    expect(result.map((n) => [n.id, n.placement.x, n.placement.y])).toEqual([
      ['a', 0, 0],
      ['b', 310, 0],
      ['c', 620, 0],
      ['d', 0, 130],
      ['e', 310, 130],
    ]);
  });

  test('cada columna usa su nota más ancha y cada fila su nota más alta', () => {
    const narrow = makeNote('a', 0, 0, 280, 200);
    const wide = makeNote('b', 500, 500, 300, 120);
    const third = makeNote('c', 600, 100, 280, 120);
    const result = arrangeInGrid([narrow, wide, third], { columns: 2, gap: 20, origin: { x: 10, y: 20 } });
    // Fila 0: 280 y 300 de ancho; alto máximo 200. Fila 1: 280 de ancho; alto 120.
    expect(result.map((n) => [n.placement.x, n.placement.y])).toEqual([
      [10, 20],
      [10 + 280 + 20, 20],
      [10, 20 + 200 + 20],
    ]);
  });

  test('limita columnas fuera de rango y admite columnas no enteras', () => {
    const notes = ['a', 'b'].map((id) => makeNote(id, 0, 0));
    const oneColumn = arrangeInGrid(notes, { columns: 0 });
    expect(oneColumn.map((n) => n.placement.x)).toEqual([0, 0]);
    expect(oneColumn.map((n) => n.placement.y)).toEqual([0, 120 + ARRANGE_GRID_GAP]);

    const tooMany = arrangeInGrid(notes, { columns: 99 });
    expect(tooMany.map((n) => [n.placement.x, n.placement.y])).toEqual([
      [0, 0],
      [300 + ARRANGE_GRID_GAP, 0],
    ]);

    const fractional = arrangeInGrid(notes, { columns: 1.9 });
    expect(fractional.map((n) => n.placement.x)).toEqual([0, 0]);
  });
});

describe('gridColumnsForViewport', () => {
  test('adapta las columnas a la proporción del viewport', () => {
    expect(gridColumnsForViewport({ width: 900, height: 300 }, 9)).toBe(5);
    expect(gridColumnsForViewport({ width: 300, height: 900 }, 9)).toBe(2);
    expect(gridColumnsForViewport({ width: 600, height: 600 }, 9)).toBe(3);
  });

  test('siempre devuelve entre 1 y la cantidad de notas', () => {
    expect(gridColumnsForViewport({ width: 0, height: 0 }, 0)).toBe(1);
    expect(gridColumnsForViewport({ width: 1000, height: 10 }, 1)).toBe(1);
    expect(gridColumnsForViewport({ width: 1000, height: 10 }, 4)).toBe(4);
    expect(gridColumnsForViewport({ width: 10, height: 1000 }, 4)).toBe(1);
  });

  test('sanea NaN e infinitos sin salir de 1..count', () => {
    const square = { width: 600, height: 600 };
    expect(gridColumnsForViewport({ width: Number.NaN, height: Number.NaN }, 9)).toBe(3);
    expect(gridColumnsForViewport({ width: Number.POSITIVE_INFINITY, height: Number.NEGATIVE_INFINITY }, 9)).toBe(3);
    expect(gridColumnsForViewport(square, Number.NaN)).toBe(1);
    expect(gridColumnsForViewport(square, Number.POSITIVE_INFINITY)).toBe(1);
    expect(gridColumnsForViewport(square, -3)).toBe(1);
    expect(gridColumnsForViewport(square, 4.9)).toBe(2);
    // Cocientes extremos que desbordan o subdesbordan a infinito/cero.
    expect(gridColumnsForViewport({ width: 1e308, height: 1e-308 }, 4)).toBe(4);
    expect(gridColumnsForViewport({ width: 1e-308, height: 1e308 }, 9)).toBe(1);
    // Un count fraccionario nunca se filtra como número de columnas no entero.
    expect(gridColumnsForViewport({ width: 1000, height: 10 }, 2.5)).toBe(2);
  });
});
