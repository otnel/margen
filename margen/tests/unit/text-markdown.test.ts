import { describe, expect, test } from 'bun:test';
import { deriveSummary, deriveTitle, normalizeText, truncate, formatBytes } from '../../src/domain/text';
import { applyMarkdownFormat, isSafeHttpUrl, parseMarkdown } from '../../src/domain/markdown';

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
});
