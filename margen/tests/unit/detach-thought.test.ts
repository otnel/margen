import { describe, expect, test } from 'bun:test';
import { buildDetachedThought, detachedPlacement } from '../../src/features/editor/detachThought';
import { noteLink, noteLinks, remapNoteLinks } from '../../src/domain/knowledge';
import { parseMarkdown } from '../../src/domain/markdown';

const source = { id: 'n-fuente', body: '# Idea principal\n\nTexto original con una frase clave.' };

describe('buildDetachedThought', () => {
  test('desprende una frase en una nota nueva enlazada sin tocar la fuente', () => {
    const before = source.body;
    const thought = buildDetachedThought('  frase clave  ', source)!;
    expect(thought.fragment).toBe('frase clave');
    expect(thought.sourceTitle).toBe('Idea principal');
    expect(thought.body).toBe('frase clave\n\n— Desprendido de [Idea principal](nota://n-fuente)');
    expect(source.body).toBe(before);
  });

  test('permite una sola palabra o un emoji como fragmento', () => {
    expect(buildDetachedThought('  idea  ', source)?.fragment).toBe('idea');
    expect(buildDetachedThought('👩🏽‍🚀', source)?.fragment).toBe('👩🏽‍🚀');
  });

  test('devuelve null si la selección está vacía o solo tiene espacios', () => {
    for (const value of ['', '   ', '\t\n\r\n', '\u00a0 \t']) {
      expect(buildDetachedThought(value, source)).toBeNull();
    }
  });

  test('conserva saltos internos, recorta el exterior y compacta líneas en blanco excesivas', () => {
    const thought = buildDetachedThought('\n  Línea uno\n  Línea dos\n\n\n\nLínea tres  \n  ', source)!;
    expect(thought.fragment).toBe('Línea uno\n  Línea dos\n\nLínea tres');
    expect(thought.body).toBe(
      'Línea uno\n  Línea dos\n\nLínea tres\n\n— Desprendido de [Idea principal](nota://n-fuente)',
    );

    const spaced = buildDetachedThought('Uno  \n\n\n\nDos', source)!;
    expect(spaced.fragment).toBe('Uno  \n\nDos');
    expect(buildDetachedThought('Uno\n \n \nDos', source)?.fragment).toBe('Uno\n\nDos');
    expect(buildDetachedThought('Uno\n\nDos', source)?.fragment).toBe('Uno\n\nDos');
  });

  test('normaliza CRLF y CR a LF', () => {
    const thought = buildDetachedThought('  Uno\r\nDos\r\n\r\n\r\nTres\rCuatro  ', source)!;
    expect(thought.fragment).toBe('Uno\nDos\n\nTres\nCuatro');
    expect(thought.body).not.toContain('\r');
  });

  test('conserva Markdown, enlaces y emojis del fragmento', () => {
    const fragment = '**Idea** con [enlace](https://ejemplo.com) y 👩‍👩‍👧‍👦\n- [ ] tarea';
    const thought = buildDetachedThought(` ${fragment} `, source)!;
    expect(thought.fragment).toBe(fragment);
    expect(thought.body.startsWith(fragment + '\n\n— Desprendido de ')).toBe(true);
    expect(thought.body).toContain('[enlace](https://ejemplo.com)');
    expect(thought.body.indexOf('— Desprendido de ')).toBe(fragment.length + 2);
  });

  test('sanea el título de origen y conserva el id en la referencia', () => {
    const titled = { id: 'nota_fuente-42', body: '# [Borrador] **Idea** con `código` y a_b\n\ncuerpo' };
    const thought = buildDetachedThought('fragmento', titled)!;
    expect(thought.sourceTitle).toBe('Borrador Idea con código y ab');
    expect(thought.body).toBe(
      'fragmento\n\n— Desprendido de [Borrador Idea con código y ab](nota://nota_fuente-42)',
    );
    expect(thought.body).toContain('](nota://nota_fuente-42)');
    expect(thought.body.endsWith('— Desprendido de ' + noteLink(titled))).toBe(true);
  });

  test('usa Nota cuando el título saneado queda vacío', () => {
    const untitled = { id: 'n-vacia', body: '# []\n\ntexto' };
    const thought = buildDetachedThought('fragmento', untitled)!;
    expect(thought.sourceTitle).toBe('Nota');
    expect(thought.body).toBe('fragmento\n\n— Desprendido de [Nota](nota://n-vacia)');
  });

  test('trunca el título de origen por grafemas sin romper emojis', () => {
    const family = '👩‍👩‍👧‍👦';
    const longTitle = 'a'.repeat(48) + family + 'zzzz';
    const longSource = { id: 'n-largo', body: `# ${longTitle}` };
    const thought = buildDetachedThought('idea', longSource)!;
    expect(thought.sourceTitle).toContain(family);
    expect(thought.sourceTitle.endsWith('…')).toBe(true);
    expect(thought.body.endsWith('— Desprendido de ' + noteLink(longSource))).toBe(true);
    expect(thought.body).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  test('la referencia deriva una arista dirigida hacia la fuente y se remapea en paquetes', () => {
    const thought = buildDetachedThought('Pensamiento', source)!;
    expect(noteLinks(thought.body).targets).toEqual(new Set(['n-fuente']));

    const blocks = parseMarkdown(thought.body);
    expect(blocks).toHaveLength(2);
    const reference = blocks[1];
    expect(reference.type).toBe('paragraph');
    if (reference.type === 'paragraph') {
      expect(reference.spans.some(span => span.noteId === 'n-fuente')).toBe(true);
    }

    const restored = remapNoteLinks(thought.body, new Map([['n-fuente', 'n-restaurada']]));
    expect(restored).toBe('Pensamiento\n\n— Desprendido de [Idea principal](nota://n-restaurada)');
    expect(noteLinks(restored).targets).toEqual(new Set(['n-restaurada']));
  });

  test('separa la referencia como párrafo propio tras encabezados, listas y código cerrado', () => {
    const minimal = { id: 's', body: 'Fuente' };
    for (const fragment of ['# Encabezado', '- uno\n- dos', '```ts\nconst x = 1;\n```']) {
      const thought = buildDetachedThought(fragment, minimal)!;
      const blocks = parseMarkdown(thought.body);
      const last = blocks[blocks.length - 1];
      expect(last).toMatchObject({ type: 'paragraph' });
      if (last?.type === 'paragraph') {
        expect(last.spans.some(span => span.noteId === 's')).toBe(true);
      }
    }
  });

  test('documenta la valla de código sin cerrar: la referencia queda dentro del bloque', () => {
    const thought = buildDetachedThought('```ts\nconst x = 1;', { id: 's', body: 'Fuente' })!;
    expect(thought.fragment).toBe('```ts\nconst x = 1;');
    expect(thought.body).toBe('```ts\nconst x = 1;\n\n— Desprendido de [Fuente](nota://s)');
    const blocks = parseMarkdown(thought.body);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: 'code',
      text: 'const x = 1;\n\n— Desprendido de [Fuente](nota://s)',
    });
  });
});

describe('detachedPlacement', () => {
  test('coloca a la derecha con 48 u de separación usando el ancho de la nota', () => {
    expect(detachedPlacement({ x: 100, y: 200, width: 300, height: 90 })).toEqual({ x: 448, y: 200 });
    expect(detachedPlacement({ x: 0, y: 0, width: 144 })).toEqual({ x: 192, y: 0 });
    expect(detachedPlacement({ x: -260, y: -100, width: 300 })).toEqual({ x: 88, y: -100 });
  });

  test('sourceWidth tiene prioridad y el ancho por defecto es 272', () => {
    expect(detachedPlacement({ x: 100, y: 200, width: 300 }, 250)).toEqual({ x: 398, y: 200 });
    expect(detachedPlacement({ x: 10, y: 20 })).toEqual({ x: 330, y: 20 });
    expect(detachedPlacement({ x: 10, y: 20 }, 100)).toEqual({ x: 158, y: 20 });
  });

  test('guarda números finitos ante entradas no finitas o inválidas', () => {
    expect(detachedPlacement({ x: Number.NaN, y: Number.POSITIVE_INFINITY })).toEqual({ x: 320, y: 0 });
    expect(detachedPlacement({ x: 10, y: 20, width: Number.NaN }, Number.POSITIVE_INFINITY)).toEqual({
      x: 330,
      y: 20,
    });
    expect(detachedPlacement({ x: 10, y: 20, width: 300 }, Number.NaN)).toEqual({ x: 358, y: 20 });
    expect(detachedPlacement({ x: 10, y: 20, width: -80 })).toEqual({ x: 330, y: 20 });
    expect(detachedPlacement({ x: Number.MAX_VALUE, y: 20 })).toEqual({ x: Number.MAX_VALUE, y: 20 });
    for (const x of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const result = detachedPlacement({ x, y: x, width: x });
      expect(Number.isFinite(result.x)).toBe(true);
      expect(Number.isFinite(result.y)).toBe(true);
    }
  });
});
