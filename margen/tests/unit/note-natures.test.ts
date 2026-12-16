import { describe, expect, test } from 'bun:test';
import { canvasText, composeNote } from '../../src/features/canvas/composition';
import type { NoteWithPlacement } from '../../src/domain/types';

function note(body: string, extra: Partial<NoteWithPlacement> = {}): NoteWithPlacement {
  return {
    id: 'n',
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    placement: { noteId: 'n', workspaceId: 'w', x: 0, y: 0, width: 208, height: 104 },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
    ...extra,
  };
}

describe('naturaleza editorial de las notas', () => {
  test('notas estándar: sin marca ni cursiva, el resumen no cambia', () => {
    const fragment = composeNote(note('Memoria'));
    expect(fragment.kind).toBe('fragment');
    expect(fragment.nature).toBe('standard');
    expect(fragment.marker).toBeNull();
    expect(fragment.italicTitle).toBe(false);
    expect(fragment.italicExcerpt).toBe(false);
    expect(fragment.displayTitle).toBe('Memoria');

    const prose = composeNote(note('Apuntes de lectura\nUna nota larga sobre memoria.'));
    expect(prose.kind).toBe('prose');
    expect(prose.nature).toBe('standard');
    expect(prose.marker).toBeNull();

    const heading = composeNote(note('# Título sin pregunta\n\nContexto.'));
    expect(heading.kind).toBe('heading');
    expect(heading.nature).toBe('standard');
  });

  test('pregunta: interrogante final, callout ? o título con ?', () => {
    const direct = composeNote(note('¿Qué es el margen?'));
    expect(direct.nature).toBe('question');
    expect(direct.marker).toBe('?');
    expect(direct.italicTitle).toBe(false);
    expect(direct.displayTitle).toBe('¿Qué es el margen?');

    const formatted = composeNote(note('**¿Por qué recordamos?**'));
    expect(formatted.nature).toBe('question');
    expect(formatted.marker).toBe('?');
    expect(formatted.displayTitle).toBe('¿Por qué recordamos?');

    const callout = composeNote(note('? Cuándo conviene revisar'));
    expect(callout.nature).toBe('question');
    expect(callout.marker).toBe('?');
    expect(callout.displayTitle).toBe('Cuándo conviene revisar');

    const heading = composeNote(note('# ¿Por qué?'));
    expect(heading.kind).toBe('heading');
    expect(heading.nature).toBe('question');
    expect(heading.marker).toBe('?');
    expect(heading.displayTitle).toBe('¿Por qué?');

    const prose = composeNote(note('¿Cómo empezar?\nPrimer párrafo de contexto para la nota.'));
    expect(prose.kind).toBe('prose');
    expect(prose.nature).toBe('question');
    expect(prose.marker).toBe('?');
    expect(prose.displayTitle).toBe('¿Cómo empezar?');
    expect(prose.displayExcerpt).toContain('Primer párrafo');
  });

  test('cita: bloque > en papel, cursiva, peso 500 y sin tracking', () => {
    const quote = composeNote(note('> La memoria es un tejido\n> que se reescribe al recordar'));
    expect(quote.nature).toBe('quote');
    expect(quote.kind).toBe('prose');
    expect(quote.surface).toBe('paper');
    expect(quote.width).toBe(272);
    expect(quote.paddingX).toBe(16);
    expect(quote.paddingY).toBe(16);
    expect(quote.titleFontWeight).toBe('500');
    expect(quote.titleLetterSpacing).toBe(0);
    expect(quote.italicTitle).toBe(true);
    expect(quote.italicExcerpt).toBe(true);
    expect(quote.marker).toBeNull();
    expect(quote.displayTitle).toBe('La memoria es un tejido');
    expect(quote.displayExcerpt).toContain('que se reescribe al recordar');
    const text = canvasText('> La memoria es un tejido\n> que se reescribe al recordar', quote.kind);
    expect(text.title.map(span => span.text).join('')).toBe('La memoria es un tejido');
    expect(text.excerpt.map(span => span.text).join('')).toContain('que se reescribe al recordar');
  });

  test('cita breve: conserva papel y ancho de prosa aunque no tenga extracto', () => {
    const single = composeNote(note('> Solo una cita breve'));
    expect(single.nature).toBe('quote');
    expect(single.kind).toBe('prose');
    expect(single.surface).toBe('paper');
    expect(single.width).toBe(272);
    expect(single.displayTitle).toBe('Solo una cita breve');
    expect(single.displayExcerpt).toBe('');
    expect(single.italicTitle).toBe(true);
  });

  test('precedencia: una cita con interrogante sigue siendo cita', () => {
    const quoteQuestion = composeNote(note('> ¿Es fiable la memoria?\n> — Una pregunta en una cita'));
    expect(quoteQuestion.nature).toBe('quote');
    expect(quoteQuestion.marker).toBeNull();
    expect(quoteQuestion.italicTitle).toBe(true);
    expect(quoteQuestion.titleFontWeight).toBe('500');
  });

  test('lista: conserva marcadores y estructura de tareas', () => {
    const bullets = composeNote(note('- uno\n- dos'));
    expect(bullets.nature).toBe('list');
    expect(bullets.kind).toBe('prose');
    expect(bullets.marker).toBeNull();
    expect(bullets.italicTitle).toBe(false);
    expect(bullets.titleFontWeight).toBe('500');
    const bulletText = canvasText('- uno\n- dos', bullets.kind);
    expect(bulletText.title.map(span => span.text).join('')).toBe('• uno');
    expect(bulletText.excerpt.map(span => span.text).join('')).toBe('• dos');

    const tasks = composeNote(note('- [ ] tarea pendiente'));
    expect(tasks.nature).toBe('list');
    expect(tasks.marker).toBeNull();
    expect(tasks.displayTitle).toBe('tarea pendiente');
    expect(canvasText('- [ ] tarea pendiente', tasks.kind).title.map(span => span.text).join('')).toContain('☐');

    const done = composeNote(note('- [x] tarea hecha'));
    expect(done.nature).toBe('list');
    expect(canvasText('- [x] tarea hecha', done.kind).title.map(span => span.text).join('')).toContain('☑');

    const numbered = composeNote(note('1. primero\n2. segundo'));
    expect(numbered.nature).toBe('list');
    const numberedText = canvasText('1. primero\n2. segundo', numbered.kind);
    expect(numberedText.title.map(span => span.text).join('')).toBe('1. primero');
    expect(numberedText.excerpt.map(span => span.text).join('')).toBe('2. segundo');

    expect(composeNote(note('* estrella')).nature).toBe('list');
    expect(composeNote(note('+ suma')).nature).toBe('list');
    // La estructura de lista prevalece sobre un interrogante en el elemento.
    const questionItem = composeNote(note('- ¿Por qué?'));
    expect(questionItem.nature).toBe('list');
    expect(questionItem.marker).toBeNull();
  });

  test('bloque de código: nunca se interpreta como pregunta, cita o lista', () => {
    const code = composeNote(note('```ts\nconst pregunta = "¿por qué?";\n> no es cita\n- no es lista\n```'));
    expect(code.kind).toBe('code');
    expect(code.nature).toBe('standard');
    expect(code.marker).toBeNull();
    expect(code.italicTitle).toBe(false);

    const fenceThenQuestion = composeNote(note('```\n¿?\n```\n¿Pregunta después?'));
    expect(fenceThenQuestion.kind).toBe('code');
    expect(fenceThenQuestion.nature).toBe('standard');
  });

  test('medios y líneas que no forman bloque especial permanecen estándar', () => {
    const media = composeNote(note('¿Foto?', { imageUri: 'file:///foto.png', attachmentCount: 1 }));
    expect(media.kind).toBe('media');
    expect(media.nature).toBe('standard');
    expect(media.marker).toBeNull();

    expect(composeNote(note('-5 grados')).nature).toBe('standard');
    expect(composeNote(note('*cursiva*')).nature).toBe('standard');
    // El bloque de código no impide que un texto anterior al ? sea estándar.
    expect(composeNote(note('Nota normal\n¿Pregunta en el extracto?')).nature).toBe('standard');
  });

  test('la caché de composición refleja los cambios de naturaleza', () => {
    const input = {
      body: 'Memoria',
      attachmentCount: 0,
      imageUri: null,
      hasSketch: false,
      sketchAttachmentId: null,
    };
    const first = composeNote(input);
    expect(first.nature).toBe('standard');
    input.body = '¿Memoria?';
    const second = composeNote(input);
    expect(second.nature).toBe('question');
    expect(second.marker).toBe('?');
    const quote = composeNote({ ...input, body: '> Memoria' });
    expect(quote.nature).toBe('quote');
    expect(quote.italicTitle).toBe(true);
  });
});
