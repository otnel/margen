import { describe, expect, test } from 'bun:test';
import {
  deriveSummary,
  deriveTitle,
  normalizeText,
  truncate,
  formatBytes,
  stripMarkdownInline,
} from '../../src/domain/text';
import { applyMarkdownFormat, isSafeHttpUrl, parseInline, parseMarkdown } from '../../src/domain/markdown';

describe('texto', () => {
  test('deriva título y extracto sin tocar el cuerpo', () => {
    const body = '\n\n# Idea de producto\n\nUn bloc de notas **con IA** que conecta ideas.\n- punto uno';
    const s = deriveSummary(body);
    expect(s.title).toBe('Idea de producto');
    expect(s.excerpt).toContain('Un bloc de notas con IA');
    expect(s.excerpt).toContain('punto uno');
    expect(body).toContain('# Idea de producto');
  });
  test('sin contenido', () => {
    expect(deriveTitle('   \n ')).toBe('Sin título');
  });
  test('normaliza y trunca', () => {
    expect(normalizeText('Memoría ÁRBOL')).toBe('memoria arbol');
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
  test('el resumen es sensible a bloques y no filtra marcas de sintaxis', () => {
    expect(deriveSummary('![margen](adjunto://att_1)\n\n---\n\n! Recordar hoy\n\n- [x] Hecho\nTexto final.')).toEqual({
      title: 'Recordar hoy',
      excerpt: 'Hecho Texto final.',
    });
    expect(deriveSummary('? Duda\n> Cita\n- Uno\n- Dos')).toEqual({
      title: 'Duda',
      excerpt: 'Cita Uno Dos',
    });
    expect(deriveSummary('## Título\n\nCuerpo con **énfasis** y `código`.')).toEqual({
      title: 'Título',
      excerpt: 'Cuerpo con énfasis y código.',
    });
    expect(deriveSummary('![margen](adjunto://a)\n\n---')).toEqual({ title: 'Sin título', excerpt: '' });
  });
  test('una nota solo de código usa Código y la primera línea como extracto', () => {
    expect(deriveSummary('```ts\n\nconst x = 1;\nconst y = 2;\n```')).toEqual({
      title: 'Código',
      excerpt: 'const x = 1;',
    });
  });
  test('trunca por grafemas sin romper emojis ZWJ, banderas ni acentos combinados', () => {
    const family = '👩‍👩‍👧‍👦';
    const flag = '🇨🇷';
    const accent = 'é';
    const value = `a${family}${flag}${accent}b`;
    expect(truncate(value, 0)).toBe('');
    expect(truncate(value, -3)).toBe('');
    expect(truncate(value, 1)).toBe('…');
    expect(truncate('😀', 1)).toBe('😀');
    expect(truncate('abc', 1)).toBe('…');
    expect(truncate(value, 3)).toBe(`a${family}…`);
    expect(truncate(value, 4)).toBe(`a${family}${flag}…`);
    expect(truncate(value, 5)).toBe(value);
    expect(truncate('😀😀', 2)).toBe('😀😀');
    expect(truncate('😀😀', 3)).toBe('😀😀');
    for (const max of [2, 3, 4]) {
      const out = truncate(value, max);
      expect(out.endsWith('…')).toBe(true);
      const body = out.slice(0, -1);
      expect(value.startsWith(body)).toBe(true);
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(out)).toBe(false);
    }
  });
  test('limpia Markdown inline con escapes, vallas múltiples y énfasis anidado', () => {
    expect(stripMarkdownInline('***texto*** y **hola *mundo***')).toBe('texto y hola mundo');
    expect(stripMarkdownInline('``a ` b`` y `c`')).toBe('a ` b y c');
    expect(stripMarkdownInline('\\*literal\\* y snake_case_name')).toBe('*literal* y snake_case_name');
    expect(stripMarkdownInline('[**Enlace**](https://x.test) ![alt](adjunto://a)')).toBe('Enlace alt');
    expect(normalizeText('Memoría İ')).toBe('memoria i');
  });
});

describe('markdown', () => {
  test('bloques básicos', () => {
    const blocks = parseMarkdown('# Título\n\nTexto **fuerte** y *suave* con `código`.\n> cita\n- uno\n- dos\n```\ncode\n```');
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 });
    expect(blocks[1]).toMatchObject({ type: 'paragraph' });
    expect(blocks[1].type === 'paragraph' && blocks[1].spans.map((s) => s.text).join('')).toBe('Texto fuerte y suave con código.');
    expect(blocks.some((b) => b.type === 'quote')).toBe(true);
    expect(blocks.some((b) => b.type === 'list')).toBe(true);
    expect(blocks.some((b) => b.type === 'code' && b.text === 'code')).toBe(true);
  });
  test('urls peligrosas se rechazan y quedan como texto', () => {
    expect(isSafeHttpUrl('https://ejemplo.com/a?b=1')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,hola')).toBe(false);
    expect(isSafeHttpUrl('https://ejemplo.com/a b')).toBe(false);
    const spans = parseMarkdown('[malo](javascript:alert(1)) y [bueno](https://ok.test)')[0];
    expect(spans.type === 'paragraph' && spans.spans[0]).toMatchObject({ text: 'malo' });
    expect(spans.type === 'paragraph' && spans.spans[0].link).toBeUndefined();
    expect(JSON.stringify(spans)).toContain('https://ok.test');
  });
  test('formato negrita, encabezado, lista y enlace', () => {
    let r = applyMarkdownFormat('bold', 'hola mundo', 0, 4);
    expect(r.text).toBe('**hola** mundo');
    expect(r.text.slice(r.selection.start, r.selection.end)).toBe('hola');
    r = applyMarkdownFormat('bold', r.text, r.selection.start, r.selection.end);
    expect(r.text).toBe('hola mundo');
    r = applyMarkdownFormat('heading', 'ideas', 0, 0);
    expect(r.text).toBe('## ideas');
    r = applyMarkdownFormat('heading', r.text, 0, 0);
    expect(r.text).toBe('ideas');
    r = applyMarkdownFormat('list', 'uno\ndos', 0, 7);
    expect(r.text).toBe('- uno\n- dos');
    r = applyMarkdownFormat('link', 'ver aquí', 0, 8);
    expect(r.text).toBe('[ver aquí](https://)');
    expect(r.text.slice(r.selection.start, r.selection.end)).toBe('https://');
  });
  test('encabezado transforma cada línea por separado y recalcula la selección acumulada', () => {
    let r = applyMarkdownFormat('heading', '# Uno\n## Dos\ntres', 0, 17);
    expect(r.text).toBe('## Uno\nDos\n## tres');
    expect(r.selection).toEqual({ start: 0, end: r.text.length });
    expect(r.text.slice(r.selection.start, r.selection.end)).toBe(r.text);

    expect(applyMarkdownFormat('heading', '# A\n- B\n### C\n## D', 0, 20).text).toBe('## A\n## - B\n## C\nD');
    expect(applyMarkdownFormat('heading', '## A\nB', 0, 6).text).toBe('A\n## B');
    expect(applyMarkdownFormat('heading', '# A\nB', 0, 5)).toEqual({
      text: '## A\n## B',
      selection: { start: 0, end: 9 },
    });
    // El cursor tras el prefijo existente se conserva al alternar.
    const inserted = applyMarkdownFormat('heading', 'ideas', 0, 0);
    expect(inserted.text).toBe('## ideas');
    expect(inserted.selection).toEqual({ start: 3, end: 3 });
    const removed = applyMarkdownFormat('heading', inserted.text, inserted.selection.start, inserted.selection.end);
    expect(removed.text).toBe('ideas');
    expect(removed.selection).toEqual({ start: 0, end: 0 });
    // Selección parcial sobre la segunda línea: solo se transforma esa línea.
    const secondLine = applyMarkdownFormat('heading', '# Uno\n## Dos', 9, 12);
    expect(secondLine.text).toBe('# Uno\nDos');
    expect(secondLine.text.slice(secondLine.selection.start, secondLine.selection.end)).toBe('Dos');
    // Selección que cruza líneas con deltas distintos conserva el contenido seleccionado.
    const partial = applyMarkdownFormat('heading', '# Uno\n## Dos', 2, 12);
    expect(partial.text).toBe('## Uno\nDos');
    expect(partial.selection).toEqual({ start: 3, end: 10 });
    expect(partial.text.slice(partial.selection.start, partial.selection.end)).toBe('Uno\nDos');
  });
  test('negrita y cursiva anidadas no desenvuelven las marcas exteriores', () => {
    let r = applyMarkdownFormat('italic', '**hola**', 2, 6);
    expect(r.text).toBe('***hola***');
    expect(r.text.slice(r.selection.start, r.selection.end)).toBe('hola');
    r = applyMarkdownFormat('italic', r.text, r.selection.start, r.selection.end);
    expect(r.text).toBe('**hola**');
    expect(r.text.slice(r.selection.start, r.selection.end)).toBe('hola');

    expect(applyMarkdownFormat('bold', '*hola*', 1, 5).text).toBe('***hola***');
    expect(applyMarkdownFormat('italic', '**hola mundo**', 2, 12).text).toBe('***hola mundo***');
    expect(applyMarkdownFormat('italic', '**hola mundo**', 7, 12).text).toBe('**hola *mundo***');

    const partial = applyMarkdownFormat('italic', '**hola mundo**', 2, 6);
    expect(partial.text).toBe('***hola* mundo**');
    expect(partial.text.slice(partial.selection.start, partial.selection.end)).toBe('hola');
    expect(applyMarkdownFormat('bold', 'hola mundo', 0, 4).text).toBe('**hola** mundo');
  });
  test('triple énfasis se alterna por componente, con selección interior o completa', () => {
    expect(applyMarkdownFormat('bold', '***hola***', 3, 7).text).toBe('*hola*');
    expect(applyMarkdownFormat('italic', '***hola***', 3, 7).text).toBe('**hola**');
    expect(applyMarkdownFormat('bold', '***hola***', 0, 10).text).toBe('*hola*');
    expect(applyMarkdownFormat('italic', '***hola***', 0, 10).text).toBe('**hola**');
    const bold = applyMarkdownFormat('bold', '***hola***', 3, 7);
    expect(bold.text.slice(bold.selection.start, bold.selection.end)).toBe('hola');
    const italic = applyMarkdownFormat('italic', '***hola***', 3, 7);
    expect(italic.text.slice(italic.selection.start, italic.selection.end)).toBe('hola');
    // Al añadir sobre una selección que ya incluye marcas, solo se quita el estilo pedido.
    expect(applyMarkdownFormat('bold', '***hola***', 0, 10).selection).toEqual({ start: 0, end: 6 });
    expect(applyMarkdownFormat('italic', '***hola***', 0, 10).selection).toEqual({ start: 0, end: 8 });
  });
  test('delimitadores escapados y vallas de código múltiples permanecen literales', () => {
    const bs = String.fromCharCode(92);
    const escaped = `${bs}*hola${bs}*`;
    const r = applyMarkdownFormat('italic', escaped, 2, 6);
    expect(r.text).toBe(`${bs}**hola*${bs}*`);
    expect(r.text.startsWith(`${bs}*`)).toBe(true);
    expect(r.text.endsWith(`${bs}*`)).toBe(true);
    expect(r.text.slice(r.selection.start, r.selection.end)).toBe('hola');

    const unwrapped = applyMarkdownFormat('code', '``a ` b``', 2, 7);
    expect(unwrapped.text).toBe('a ` b');
    expect(unwrapped.text.slice(unwrapped.selection.start, unwrapped.selection.end)).toBe('a ` b');

    const source = 'usa `cmd` aquí';
    const wrapped = applyMarkdownFormat('code', source, 0, source.length);
    expect(wrapped.text).toBe('``usa `cmd` aquí``');
    expect(wrapped.text.slice(wrapped.selection.start, wrapped.selection.end)).toBe(source);

    // El énfasis dentro de código inline no se interpreta ni se desenvuelve.
    expect(applyMarkdownFormat('italic', '``*literal*``', 2, 11).text).toBe('``*literal*``');
    expect(applyMarkdownFormat('bold', '`*literal*`', 1, 10).text).toBe('`*literal*`');

    const parsedLiteral = parseInline(`${bs}*literal${bs}*`);
    expect(parsedLiteral.map((span) => span.text).join('')).toBe('*literal*');
    expect(parsedLiteral.some((span) => span.italic)).toBe(false);
    expect(parseInline('``a ` b``')).toEqual([{ text: 'a ` b', code: true }]);
  });
});
