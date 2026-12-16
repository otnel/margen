import { describe, expect, test } from 'bun:test';
import {
  markdownRanges,
  paragraphInsertion,
  rangeFromAnchors,
  replaceSourceRange,
} from '../../src/features/editor/sourceRanges';

function sliceRanges(source: string, ranges: Array<{ start: number; end: number }>): string[] {
  return ranges.map((range) => source.slice(range.start, range.end));
}

describe('markdownRanges: encabezados, listas, tareas, citas, código y spans en línea', () => {
  test('devuelve el rango vacío para una fuente vacía', () => {
    expect(markdownRanges('')).toEqual([{ start: 0, end: 0 }]);
  });

  test('agrupa bloques contiguos y separa por líneas en blanco conservando la sintaxis', () => {
    const source =
      '# Título\n\n- Uno\n- Dos\n  - Anidado\n\n- [ ] Tarea\n- [x] Hecha\n\n> Cita\n> **Otra**\n\n`inline` y **negrita** y ==resaltado==\n';
    const ranges = markdownRanges(source);
    expect(ranges).toEqual([
      { start: 0, end: 8 },
      { start: 10, end: 33 },
      { start: 35, end: 58 },
      { start: 60, end: 77 },
      { start: 79, end: 117 },
    ]);
    expect(sliceRanges(source, ranges)).toEqual([
      '# Título',
      '- Uno\n- Dos\n  - Anidado',
      '- [ ] Tarea\n- [x] Hecha',
      '> Cita\n> **Otra**',
      '`inline` y **negrita** y ==resaltado==',
    ]);
    expect(ranges.every((range) => !source.slice(range.start, range.end).endsWith('\n'))).toBe(true);
  });

  test('una línea con solo espacios separa bloques', () => {
    const spaces = 'A\n   \nB';
    expect(markdownRanges(spaces)).toEqual([
      { start: 0, end: 1 },
      { start: 6, end: 7 },
    ]);
    expect(sliceRanges(spaces, markdownRanges(spaces))).toEqual(['A', 'B']);

    const tab = 'A\n\t\nB';
    expect(markdownRanges(tab)).toEqual([
      { start: 0, end: 1 },
      { start: 4, end: 5 },
    ]);
  });

  test('una fuente de solo espacios o saltos devuelve el rango completo', () => {
    expect(markdownRanges('   ')).toEqual([{ start: 0, end: 3 }]);
    expect(markdownRanges('\n')).toEqual([{ start: 0, end: 1 }]);
    expect(markdownRanges('\n\n')).toEqual([{ start: 0, end: 2 }]);
    expect(markdownRanges('   \n')).toEqual([{ start: 0, end: 4 }]);
    expect(markdownRanges('\r\n')).toEqual([{ start: 0, end: 2 }]);
  });

  test('mantiene la cerca y sus líneas en blanco internas como un solo rango', () => {
    const source = 'Intro\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nFin\n';
    const ranges = markdownRanges(source);
    expect(ranges).toEqual([
      { start: 0, end: 5 },
      { start: 7, end: 43 },
      { start: 45, end: 48 },
    ]);
    expect(sliceRanges(source, ranges)).toEqual([
      'Intro',
      '```js\nconst a = 1;\n\nconst b = 2;\n```',
      'Fin',
    ]);
  });

  test('conserva una cerca sin cerrar con sus líneas en blanco', () => {
    const source = 'Intro\n\n```\ncode\n\nmore\n';
    const ranges = markdownRanges(source);
    expect(ranges).toEqual([
      { start: 0, end: 5 },
      { start: 7, end: 21 },
    ]);
    expect(sliceRanges(source, ranges)).toEqual(['Intro', '```\ncode\n\nmore']);
  });

  test('acepta cercas tilde y separa por líneas en blanco fuera de la cerca', () => {
    const tilde = '~~~\na\n\nb\n~~~\n\nc';
    expect(sliceRanges(tilde, markdownRanges(tilde))).toEqual(['~~~\na\n\nb\n~~~', 'c']);

    const codeAfterHeading = 'Intro\n```\ncode\n```\n\nOutro';
    expect(sliceRanges(codeAfterHeading, markdownRanges(codeAfterHeading))).toEqual([
      'Intro\n```\ncode\n```',
      'Outro',
    ]);
  });

  test('preserva CRLF y espacios en líneas de código y bloques externos', () => {
    const source = 'A\r\n\r\n```\r\nx\r\n\r\n \r\n```\r\n\r\nB';
    const ranges = markdownRanges(source);
    expect(ranges).toEqual([
      { start: 0, end: 1 },
      { start: 5, end: 21 },
      { start: 25, end: 26 },
    ]);
    expect(sliceRanges(source, ranges)).toEqual(['A', '```\r\nx\r\n\r\n \r\n```', 'B']);

    const blankWithSpaces = 'A\r\n \r\nB';
    expect(markdownRanges(blankWithSpaces)).toEqual([
      { start: 0, end: 1 },
      { start: 6, end: 7 },
    ]);
  });

  test('excluye el salto final y calcula offsets con líneas en blanco al inicio y al final', () => {
    expect(markdownRanges('A\n')).toEqual([{ start: 0, end: 1 }]);
    expect(markdownRanges('A\n\nB\n')).toEqual([
      { start: 0, end: 1 },
      { start: 3, end: 4 },
    ]);
    const padded = '\n\nA\n\nB\n\n';
    const ranges = markdownRanges(padded);
    expect(ranges).toEqual([
      { start: 2, end: 3 },
      { start: 5, end: 6 },
    ]);
    expect(sliceRanges(padded, ranges)).toEqual(['A', 'B']);
  });
});

describe('replaceSourceRange: límites, borrado/inserción y offsets UTF-16', () => {
  test('soporta inserción, reemplazo total, borrado y reemplazo vacío', () => {
    expect(replaceSourceRange('abc', { start: 0, end: 0 }, 'X')).toBe('Xabc');
    expect(replaceSourceRange('abc', { start: 3, end: 3 }, 'X')).toBe('abcX');
    expect(replaceSourceRange('abc', { start: 0, end: 3 }, 'X')).toBe('X');
    expect(replaceSourceRange('abc', { start: 1, end: 2 }, '')).toBe('ac');
    expect(replaceSourceRange('abc', { start: 1, end: 1 }, '')).toBe('abc');
    expect(replaceSourceRange('abc', { start: 1, end: 2 }, 'XYZ')).toBe('aXYZc');
  });

  test('funciona con una fuente vacía', () => {
    expect(replaceSourceRange('', { start: 0, end: 0 }, 'Hola')).toBe('Hola');
    expect(replaceSourceRange('', { start: 0, end: 0 }, '')).toBe('');
    expect(() => replaceSourceRange('', { start: 0, end: 1 }, 'x')).toThrow(RangeError);
  });

  test('lanza RangeError con límites inválidos', () => {
    const invalid: Array<{ start: number; end: number }> = [
      { start: -1, end: 0 },
      { start: 0, end: 4 },
      { start: 2, end: 1 },
      { start: 4, end: 4 },
      { start: -2, end: -1 },
    ];
    for (const range of invalid) {
      expect(() => replaceSourceRange('abc', range, 'x')).toThrow(RangeError);
    }
    expect(() => replaceSourceRange('abc', { start: 0, end: 4 }, 'x')).toThrow('Invalid Markdown range');
  });

  test('respeta offset UTF-16 con emojis en los extremos del rango', () => {
    expect(replaceSourceRange('A😀B', { start: 1, end: 3 }, 'Z')).toBe('AZB');
    expect(replaceSourceRange('A😀B', { start: 0, end: 1 }, 'Z')).toBe('Z😀B');
    expect(replaceSourceRange('A😀B', { start: 3, end: 4 }, 'Z')).toBe('A😀Z');
    expect(replaceSourceRange('A😀B', { start: 1, end: 3 }, '✨')).toBe('A✨B');

    const repeated = '😀A😀';
    expect(repeated.length).toBe(5);
    expect(replaceSourceRange(repeated, { start: 0, end: 2 }, 'X')).toBe('XA😀');
    expect(replaceSourceRange(repeated, { start: 2, end: 5 }, 'B')).toBe('😀B');
    expect(replaceSourceRange(repeated, { start: 3, end: 5 }, '✨')).toBe('😀A✨');
    expect(replaceSourceRange(repeated, { start: 3, end: 3 }, '|')).toBe('😀A|😀');
    expect(() => replaceSourceRange('😀', { start: 0, end: 3 }, 'x')).toThrow(RangeError);
  });

  test('integra con markdownRanges preservando CRLF y bloques intactos', () => {
    const source = 'A\r\n\r\n```\r\nx\r\n\r\n```\r\n\r\nB\r\n';
    const ranges = markdownRanges(source);
    expect(sliceRanges(source, ranges)).toEqual(['A', '```\r\nx\r\n\r\n```', 'B']);

    const replacedCode = replaceSourceRange(source, ranges[1], '**Código**');
    expect(replacedCode).toBe('A\r\n\r\n**Código**\r\n\r\nB\r\n');

    const replacedLast = replaceSourceRange(source, ranges[2], '😀 fin');
    expect(replacedLast).toBe('A\r\n\r\n```\r\nx\r\n\r\n```\r\n\r\n😀 fin\r\n');

    const replacedFirst = replaceSourceRange(source, ranges[0], '# Nuevo');
    expect(replacedFirst).toBe('# Nuevo\r\n\r\n```\r\nx\r\n\r\n```\r\n\r\nB\r\n');
  });
});

describe('paragraphInsertion: bordes, nueva línea y bytes preservados', () => {
  test('coloca el párrafo según el contexto y devuelve el rango del texto insertado', () => {
    const cases: Array<[string, number, string, string, { start: number; end: number }]> = [
      ['', 0, 'X', 'X', { start: 0, end: 1 }],
      ['', -3, 'X', 'X', { start: 0, end: 1 }],
      ['', 10, 'X', 'X', { start: 0, end: 1 }],
      ['A', 0, 'X', 'X\n\nA', { start: 0, end: 1 }],
      ['A', 1, 'X', 'A\n\nX', { start: 3, end: 4 }],
      ['A', -5, 'X', 'X\n\nA', { start: 0, end: 1 }],
      ['A', 99, 'X', 'A\n\nX', { start: 3, end: 4 }],
      ['A\n', 2, 'X', 'A\n\nX', { start: 3, end: 4 }],
      ['A\n\n', 3, 'X', 'A\n\nX', { start: 3, end: 4 }],
      ['A\nB', 2, 'X', 'A\n\nX\n\nB', { start: 3, end: 4 }],
      ['A\n\nB', 3, 'X', 'A\n\nX\n\nB', { start: 3, end: 4 }],
      ['A\n\nB', 1, 'X', 'A\n\nX\n\nB', { start: 3, end: 4 }],
      ['A\n', 1, 'X', 'A\n\nX\n\n', { start: 3, end: 4 }],
      ['\nB', 0, 'X', 'X\n\nB', { start: 0, end: 1 }],
      ['Hola mundo', 5, 'X', 'Hola \n\nX\n\nmundo', { start: 7, end: 8 }],
      ['A\n\nB\n\nC', 3, 'X', 'A\n\nX\n\nB\n\nC', { start: 3, end: 4 }],
      ['A\r\nB', 3, 'X', 'A\r\n\r\nX\r\n\r\nB', { start: 5, end: 6 }],
      ['A\rB', 2, 'X', 'A\r\rX\r\rB', { start: 3, end: 4 }],
      ['A\nB\r\nC', 5, 'X', 'A\nB\r\n\r\nX\r\n\r\nC', { start: 7, end: 8 }],
      ['😀', 0, 'X', 'X\n\n😀', { start: 0, end: 1 }],
      ['😀', 2, 'X', '😀\n\nX', { start: 4, end: 5 }],
      ['A😀B', 3, 'X', 'A😀\n\nX\n\nB', { start: 5, end: 6 }],
    ];
    for (const [source, offset, text, expectedSource, expectedRange] of cases) {
      const result = paragraphInsertion(source, offset, text);
      expect(result.source).toBe(expectedSource);
      expect(result.range).toEqual(expectedRange);
      expect(result.source.slice(result.range.start, result.range.end)).toBe(text);
    }
  });

  test('conserva el texto anterior y posterior al insertar un párrafo', () => {
    const result = paragraphInsertion('Antes\n\nDespués', 7, 'Medio');
    expect(result.source).toBe('Antes\n\nMedio\n\nDespués');
    expect(result.range).toEqual({ start: 7, end: 12 });
    expect(result.source.slice(result.range.start, result.range.end)).toBe('Medio');
    expect(result.source.slice(0, 7)).toBe('Antes\n\n');
    expect(result.source.endsWith('Después')).toBe(true);
  });

  test('respeta la convención CRLF sin introducir saltos LF sueltos', () => {
    const result = paragraphInsertion('A\r\nB', 3, 'Nueva idea');
    expect(result.source).toBe('A\r\n\r\nNueva idea\r\n\r\nB');
    expect(result.range).toEqual({ start: 5, end: 15 });
    expect(result.source.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  test('respeta la convención CR sola', () => {
    const result = paragraphInsertion('A\rB', 2, 'Nueva idea');
    expect(result.source).toBe('A\r\rNueva idea\r\rB');
    expect(result.source).not.toContain('\n');
    expect(result.source.slice(result.range.start, result.range.end)).toBe('Nueva idea');
  });

  test('el rango cubre texto con saltos de línea internos y emojis', () => {
    const multi = paragraphInsertion('A', 1, 'uno\ndos');
    expect(multi.source).toBe('A\n\nuno\ndos');
    expect(multi.range).toEqual({ start: 3, end: 10 });
    expect(multi.source.slice(multi.range.start, multi.range.end)).toBe('uno\ndos');

    const emoji = paragraphInsertion('A😀B', 3, '✨ nuevo');
    expect(emoji.source).toBe('A😀\n\n✨ nuevo\n\nB');
    expect(emoji.source.slice(emoji.range.start, emoji.range.end)).toBe('✨ nuevo');
  });
});

describe('rangeFromAnchors: anclas repetidas, ausentes, vacías y unicode', () => {
  test('extrae el contenido entre anclas básicas', () => {
    expect(rangeFromAnchors('beforeNEWafter', 'before', 'after')).toEqual({ start: 6, end: 9 });
    expect(rangeFromAnchors('«hola»', '«', '»')).toEqual({ start: 1, end: 5 });
  });

  test('con prefijos y sufijos repetidos usa el primer prefijo y el último sufijo', () => {
    const brackets = '[[uno]] ** [[dos]]';
    const range = rangeFromAnchors(brackets, '[[', ']]');
    expect(range).toEqual({ start: 2, end: 16 });
    expect(brackets.slice(range!.start, range!.end)).toBe('uno]] ** [[dos');

    const words = 'pre mid pre END';
    expect(rangeFromAnchors(words, 'pre', 'END')).toEqual({ start: 3, end: 12 });
    expect(words.slice(3, 12)).toBe(' mid pre ');

    const tags = '<A><B><C>';
    expect(rangeFromAnchors(tags, '<', '>')).toEqual({ start: 1, end: 8 });
    expect(tags.slice(1, 8)).toBe('A><B><C');
  });

  test('devuelve null cuando faltan o no coinciden las anclas', () => {
    expect(rangeFromAnchors('abc', 'x', 'c')).toBeNull();
    expect(rangeFromAnchors('abc', 'a', 'x')).toBeNull();
    expect(rangeFromAnchors('abc', 'b', 'c')).toBeNull();
    expect(rangeFromAnchors('abc', 'a', 'b')).toBeNull();
    expect(rangeFromAnchors('abc', 'A', 'c')).toBeNull();
    expect(rangeFromAnchors('abc', 'a', 'C')).toBeNull();
    expect(rangeFromAnchors('abc', 'xabc', '')).toBeNull();
    expect(rangeFromAnchors('', 'a', '')).toBeNull();
    expect(rangeFromAnchors('', '', 'a')).toBeNull();
    expect(rangeFromAnchors('', 'a', 'b')).toBeNull();
  });

  test('acepta anclas vacías en cualquier extremo', () => {
    expect(rangeFromAnchors('abc', '', '')).toEqual({ start: 0, end: 3 });
    expect(rangeFromAnchors('', '', '')).toEqual({ start: 0, end: 0 });
    expect(rangeFromAnchors('😀ñ', '', '')).toEqual({ start: 0, end: 3 });
    expect(rangeFromAnchors('abc', '', 'c')).toEqual({ start: 0, end: 2 });
    expect(rangeFromAnchors('abc', 'a', '')).toEqual({ start: 1, end: 3 });
    expect(rangeFromAnchors('abc', '', 'bc')).toEqual({ start: 0, end: 1 });
    expect(rangeFromAnchors('abc', 'ab', '')).toEqual({ start: 2, end: 3 });
    expect(rangeFromAnchors('abc', '', 'abc')).toEqual({ start: 0, end: 0 });
    expect(rangeFromAnchors('abc', 'abc', '')).toEqual({ start: 3, end: 3 });
  });

  test('permite anclas adyacentes o que consumen toda la fuente', () => {
    expect(rangeFromAnchors('abcd', 'ab', 'cd')).toEqual({ start: 2, end: 2 });
    expect(rangeFromAnchors('abcd', 'a', 'bcd')).toEqual({ start: 1, end: 1 });
    expect(rangeFromAnchors('abcd', 'abc', 'd')).toEqual({ start: 3, end: 3 });
    expect(rangeFromAnchors('ab', 'a', 'b')).toEqual({ start: 1, end: 1 });
    expect(rangeFromAnchors('abc', 'ab', 'c')).toEqual({ start: 2, end: 2 });
    expect(rangeFromAnchors('ab', 'a', 'ab')).toBeNull();
    expect(rangeFromAnchors('abc', 'ab', 'bc')).toBeNull();
  });

  test('calcula longitudes UTF-16 con anclas que contienen emojis', () => {
    const wrapped = '«😀hola😀»';
    const range = rangeFromAnchors(wrapped, '«😀', '😀»');
    expect(range).toEqual({ start: 3, end: 7 });
    expect(wrapped.slice(range!.start, range!.end)).toBe('hola');

    expect(rangeFromAnchors('😀A😀', '😀', '😀')).toEqual({ start: 2, end: 3 });
    expect(rangeFromAnchors('😀', '😀', '')).toEqual({ start: 2, end: 2 });
    expect(rangeFromAnchors('', '😀', '')).toBeNull();
  });
});
