import { describe, expect, test } from 'bun:test';
import { caretAfterTextChange } from '../../src/features/editor/caretTracking';

describe('caretAfterTextChange', () => {
  test('avanza al final del texto insertado al escribir', () => {
    expect(caretAfterTextChange('', '/')).toEqual({ start: 1, end: 1 });
    expect(caretAfterTextChange('/ho', '/hol')).toEqual({ start: 4, end: 4 });
  });

  test('mantiene la posición al insertar en medio', () => {
    expect(caretAfterTextChange('hola mundo', 'hola / mundo')).toEqual({ start: 6, end: 6 });
    expect(caretAfterTextChange('/abc', '/xabc')).toEqual({ start: 2, end: 2 });
  });

  test('retrocede al borrar', () => {
    expect(caretAfterTextChange('/hola', '/hol')).toEqual({ start: 4, end: 4 });
    expect(caretAfterTextChange('abc', '')).toEqual({ start: 0, end: 0 });
  });

  test('calcula tras reemplazar una selección o pegar', () => {
    expect(caretAfterTextChange('hola mundo', 'hola amigo')).toEqual({ start: 10, end: 10 });
    expect(caretAfterTextChange('a', 'abc')).toEqual({ start: 3, end: 3 });
    expect(caretAfterTextChange('hola', 'hoola')).toEqual({ start: 2, end: 2 });
  });

  test('respeta offsets UTF-16 con emoji y texto repetido', () => {
    expect(caretAfterTextChange('', '😀')).toEqual({ start: 2, end: 2 });
    expect(caretAfterTextChange('😀/', '😀/x')).toEqual({ start: 4, end: 4 });
    expect(caretAfterTextChange('/ / /', '/ / / /')).toEqual({ start: 6, end: 6 });
  });

  test('sin cambios devuelve la longitud final', () => {
    expect(caretAfterTextChange('abc', 'abc')).toEqual({ start: 3, end: 3 });
  });
});
