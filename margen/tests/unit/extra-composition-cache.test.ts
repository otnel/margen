import { describe, expect, test } from 'bun:test';
import {
  canvasText,
  composeNote,
  type NoteCompositionInput,
} from '../../src/features/canvas/composition';

function input(overrides: Partial<NoteCompositionInput> = {}): NoteCompositionInput {
  return {
    body: 'Nota breve',
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
    sketchAttachmentId: null,
    ...overrides,
  };
}

describe('caché de composición de notas', () => {
  test('reutiliza la composición del mismo objeto sin volver a calcularla', () => {
    const note = input({ body: 'Memoria' });
    const first = composeNote(note);
    expect(composeNote(note)).toBe(first);
  });

  test('reutiliza la composición por contenido entre objetos nuevos equivalentes', () => {
    const first = composeNote(input({ body: 'Caché por contenido' }));
    expect(composeNote(input({ body: 'Caché por contenido' }))).toBe(first);
  });

  test('separa entradas con distinto estado de adjuntos aunque compartan cuerpo', () => {
    const plain = composeNote(input({ body: 'Mismo texto' }));
    const image = composeNote(input({ body: 'Mismo texto', attachmentCount: 1, imageUri: 'file:///foto.png' }));
    const sketch = composeNote(input({ body: 'Mismo texto', attachmentCount: 1, hasSketch: true, sketchAttachmentId: 'sk' }));
    expect(image).not.toBe(plain);
    expect(sketch).not.toBe(plain);
    expect(image.kind).toBe('media');
    expect(sketch.kind).toBe('media');
    expect(plain.kind).toBe('fragment');
  });

  test('comparte la entrada por contenido cuando solo cambia la URI de la imagen', () => {
    const first = composeNote(input({ body: 'Foto compartida', attachmentCount: 1, imageUri: 'file:///a.png' }));
    const second = composeNote(input({ body: 'Foto compartida', attachmentCount: 1, imageUri: 'file:///b.png' }));
    expect(second).toBe(first);
  });

  test('invalida la caché del objeto cuando cambia su cuerpo o sus adjuntos', () => {
    const note = input({ body: 'Ideas' });
    const before = composeNote(note);
    note.body = '# Nuevo título\n\nPárrafo con suficiente contenido para ser prosa.';
    const afterBody = composeNote(note);
    expect(afterBody).not.toBe(before);
    expect(afterBody.kind).toBe('heading');

    const attach = input({ body: 'Solo nota' });
    const base = composeNote(attach);
    attach.attachmentCount = 2;
    const afterAttach = composeNote(attach);
    expect(afterAttach).not.toBe(base);
    expect(afterAttach.kind).toBe('prose');
    expect(afterAttach.metaText).toBe('2 adjuntos');
  });

  test('los cuerpos mayores que el límite de clave siguen usando la caché de objeto', () => {
    const longBody = 'x'.repeat(4097);
    const note = input({ body: longBody });
    const first = composeNote(note);
    expect(composeNote(note)).toBe(first);

    const fresh = composeNote(input({ body: longBody }));
    expect(fresh).toEqual(first);
    expect(fresh).not.toBe(first);
  });

  test('mantiene acotada la caché por contenido y desaloja la entrada más antigua', () => {
    const first = composeNote(input({ body: 'lru entrada 0' }));
    for (let i = 1; i <= 5000; i += 1) {
      composeNote(input({ body: `lru entrada ${i}` }));
    }
    const again = composeNote(input({ body: 'lru entrada 0' }));
    expect(again).toEqual(first);
    expect(again).not.toBe(first);
  });
});

describe('caché de texto enriquecido para el lienzo', () => {
  test('devuelve la misma referencia para el mismo cuerpo y tipo', () => {
    const body = '# Título\n\nPrimera línea\nSegunda línea con **negrita**';
    const first = canvasText(body, 'prose');
    expect(canvasText(body, 'prose')).toBe(first);
    expect(first.title.length).toBeGreaterThan(0);
  });

  test('separa la caché por tipo de composición', () => {
    const body = 'Línea uno\nLínea dos';
    const prose = canvasText(body, 'prose');
    const fragment = canvasText(body, 'fragment');
    expect(prose.title[0]).toEqual({ text: 'Línea uno' });
    expect(prose.excerpt).toEqual([{ text: 'Línea dos' }]);
    expect(fragment.title).toEqual([{ text: 'Línea uno' }, { text: '\n' }, { text: 'Línea dos' }]);
    expect(fragment.excerpt).toEqual([]);
    expect(fragment).not.toBe(prose);
  });

  test('limita la fuente a 4096 caracteres antes de construir la clave', () => {
    const prefix = 'a'.repeat(4096);
    const first = canvasText(prefix + 'X', 'heading');
    const second = canvasText(prefix + 'Y', 'heading');
    expect(second).toBe(first);
  });
});
