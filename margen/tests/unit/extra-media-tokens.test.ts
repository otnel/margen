import { describe, expect, test } from 'bun:test';
import {
  clampWidthScale,
  findMediaRanges,
  isMediaTokenLine,
  mediaToken,
  parseMediaToken,
  parseMediaTokenLine,
  referencedAttachmentIds,
  scanDocumentLines,
  stripMediaTokens,
  visitDocumentLines,
  type DocumentLine,
} from '../../src/domain/mediaTokens';

function collectLines(body: string): DocumentLine[] {
  const items: DocumentLine[] = [];
  scanDocumentLines(body, (item) => items.push(item));
  return items;
}

describe('parseo de tokens de medio: límites de ancho y entradas malformadas', () => {
  test('mediaToken aplica clamp de ancho y omite la consulta cuando el ancho es 1', () => {
    expect(mediaToken('att_1')).toBe('![margen](adjunto://att_1)');
    expect(mediaToken('att_1', 0.75)).toBe('![margen](adjunto://att_1?w=0.75)');
    expect(mediaToken('att_1', 0.35)).toBe('![margen](adjunto://att_1?w=0.35)');
    expect(mediaToken('att_1', 0.356)).toBe('![margen](adjunto://att_1?w=0.36)');
    expect(mediaToken('att_1', 0.994)).toBe('![margen](adjunto://att_1?w=0.99)');
    expect(mediaToken('att_1', 0.1)).toBe('![margen](adjunto://att_1?w=0.35)');
    expect(mediaToken('att_1', 0.999)).toBe('![margen](adjunto://att_1)');
    expect(mediaToken('att_1', 1.4)).toBe('![margen](adjunto://att_1)');
    expect(mediaToken('att_1', Number.NaN)).toBe('![margen](adjunto://att_1)');
    expect(mediaToken('att_1', Number.POSITIVE_INFINITY)).toBe('![margen](adjunto://att_1)');
  });

  test('clampWidthScale respeta los límites 0.35–1 y redondea a dos decimales', () => {
    expect(clampWidthScale(0.35)).toBe(0.35);
    expect(clampWidthScale(0.349)).toBe(0.35);
    expect(clampWidthScale(0.34)).toBe(0.35);
    expect(clampWidthScale(0.351)).toBe(0.35);
    expect(clampWidthScale(0.356)).toBe(0.36);
    expect(clampWidthScale(0.994)).toBe(0.99);
    expect(clampWidthScale(0.999)).toBe(1);
    expect(clampWidthScale(1)).toBe(1);
    expect(clampWidthScale(5)).toBe(1);
    expect(clampWidthScale(0)).toBe(0.35);
    expect(clampWidthScale(-1)).toBe(0.35);
    expect(clampWidthScale(Number.NaN)).toBe(1);
    expect(clampWidthScale(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampWidthScale(Number.NEGATIVE_INFINITY)).toBe(1);
  });

  test('parseMediaTokenLine interpreta el parámetro w en sus bordes', () => {
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.35)')).toEqual({ attachmentId: 'a', widthScale: 0.35 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.34)')).toEqual({ attachmentId: 'a', widthScale: 0.35 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.349)')).toEqual({ attachmentId: 'a', widthScale: 0.35 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.351)')).toEqual({ attachmentId: 'a', widthScale: 0.35 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.356)')).toEqual({ attachmentId: 'a', widthScale: 0.36 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.994)')).toEqual({ attachmentId: 'a', widthScale: 0.99 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0.999)')).toEqual({ attachmentId: 'a', widthScale: 1 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=1)')).toEqual({ attachmentId: 'a', widthScale: 1 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=1.5)')).toEqual({ attachmentId: 'a', widthScale: 1 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=0)')).toEqual({ attachmentId: 'a', widthScale: 0.35 });
    expect(parseMediaTokenLine('![margen](adjunto://a?w=000.50)')).toEqual({ attachmentId: 'a', widthScale: 0.5 });
    expect(parseMediaTokenLine('![margen](adjunto://a)')).toEqual({ attachmentId: 'a', widthScale: 1 });
    expect(parseMediaTokenLine('  \t![margen](adjunto://a?w=0.75)  \t')).toEqual({ attachmentId: 'a', widthScale: 0.75 });
  });

  test('acepta identificadores con letras, dígitos, _, ., : y -', () => {
    expect(parseMediaTokenLine('![margen](adjunto://att_1.v2-b:3?w=0.5)')).toEqual({
      attachmentId: 'att_1.v2-b:3',
      widthScale: 0.5,
    });
    expect(parseMediaTokenLine('![margen](adjunto://A9._-:)')).toEqual({ attachmentId: 'A9._-:', widthScale: 1 });
  });

  test('rechaza tokens malformados', () => {
    const invalid = [
      '',
      '   ',
      '![margen](adjunto://)',
      '![margen](adjunto://a b)',
      '![margen](adjunto://a/b)',
      '![margen](adjunto://a?w=abc)',
      '![margen](adjunto://a?w=)',
      '![margen](adjunto://a?w=.5)',
      '![margen](adjunto://a?w=-0.5)',
      '![margen](adjunto://a?w=0.5.5)',
      '![margen](adjunto://a?w=0.5&x=1)',
      '![margen](adjunto://a?x=1)',
      '![margen](adjunto://a?w=0.75 )',
      '![margen](adjunto://a?w=0.75',
      '![margen](adjunto://a?w=0.75))',
      '![margen](https://x)',
      '![otro](adjunto://a)',
      '![MARGEN](adjunto://a)',
      '![margen](ADJUNTO://a)',
      '![margen]( adjunto://a)',
      '![margen](adjunto://a) extra',
      'texto ![margen](adjunto://a)',
      '![margen] (adjunto://a)',
    ];
    for (const line of invalid) {
      expect(parseMediaTokenLine(line)).toBeNull();
      expect(isMediaTokenLine(line)).toBe(false);
    }
    expect(parseMediaToken('  ![margen](adjunto://)  ')).toBeNull();
  });

  test('parseMediaToken recorta espacios externos y valida la línea', () => {
    expect(parseMediaToken('  ![margen](adjunto://att_2)  ')).toEqual({ attachmentId: 'att_2', widthScale: 1 });
    expect(parseMediaToken('\n\t![margen](adjunto://att_3?w=1.5)\t\n')).toEqual({
      attachmentId: 'att_3',
      widthScale: 1,
    });
    expect(isMediaTokenLine('  ![margen](adjunto://att_1?w=0.5)  ')).toBe(true);
    expect(isMediaTokenLine('texto ![margen](adjunto://att_1)')).toBe(false);
  });
});

describe('findMediaRanges: cercas, CRLF, tokens adyacentes y offsets UTF-16', () => {
  test('detecta un token aislado con offsets exactos y salto de línea incluido', () => {
    const body = 'x\n![margen](adjunto://a)\ny\n';
    const ranges = findMediaRanges(body);
    expect(ranges).toEqual([{ start: 2, end: 25, attachmentId: 'a', widthScale: 1 }]);
    expect(body.slice(2, 25)).toBe('![margen](adjunto://a)\n');
  });

  test('detecta múltiples tokens con anchos y líneas intermedias', () => {
    const body = [
      'Primera',
      '![margen](adjunto://a)',
      'texto entre',
      '  ![margen](adjunto://b?w=0.75)  ',
      '![margen](adjunto://c?w=0.2)',
    ].join('\n');
    const ranges = findMediaRanges(body);
    expect(ranges.map((r) => [r.attachmentId, r.widthScale])).toEqual([
      ['a', 1],
      ['b', 0.75],
      ['c', 0.35],
    ]);
    expect(ranges.map((r) => body.slice(r.start, r.end))).toEqual([
      '![margen](adjunto://a)\n',
      '  ![margen](adjunto://b?w=0.75)  \n',
      '![margen](adjunto://c?w=0.2)',
    ]);
  });

  test('detecta tokens adyacentes, con CRLF y sin salto final', () => {
    const lf = '![margen](adjunto://a)\n![margen](adjunto://b?w=0.5)';
    expect(findMediaRanges(lf)).toEqual([
      { start: 0, end: 23, attachmentId: 'a', widthScale: 1 },
      { start: 23, end: 51, attachmentId: 'b', widthScale: 0.5 },
    ]);
    expect(lf.length).toBe(51);

    const crlf = '![margen](adjunto://a)\r\n![margen](adjunto://b?w=1)';
    expect(findMediaRanges(crlf)).toEqual([
      { start: 0, end: 24, attachmentId: 'a', widthScale: 1 },
      { start: 24, end: 50, attachmentId: 'b', widthScale: 1 },
    ]);
    expect(crlf.slice(24)).toBe('![margen](adjunto://b?w=1)');
  });

  test('calcula offsets CRLF incluyendo el prefijo y el salto del token', () => {
    const body = 'A\r\n![margen](adjunto://x?w=0.5)\r\nB\r\n';
    const ranges = findMediaRanges(body);
    expect(ranges).toEqual([{ start: 3, end: 33, attachmentId: 'x', widthScale: 0.5 }]);
    expect(body.slice(ranges[0].start, ranges[0].end)).toBe('![margen](adjunto://x?w=0.5)\r\n');
    expect(body.slice(ranges[0].end)).toBe('B\r\n');
  });

  test('los offsets cuentan unidades UTF-16 con texto unicode antes y después', () => {
    const before = '😀\n![margen](adjunto://x)\nfin ñ';
    expect(findMediaRanges(before)).toEqual([{ start: 3, end: 26, attachmentId: 'x', widthScale: 1 }]);
    expect(before.slice(0, 3)).toBe('😀\n');
    expect(before.slice(26)).toBe('fin ñ');

    const after = 'pre\n![margen](adjunto://x)\n😀 post';
    expect(findMediaRanges(after)).toEqual([{ start: 4, end: 27, attachmentId: 'x', widthScale: 1 }]);
    expect(after.slice(27)).toBe('😀 post');

    const accented = 'áé\r\n![margen](adjunto://x)\r\níó';
    expect(findMediaRanges(accented)).toEqual([{ start: 4, end: 28, attachmentId: 'x', widthScale: 1 }]);
    expect(accented.slice(28)).toBe('íó');
  });

  test('ignora tokens dentro de cercas de código y reconoce los de fuera', () => {
    const body = 'antes\n```js\n![margen](adjunto://dentro)\n~~~\n![margen](adjunto://tambien-dentro)\n\n```\n![margen](adjunto://fuera)\n';
    expect(findMediaRanges(body).map((r) => r.attachmentId)).toEqual(['fuera']);

    const tilde = '~~~~md\n![margen](adjunto://a)\n~~~\n~~~~\n![margen](adjunto://b)\n';
    expect(findMediaRanges(tilde).map((r) => r.attachmentId)).toEqual(['b']);

    const unclosed = 'texto\n```\n![margen](adjunto://a)\n![margen](adjunto://b)\n';
    expect(findMediaRanges(unclosed)).toEqual([]);
  });

  test('ignora tokens antes de abrir una cerca y después de cerrarla', () => {
    const body = '![margen](adjunto://antes)\n```\n![margen](adjunto://dentro)\n```\n![margen](adjunto://despues)';
    expect(findMediaRanges(body).map((r) => r.attachmentId)).toEqual(['antes', 'despues']);
    expect(findMediaRanges(body).map((r) => body.slice(r.start, r.end))).toEqual([
      '![margen](adjunto://antes)\n',
      '![margen](adjunto://despues)',
    ]);
  });

  test('ignora tokens con formato inválido pero acepta anchos fuera de rango clampados', () => {
    const body = [
      '![margen](adjunto://a b)',
      'texto ![margen](adjunto://inline)',
      '![margen](adjunto://ok?w=5)',
      '![margen](adjunto://bad?w=abc)',
      '![margen](adjunto://bad2',
    ].join('\n');
    const ranges = findMediaRanges(body);
    expect(ranges.map((r) => [r.attachmentId, r.widthScale])).toEqual([['ok', 1]]);
    expect(body.slice(ranges[0].start, ranges[0].end)).toBe('![margen](adjunto://ok?w=5)\n');
  });
});

describe('stripMediaTokens conserva el resto de bytes y elimina solo líneas de token', () => {
  test('devuelve el texto intacto si no hay tokens', () => {
    expect(stripMediaTokens('')).toBe('');
    expect(stripMediaTokens('Solo texto con ![margen](adjunto://inline) dentro')).toBe(
      'Solo texto con ![margen](adjunto://inline) dentro',
    );
  });

  test('elimina tokens al inicio, al final y adyacentes conservando separadores', () => {
    expect(stripMediaTokens('![margen](adjunto://a)\nB')).toBe('B');
    expect(stripMediaTokens('A\n![margen](adjunto://a)')).toBe('A\n');
    expect(stripMediaTokens('![margen](adjunto://a)')).toBe('');
    expect(stripMediaTokens('A\n![margen](adjunto://a)\n![margen](adjunto://b)\nB')).toBe('A\nB');
  });

  test('conserva las líneas en blanco adyacentes al token', () => {
    expect(stripMediaTokens('A\n\n![margen](adjunto://x)\n\nB')).toBe('A\n\n\nB');
    expect(stripMediaTokens('A\n\n![margen](adjunto://x?w=0.5)\n\nB')).toBe('A\n\n\nB');
  });

  test('conserva CRLF, espacios y texto unicode alrededor de los tokens', () => {
    const body =
      'cabecera\r\n  ![margen](adjunto://a?w=0.5)  \r\n![margen](adjunto://b)\r\ntexto 😀\r\n![margen](adjunto://c)\r\nfinal';
    expect(stripMediaTokens(body)).toBe('cabecera\r\ntexto 😀\r\nfinal');
    expect(stripMediaTokens('😀\n![margen](adjunto://x)\nñ')).toBe('😀\nñ');
    expect(stripMediaTokens('\n  ![margen](adjunto://x)  \nY')).toBe('\nY');
  });

  test('coincide con eliminar los rangos devueltos por findMediaRanges', () => {
    const bodies = [
      'cabecera\r\n  ![margen](adjunto://a?w=0.5)  \r\n![margen](adjunto://b)\r\ntexto 😀\r\n![margen](adjunto://c)\r\nfinal',
      '😀\n![margen](adjunto://x)\nfin ñ',
      'A\n\n![margen](adjunto://x)\n\nB',
      'sin tokens',
    ];
    for (const body of bodies) {
      const ranges = findMediaRanges(body);
      let expected = '';
      let cursor = 0;
      for (const range of ranges) {
        expected += body.slice(cursor, range.start);
        cursor = range.end;
      }
      expected += body.slice(cursor);
      expect(stripMediaTokens(body)).toBe(expected);
    }
  });

  test('no elimina ejemplos de token dentro de cercas de código', () => {
    expect(stripMediaTokens('```\n![margen](adjunto://dentro)\n```\n![margen](adjunto://fuera)')).toBe(
      '```\n![margen](adjunto://dentro)\n```\n',
    );
    expect(stripMediaTokens('~~~\n![margen](adjunto://a)\n~~~\n![margen](adjunto://b)\nX')).toBe(
      '~~~\n![margen](adjunto://a)\n~~~\nX',
    );
  });
});

describe('scanDocumentLines y visitDocumentLines: iteración y saltos de línea', () => {
  test('un cuerpo vacío no produce elementos', () => {
    expect(collectLines('')).toEqual([]);
    const visited: unknown[] = [];
    visitDocumentLines('', (...args) => visited.push(args));
    expect(visited).toEqual([]);
  });

  test('itera líneas vacías intermedias con offsets exactos', () => {
    const items = collectLines('a\n\nb');
    expect(items).toEqual([
      { line: 'a', start: 0, end: 2, newline: '\n', kind: 'text' },
      { line: '', start: 2, end: 3, newline: '\n', kind: 'text' },
      { line: 'b', start: 3, end: 4, newline: '', kind: 'text' },
    ]);
    expect(collectLines('\n\n').map((i) => [i.line, i.start, i.end, i.newline])).toEqual([
      ['', 0, 1, '\n'],
      ['', 1, 2, '\n'],
    ]);
  });

  test('no añade una línea fantasma tras el salto final', () => {
    expect(collectLines('a\n').map((i) => [i.line, i.start, i.end, i.newline])).toEqual([['a', 0, 2, '\n']]);
    expect(collectLines('a\r\n').map((i) => [i.line, i.start, i.end, i.newline])).toEqual([['a', 0, 3, '\r\n']]);
    expect(collectLines('a').map((i) => [i.line, i.start, i.end, i.newline])).toEqual([['a', 0, 1, '']]);
  });

  test('conserva CRLF, LF, CR y saltos mixtos por línea', () => {
    expect(collectLines('a\r\n\r\nb\r\n').map((i) => [i.line, i.newline, i.start, i.end])).toEqual([
      ['a', '\r\n', 0, 3],
      ['', '\r\n', 3, 5],
      ['b', '\r\n', 5, 8],
    ]);
    expect(collectLines('a\r\nb\nc\rd').map((i) => [i.line, i.newline, i.start, i.end])).toEqual([
      ['a', '\r\n', 0, 3],
      ['b', '\n', 3, 5],
      ['c', '\r', 5, 7],
      ['d', '', 7, 8],
    ]);
    expect(collectLines('\r\n\n\r').map((i) => [i.line, i.newline, i.start, i.end])).toEqual([
      ['', '\r\n', 0, 2],
      ['', '\n', 2, 3],
      ['', '\r', 3, 4],
    ]);
  });

  test('los offsets usan unidades UTF-16 con emojis y acentos', () => {
    expect(collectLines('😀\r\nñ').map((i) => [i.line, i.newline, i.start, i.end])).toEqual([
      ['😀', '\r\n', 0, 4],
      ['ñ', '', 4, 5],
    ]);
    expect(collectLines('😀\nñ\n').map((i) => [i.line, i.newline, i.start, i.end])).toEqual([
      ['😀', '\n', 0, 3],
      ['ñ', '\n', 3, 5],
    ]);
  });

  test('reconstruye el documento con rangos contiguos y newline separado', () => {
    const bodies = [
      '',
      'a',
      'a\n',
      'a\n\nb',
      'a\r\nb\nc\rd',
      '\r\n\n\r',
      '😀\nñ',
      'antes\n```js\nx\n\n~~~\n```\ndespués\n',
      '```\r\nx\r\n```\r\ny',
    ];
    for (const body of bodies) {
      const items = collectLines(body);
      expect(items.map((i) => body.slice(i.start, i.end)).join('')).toBe(body);
      expect(items.map((i) => i.line + i.newline)).toEqual(items.map((i) => body.slice(i.start, i.end)));
      expect(items.map((i) => i.end - i.start)).toEqual(items.map((i) => i.line.length + i.newline.length));
      for (let i = 1; i < items.length; i++) expect(items[i].start).toBe(items[i - 1].end);
    }
  });

  test('visita solo líneas de texto con sus offsets y saltos de línea', () => {
    const body = 'uno\r\n\r\n```\r\ncódigo\r\n```\r\n\r\ndos\r\n';
    const visited: Array<[string, number, number, string]> = [];
    visitDocumentLines(body, (line, start, end, newline) => visited.push([line, start, end, newline]));
    expect(visited).toEqual([
      ['uno', 0, 5, '\r\n'],
      ['', 5, 7, '\r\n'],
      ['', 25, 27, '\r\n'],
      ['dos', 27, 32, '\r\n'],
    ]);
  });

  test('clasifica cercas y omite apertura, código y cierre en visitDocumentLines', () => {
    const body = 'antes\n```js\n![margen](adjunto://dentro)\n~~~\n![margen](adjunto://tambien-dentro)\n\n```\n![margen](adjunto://fuera)\n';
    const items = collectLines(body);
    expect(items.map((i) => i.kind)).toEqual([
      'text',
      'fence-open',
      'code',
      'code',
      'code',
      'code',
      'fence-close',
      'text',
    ]);
    expect(items.map((i) => i.line)).toEqual([
      'antes',
      '```js',
      '![margen](adjunto://dentro)',
      '~~~',
      '![margen](adjunto://tambien-dentro)',
      '',
      '```',
      '![margen](adjunto://fuera)',
    ]);

    const visited: string[] = [];
    visitDocumentLines(body, (line) => visited.push(line));
    expect(visited).toEqual(['antes', '![margen](adjunto://fuera)']);
  });

  test('apertura y cierre: tilde, longitud y carácter deben coincidir', () => {
    const tilde = '~~~~md\n![margen](adjunto://a)\n~~~\n~~~~\n![margen](adjunto://b)\n';
    expect(collectLines(tilde).map((i) => i.kind)).toEqual([
      'fence-open',
      'code',
      'code',
      'fence-close',
      'text',
    ]);

    const longFence = '````\n![margen](adjunto://a)\n```\n`````\n![margen](adjunto://b)\n';
    expect(collectLines(longFence).map((i) => i.kind)).toEqual([
      'fence-open',
      'code',
      'code',
      'fence-close',
      'text',
    ]);
    expect(findMediaRanges(longFence).map((r) => r.attachmentId)).toEqual(['b']);

    const differentChar = '```\ncode\n~~~\n```\n';
    expect(collectLines(differentChar).map((i) => i.kind)).toEqual([
      'fence-open',
      'code',
      'code',
      'fence-close',
    ]);
  });

  test('indentación de hasta 3 espacios abre cerca; 4 espacios es texto', () => {
    const indented = '   ```\n![margen](adjunto://a)\n   ```\n![margen](adjunto://b)\n';
    expect(collectLines(indented).map((i) => i.kind)).toEqual(['fence-open', 'code', 'fence-close', 'text']);
    expect(findMediaRanges(indented).map((r) => r.attachmentId)).toEqual(['b']);

    const fourSpaces = '    ```\n![margen](adjunto://a)\n';
    expect(collectLines(fourSpaces).map((i) => i.kind)).toEqual(['text', 'text']);
    expect(findMediaRanges(fourSpaces).map((r) => r.attachmentId)).toEqual(['a']);
  });

  test('la info de una cerca invertida no puede contener backticks; la tilde sí', () => {
    const backtickInfo = '```a`b\n![margen](adjunto://a)\n';
    expect(collectLines(backtickInfo).map((i) => i.kind)).toEqual(['text', 'text']);
    expect(findMediaRanges(backtickInfo).map((r) => r.attachmentId)).toEqual(['a']);

    const tildeInfo = '~~~a`b\n![margen](adjunto://a)\n~~~\n';
    expect(collectLines(tildeInfo).map((i) => i.kind)).toEqual(['fence-open', 'code', 'fence-close']);
    expect(findMediaRanges(tildeInfo)).toEqual([]);
  });

  test('el cierre admite espacios finales pero no texto adicional', () => {
    const trailingText = '```\ncode\n``` x\n![margen](adjunto://a)\n```\n';
    expect(collectLines(trailingText).map((i) => i.kind)).toEqual([
      'fence-open',
      'code',
      'code',
      'code',
      'fence-close',
    ]);
    expect(findMediaRanges(trailingText)).toEqual([]);

    const trailingSpace = '```\ncode\n```   \n![margen](adjunto://a)\n';
    expect(collectLines(trailingSpace).map((i) => i.kind)).toEqual([
      'fence-open',
      'code',
      'fence-close',
      'text',
    ]);
    expect(findMediaRanges(trailingSpace).map((r) => r.attachmentId)).toEqual(['a']);
  });
});

describe('referencedAttachmentIds', () => {
  test('devuelve un conjunto vacío sin tokens', () => {
    const ids = referencedAttachmentIds('Solo texto');
    expect(ids).toBeInstanceOf(Set);
    expect(ids.size).toBe(0);
    expect(referencedAttachmentIds('').size).toBe(0);
  });

  test('deduplica identificadores y conserva su orden de aparición', () => {
    const body =
      '![margen](adjunto://a)\n\n![margen](adjunto://b?w=0.5)\n\ntexto\n![margen](adjunto://a?w=0.75)\n';
    const ids = referencedAttachmentIds(body);
    expect([...ids]).toEqual(['a', 'b']);
    expect(ids.size).toBe(2);
  });

  test('excluye tokens dentro de cercas y líneas malformadas', () => {
    const body = [
      '```',
      '![margen](adjunto://code)',
      '```',
      '![margen](adjunto://real?w=0.5)',
      '~~~',
      '![margen](adjunto://also-code)',
      '~~~',
      'texto ![margen](adjunto://inline)',
      '![margen](adjunto://bad id)',
    ].join('\n');
    expect([...referencedAttachmentIds(body)]).toEqual(['real']);
  });

  test('acepta todos los caracteres válidos en el identificador', () => {
    const body = '![margen](adjunto://att_1.v2-b:3?w=0.75)\n![margen](adjunto://att_1.v2-b:3)\n';
    expect([...referencedAttachmentIds(body)]).toEqual(['att_1.v2-b:3']);
  });
});
