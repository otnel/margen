import { describe, expect, test } from 'bun:test';
import { NOTE_TEMPLATES, insertTemplate, templateBody } from '../../src/domain/templates';
import { parseMarkdown } from '../../src/domain/markdown';
import { noteLinks } from '../../src/domain/knowledge';

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

const expectedTags: Record<string, string> = {
  idea: '#idea',
  reunion: '#reunión',
  diario: '#diario',
  tarea: '#tarea',
  lectura: '#lectura',
  pregunta: '#pregunta',
  proyecto: '#proyecto',
  decision: '#decisión',
};

const expectedSections: Record<string, string[]> = {
  idea: ['La idea', 'Por qué importa', 'Siguiente paso'],
  reunion: ['Asistentes', 'Objetivos', 'Notas', 'Decisiones', 'Pendientes'],
  diario: ['Diario', 'fecha', 'Lo que pasó', 'Lo que quiero recordar'],
  tarea: ['Plazo', 'Prioridad', 'Contexto', 'Primer paso'],
  lectura: ['Fuente', 'Autor', 'Ideas clave', 'Cita', 'Enlaces'],
  pregunta: ['Hipótesis', 'Evidencia a favor', 'Evidencia en contra', 'Siguiente paso'],
  proyecto: ['Objetivo', 'Alcance', 'Dentro', 'Fuera', 'Siguientes pasos', 'Riesgos'],
  decision: ['Contexto', 'Opciones', 'Decisión', 'Por qué', 'Revisar en'],
};

describe('catálogo de plantillas', () => {
  test('incluye las ocho plantillas esperadas con ids únicos y metadatos completos', () => {
    expect(NOTE_TEMPLATES.map((template) => template.id)).toEqual(Object.keys(expectedTags));
    expect(new Set(NOTE_TEMPLATES.map((template) => template.id)).size).toBe(NOTE_TEMPLATES.length);
    expect(new Set(NOTE_TEMPLATES.map((template) => template.label)).size).toBe(NOTE_TEMPLATES.length);
    for (const template of NOTE_TEMPLATES) {
      expect(template.label.trim().length).toBeGreaterThan(0);
      expect(template.description.trim().length).toBeGreaterThan(0);
      expect(template.body.trim().length).toBeGreaterThan(0);
      expect(template.body).toBe(template.body.trim());
      expect(template.body).not.toContain('\r');
      expect(template.icon?.trim().length ?? 0).toBeGreaterThan(0);
    }
  });

  test('cada plantilla tiene encabezado, secciones útiles y etiqueta de Margen', () => {
    for (const template of NOTE_TEMPLATES) {
      const blocks = parseMarkdown(template.body);
      expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 });
      expect(blocks.some((block) => block.type === 'code')).toBe(false);
      const tags = [...noteLinks(template.body).tags.values()];
      expect(tags).toEqual([expectedTags[template.id]]);
      for (const section of expectedSections[template.id]) {
        expect(template.body).toContain(section);
      }
    }
  });

  test('usa tareas, avisos, preguntas, citas y listas según la sintaxis de Margen', () => {
    const blockTypes = (id: string) => parseMarkdown(templateBody(id)!).map((block) => block.type);
    expect(blockTypes('idea')).toContain('callout');
    expect(blockTypes('idea')).toContain('task');
    expect(blockTypes('reunion')).toContain('task');
    expect(blockTypes('diario')).toContain('callout');
    expect(blockTypes('tarea').filter((type) => type === 'task').length).toBe(3);
    expect(blockTypes('lectura')).toContain('quote');
    expect(blockTypes('lectura')).toContain('list');
    expect(blockTypes('pregunta')).toContain('list');
    expect(blockTypes('proyecto')).toContain('task');
    expect(blockTypes('decision')).toContain('list');
    const ideaCallout = parseMarkdown(templateBody('idea')!).find((block) => block.type === 'callout');
    expect(ideaCallout).toMatchObject({ type: 'callout', mark: '!' });
    const diaryCallout = parseMarkdown(templateBody('diario')!).find((block) => block.type === 'callout');
    expect(diaryCallout).toMatchObject({ type: 'callout', mark: '?' });
  });

  test('templateBody devuelve el cuerpo por id y null si no existe', () => {
    for (const template of NOTE_TEMPLATES) {
      expect(templateBody(template.id)).toBe(template.body);
    }
    for (const missing of ['', 'inexistente', 'IDEA', 'toString', '__proto__', 'constructor']) {
      expect(templateBody(missing)).toBeNull();
    }
  });
});

describe('insertTemplate', () => {
  test('en un documento vacío inserta el cuerpo y selecciona el primer texto editable', () => {
    const result = insertTemplate('', { start: 0, end: 0 }, 'idea')!;
    expect(result.text).toBe(templateBody('idea')!);
    expect(result.text.slice(result.selection.start, result.selection.end)).toBe('[Título de la idea]');
    expect(LONE_SURROGATE.test(result.text)).toBe(false);
  });

  test('sitúa la selección sobre la primera línea editable de cada plantilla', () => {
    for (const template of NOTE_TEMPLATES) {
      const result = insertTemplate('', { start: 0, end: 0 }, template.id)!;
      const selected = result.text.slice(result.selection.start, result.selection.end);
      const firstLine = template.body.split('\n')[0];
      expect(firstLine.startsWith('# ')).toBe(true);
      expect(selected).toBe(firstLine.slice(2));
      expect(result.selection.start).toBeGreaterThanOrEqual(0);
      expect(result.selection.end).toBeGreaterThanOrEqual(result.selection.start);
      expect(result.selection.end).toBeLessThanOrEqual(result.text.length);
    }
  });

  test('al inicio de un documento con contenido añade una línea en blanco intermedia', () => {
    const body = templateBody('idea')!;
    const result = insertTemplate('Hola mundo', { start: 0, end: 0 }, 'idea')!;
    expect(result.text).toBe(body + '\n\nHola mundo');
    expect(result.text.slice(result.selection.start, result.selection.end)).toBe('[Título de la idea]');
  });

  test('al final de un documento con contenido añade una línea en blanco intermedia', () => {
    const body = templateBody('idea')!;
    const result = insertTemplate('Hola', { start: 4, end: 4 }, 'idea')!;
    expect(result.text).toBe('Hola\n\n' + body);
    expect(result.selection).toEqual({
      start: 'Hola\n\n'.length + 2,
      end: 'Hola\n\n'.length + 2 + '[Título de la idea]'.length,
    });
  });

  test('en medio de un documento respeta el contenido y las líneas en blanco existentes', () => {
    const body = templateBody('idea')!;
    const afterPrefix = 'Antes\n\n';
    const result = insertTemplate('Antes\n\nDespués', { start: afterPrefix.length, end: afterPrefix.length }, 'idea')!;
    expect(result.text).toBe('Antes\n\n' + body + '\n\nDespués');
    expect(result.text.slice(result.selection.start, result.selection.end)).toBe('[Título de la idea]');
    expect(result.selection.start).toBe(afterPrefix.length + 2);
  });

  test('sustituye una selección completa y conserva el texto anterior y posterior', () => {
    const body = templateBody('idea')!;
    const before = 'Antes\nselección\nDespués';
    const start = before.indexOf('selección');
    const end = start + 'selección'.length;
    const result = insertTemplate(before, { start, end }, 'idea')!;
    expect(result.text).toBe('Antes\n\n' + body + '\n\nDespués');
    expect(result.text).not.toContain('selección');

    const inline = 'Hola mundo';
    const replaced = insertTemplate(inline, { start: 0, end: 4 }, 'idea')!;
    expect(replaced.text).toBe(body + '\n\n mundo');
    expect(replaced.selection).toEqual({ start: 2, end: 2 + '[Título de la idea]'.length });
  });

  test('respeta CRLF en el cuerpo existente y en la plantilla insertada', () => {
    const diary = templateBody('diario')!.replace(/\n/g, '\r\n');
    const prefix = 'Antes\r\n\r\n';
    const result = insertTemplate('Antes\r\n\r\nDespués', { start: prefix.length, end: prefix.length }, 'diario')!;
    expect(result.text).toBe(prefix + diary + '\r\n\r\nDespués');
    expect(result.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(result.text.slice(result.selection.start, result.selection.end)).toBe('Diario — [fecha]');
    expect(result.selection.start).toBe(prefix.length + 2);

    const appended = insertTemplate('Hola\r\n', { start: 6, end: 6 }, 'idea')!;
    expect(appended.text).toBe('Hola\r\n\r\n' + templateBody('idea')!.replace(/\n/g, '\r\n'));
    expect(appended.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  test('normaliza selecciones invertidas, fuera de rango o no finitas', () => {
    const body = templateBody('idea')!;
    const reversed = insertTemplate('abcdef', { start: 5, end: 2 }, 'idea')!;
    expect(reversed.text).toBe('ab\n\n' + body + '\n\nf');

    const outOfRange = insertTemplate('abc', { start: -50, end: 999 }, 'idea')!;
    expect(outOfRange.text).toBe(body);
    expect(outOfRange.selection).toEqual({ start: 2, end: 2 + '[Título de la idea]'.length });

    const beyondEnd = insertTemplate('abc', { start: 999, end: 999 }, 'idea')!;
    expect(beyondEnd.text).toBe('abc\n\n' + body);
    expect(beyondEnd.selection.start).toBe(5 + 2);

    const notFinite = insertTemplate('abc', { start: Number.NaN, end: Number.NaN }, 'idea')!;
    expect(notFinite.text).toBe(body + '\n\nabc');
    expect(Number.isInteger(notFinite.selection.start)).toBe(true);
    expect(Number.isInteger(notFinite.selection.end)).toBe(true);
  });

  test('mantiene límites válidos y selección sin desbordes en todos los casos', () => {
    const body = templateBody('reunion')!;
    const cases: { text: string; selection: { start: number; end: number } }[] = [
      { text: '', selection: { start: 0, end: 0 } },
      { text: '💡', selection: { start: 0, end: 2 } },
      { text: '💡 idea', selection: { start: 1, end: 1 } },
      { text: 'Antes\n\nDespués', selection: { start: 3, end: 9 } },
      { text: 'A\r\nB', selection: { start: 2, end: 2 } },
      { text: 'A\r\nB', selection: { start: 2, end: 4 } },
    ];
    for (const item of cases) {
      const result = insertTemplate(item.text, item.selection, 'reunion')!;
      expect(result.selection.start).toBeGreaterThanOrEqual(0);
      expect(result.selection.end).toBeGreaterThanOrEqual(result.selection.start);
      expect(result.selection.end).toBeLessThanOrEqual(result.text.length);
      expect(LONE_SURROGATE.test(result.text)).toBe(false);
      expect(result.text.slice(result.selection.start, result.selection.end)).toBe('Reunión: [tema] — [fecha]');
      expect(result.text).toContain(body.split('\n')[0]);
    }
  });

  test('un id desconocido devuelve null sin tocar el cuerpo', () => {
    expect(insertTemplate('hola', { start: 0, end: 0 }, 'no-existe')).toBeNull();
    expect(insertTemplate('hola', { start: 0, end: 0 }, 'toString')).toBeNull();
    expect(insertTemplate('', { start: 0, end: 0 }, '')).toBeNull();
  });

  test('nunca parte pares sustitutos en los límites de la selección', () => {
    const body = templateBody('idea')!;

    // Un cursor dentro del par se desplaza al final del emoji para no partirlo.
    const caretInside = insertTemplate('a😀b', { start: 2, end: 2 }, 'idea')!;
    expect(caretInside.text).toBe('a😀\n\n' + body + '\n\nb');
    expect(LONE_SURROGATE.test(caretInside.text)).toBe(false);

    // Un límite que corta el par incluye el emoji completo en el texto sustituido.
    for (const selection of [{ start: 1, end: 2 }, { start: 2, end: 3 }, { start: 1, end: 3 }]) {
      const result = insertTemplate('a😀b', selection, 'idea')!;
      expect(result.text).toBe('a\n\n' + body + '\n\nb');
      expect(LONE_SURROGATE.test(result.text)).toBe(false);
    }

    // Los límites válidos alrededor de un emoji lo conservan intacto.
    const afterEmoji = insertTemplate('😀', { start: 2, end: 2 }, 'idea')!;
    expect(afterEmoji.text).toBe('😀\n\n' + body);
    expect(LONE_SURROGATE.test(afterEmoji.text)).toBe(false);

    // Un cursor entre \r y \n nunca separa el salto de línea.
    const crlfCaret = insertTemplate('A\r\nB', { start: 2, end: 2 }, 'idea')!;
    expect(crlfCaret.text).toBe('A\r\n\r\n' + body.replace(/\n/g, '\r\n') + '\r\n\r\nB');
    expect(crlfCaret.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);

    // Una selección que empieza entre \r y \n incluye el salto completo.
    const crlfSelection = insertTemplate('A\r\nB', { start: 2, end: 4 }, 'idea')!;
    expect(crlfSelection.text).toBe('A\r\n\r\n' + body.replace(/\n/g, '\r\n'));
    expect(crlfSelection.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
});
