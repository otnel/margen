import { describe, expect, test } from 'bun:test';
import { canvasEdges, noteLink, noteLinks, remapNoteLinks } from '../../src/domain/knowledge';
import { applyMarkdownFormat, parseInline, parseMarkdown } from '../../src/domain/markdown';
import { continueList, liveMarkdown } from '../../src/features/editor/liveMarkdown';
import { canvasText } from '../../src/features/canvas/composition';
import { DocumentOperationHistory } from '../../src/domain/documentOperations';
import type { Note } from '../../src/domain/types';
import { filterChoices, replaceTrigger, runCommand, summarize, tagChoices, writingChoices, writingTrigger } from '../../src/features/editor/commands';
import { routeEdge, sourceArrowBase } from '../../src/features/canvas/layout';
import { hitCanvasRoutes, referenceTarget } from '../../src/features/canvas/spatial';
import { connectionCounts, describeEdge } from '../../src/domain/graph';
import { generateSuggestions } from '../../src/domain/suggestions';

const caret = (text: string) => ({ start: text.length, end: text.length });
const atEnd = (text: string) => writingTrigger(text, caret(text));
const note = (id: string, body: string, workspaceId = 'w'): Note => ({
  id, body, workspaceId, bodyFormat: 'markdown', preview: '', createdAt: '', updatedAt: '', revision: 1,
});

describe('formato mientras se escribe', () => {
  test('cada pulsación conserva la fuente y los índices UTF-16, incluso con delimitadores abiertos', () => {
    const source = '# Viaje 🌎\r\n! **Reservar** ==hoy==\r\n? [Mapa](nota://n_1)\n🤷🏽‍♀️ #México\n~~~md\n# literal\n~~~\n~~antes~~';
    for (let i = 0; i <= source.length; i++) {
      const partial = source.slice(0, i);
      expect(liveMarkdown(partial).map(run => run.text).join('')).toBe(partial);
    }
  });
  test('el espacio activa encabezados, avisos, preguntas y citas en el bloque activo', () => {
    for (let level = 1; level <= 6; ++level) {
      const prefix = '#'.repeat(level) + ' ';
      expect(liveMarkdown(prefix)[0]).toMatchObject({ syntax: true, heading: level });
      expect(liveMarkdown(prefix + 'texto')[1]).toMatchObject({ text: 'texto', heading: level });
    }
    expect(liveMarkdown('#viaje')).toEqual([{ text: '#viaje', tag: '#viaje' }]);
    expect(liveMarkdown('! ')[0]).toMatchObject({ marker: true, callout: true });
    expect(liveMarkdown('! **hoy**').find(s => s.bold)).toMatchObject({ text: 'hoy', callout: true });
    expect(liveMarkdown('? Lugar')[1]).toMatchObject({ text: 'Lugar', callout: true });
    expect(liveMarkdown('> Cita')[1]).toMatchObject({ text: 'Cita', quote: true });
    expect(liveMarkdown('~~~\n! literal\n~~~')[2]).toEqual({ text: '! literal', code: true, marker: false });
  });
  test('se ocultan marcadores completos y se conservan los literales', () => {
    expect(liveMarkdown('**viaje*')).toEqual([{ text: '**viaje*' }]);
    expect(parseInline('**un ==gran== viaje**')[1]).toMatchObject({ text: 'gran', bold: true, highlight: true });
    expect(parseInline('==**ya**==')[0]).toMatchObject({ text: 'ya', bold: true, highlight: true });
    expect(parseInline('**[Ruta](nota://n1)**')[0]).toMatchObject({ text: 'Ruta', bold: true, noteId: 'n1' });
    const spans = liveMarkdown('***ya*** ~~ayer~~ ==hoy== \x60#texto\x60 [Ruta](nota://123) **fin');
    expect(spans.filter(s => !s.syntax).map(s => s.text).join('')).toBe('ya ayer hoy #texto Ruta **fin');
    expect(spans.find(s => s.bold)).toMatchObject({ text: 'ya', italic: true });
    expect(spans.find(s => s.highlight)?.text).toBe('hoy');
    expect(spans.find(s => s.strike)?.text).toBe('ayer');
    expect(spans.find(s => s.code)).toEqual({ text: '#texto', code: true });
    expect(spans.find(s => s.noteId)?.text).toBe('Ruta');
  });
  test('casillas, avisos y títulos mantienen el contenido en el lienzo', () => {
    const body = '# Viaje\r\n! Reservar\r\n- [x] Tren';
    expect(parseMarkdown(body)[2]).toMatchObject({ type: 'task', checked: true, offset: body.indexOf('x') });
    expect(liveMarkdown(body).at(-1)).toMatchObject({ checked: true, text: 'Tren' });
    const { title, excerpt } = canvasText(body, 'heading');
    expect(title[0].text).toBe('Viaje');
    expect(excerpt.map(s => s.text).join('')).toBe('¡Importante!  Reservar\n☑ Tren');
    expect(excerpt.at(-1)?.strike).toBe(true);
  });
  test('Intro continúa la lista y una línea vacía la termina', () => {
    for (const [before, after] of [
      ['- pan', '- pan\n- '], ['9. café', '9. café\n10. '], ['  * [x] té', '  * [x] té\n  * [ ] '],
      ['[ ] a', '[ ] a\n[ ] '], ['1) a\r\n2) b', '1) a\r\n2) b\r\n3) '], ['- pan\n- ', '- pan\n'],
    ]) expect(continueList(before, before + '\n')).toEqual({ text: after, caret: after.length });
    expect(continueList('~~~\n- literal', '~~~\n- literal\n')).toBeNull();
    expect(continueList('- pan', '- pan\nA')).toBeNull();
    expect(continueList('- pan', '- pa\nn')).toBeNull();
  });
});

describe('escritura contextual', () => {
  test('respeta el cursor nativo tras un emoji, código, direcciones y selección', () => {
    expect(atEnd('💡 /tí')).toEqual({ kind: '/', query: 'ti', start: 3, end: 6 });
    for (const text of ['https://', 'a@b', 'aaa#bbb', '~~~md\n/ref', '    ' + String.fromCharCode(96) + ' /a', '# Encabezado', 'x /a ']) {
      expect(atEnd(text)).toBeNull();
    }
    expect(writingTrigger('/abc', { start: 0, end: 4 })).toBeNull();
    expect(writingTrigger('/abc', { start: 2, end: 2 })).toBeNull();
    expect(atEnd('~~~md\n/ref\n~~~\n@idea')?.query).toBe('idea');
  });
  test('el disparador solo mira el siguiente punto de código tras el cursor', () => {
    const at = (body: string, index: number) => writingTrigger(body, { start: index, end: index });
    for (const tail of [',mundo', '.mundo', ')mundo', ';mundo']) {
      const body = 'hola /res' + tail;
      expect(at(body, 9)).toEqual({ start: 5, end: 9, kind: '/', query: 'res' });
    }
    // Un emoji (par sustituto) no es letra: se permite el disparador aunque le siga texto.
    for (const tail of ['😀', '😀mundo', '👩‍💻x', '🤷🏽‍♀️']) {
      const body = 'hola /res' + tail;
      expect(at(body, 9)).toEqual({ start: 5, end: 9, kind: '/', query: 'res' });
    }
    // Una letra o marca justo después sigue suprimiendo el disparador.
    for (const tail of ['mundo', '_m', 'á', '1', '́']) {
      const body = 'hola /res' + tail;
      expect(at(body, 9)).toBeNull();
    }
    // Al final del cuerpo no hay siguiente carácter que bloquee el disparador.
    expect(at('hola /res', 9)).toEqual({ start: 5, end: 9, kind: '/', query: 'res' });
    expect(at('/res', 4)).toEqual({ start: 0, end: 4, kind: '/', query: 'res' });
    expect(at('💡 /tí', 6)).toEqual({ start: 3, end: 6, kind: '/', query: 'ti' });
    // Reglas de borde existentes: espacio, salto de línea o selección siguen igual.
    expect(at('hola /res ', 10)).toBeNull();
    expect(at('hola /res', 10)).toBeNull();
    expect(at('x /a\nb', 4)).toMatchObject({ kind: '/', query: 'a' });
    expect(writingTrigger('/abc', { start: 0, end: 4 })).toBeNull();
  });
  test('los disparadores se limitan a la línea y a una ventana acotada sin falsos positivos', () => {
    const longLine = 'a'.repeat(3000) + ' /tí';
    expect(writingTrigger(longLine, caret(longLine))).toEqual({ start: 3001, end: 3004, kind: '/', query: 'ti' });
    const boundary = 'x'.repeat(2500) + '/' + 'a'.repeat(1999);
    expect(writingTrigger(boundary, caret(boundary))).toBeNull();
    const spaced = 'x'.repeat(2499) + ' /' + 'a'.repeat(1999);
    expect(writingTrigger(spaced, caret(spaced))).toEqual({
      start: 2500, end: spaced.length, kind: '/', query: 'a'.repeat(1999),
    });
    expect(atEnd('a /x\nb')).toBeNull();
    const crlf = 'uno\r\n' + 'a'.repeat(2500) + ' /ok';
    expect(atEnd(crlf)).toMatchObject({ kind: '/', query: 'ok' });
  });
  test('la detección de código sigue siendo correcta con cercas lejanas en documentos largos', () => {
    const fenced = 'intro\n\n' + 'a'.repeat(2500) + '\n```\n' + 'b'.repeat(2500) + '\n/ref';
    expect(atEnd(fenced)).toBeNull();
    const closed = '```\ncode\n```\n' + 'a'.repeat(2500) + ' /ok';
    expect(atEnd(closed)).toMatchObject({ kind: '/', query: 'ok' });
    const inline = 'usa \x60x\x60 y /ok';
    expect(atEnd(inline)).toMatchObject({ kind: '/', query: 'ok' });
    const unclosed = '\x60' + 'a'.repeat(2500) + ' /x';
    expect(atEnd(unclosed)).toBeNull();
  });
  test('una operación deshacible sustituye solo el comando sin perder CRLF ni sufijo', () => {
    const prefix = '💡\r\n/tit';
    const body = prefix + '\r\n\r\nDespués';
    const result = runCommand(body, writingTrigger(body, caret(prefix))!, 'Título')!;
    expect(result.text).toBe('💡\r\n# \r\n\r\nDespués');
    expect(result.selection).toEqual(caret('💡\r\n# '));
    const history = new DocumentOperationHistory();
    history.record(body, result.text, caret(prefix), result.selection, 'explicit', 10);
    expect(history.undo(result.text)?.text).toBe(body);
    expect(history.redo(body)?.selection).toEqual(result.selection);
    expect(applyMarkdownFormat('list', '', 0, 0).text).toBe('- ');
    expect(replaceTrigger('/emoji', atEnd('/emoji')!, '💡').selection).toEqual(caret('💡'));
  });
  test('las etiquetas no confunden encabezados, código, enlaces ni prefijos', async () => {
    const body = '# Encabezado\n#Árbol #arbol **#diseño-2** #計画 #otro\n' +
      'https://a.com/#oculta [#link](https://b.com) \x60#prueba\x60\n~~~\n#ignora\n~~~';
    const keys = [...noteLinks(body).tags.keys()];
    expect(keys).toEqual(['#arbol', '#diseno-2', '#計画', '#otro']);
    expect(keys).not.toContain('#otr');
    expect(parseInline('#diseño')[0]).toMatchObject({ tag: '#diseño' });
    const choices = await writingChoices('#', '', [note('a', body)]);
    expect(filterChoices(choices, atEnd('#di')!).map(c => c.value)).toEqual(['#diseño-2']);
  });
  test('las etiquetas indexadas se mapean a opciones y se filtran al teclear', () => {
    const choices = tagChoices([{ tag: '#Árbol', count: 3 }, { tag: '#diseño-2', count: 1 }]);
    expect(choices).toEqual([
      { label: '#Árbol', value: '#Árbol' },
      { label: '#diseño-2', value: '#diseño-2' },
    ]);
    expect(filterChoices(choices, atEnd('#ar')!).map(c => c.value)).toEqual(['#Árbol']);
    expect(filterChoices(choices, atEnd('#')!)).toEqual(choices);
  });
  test('conserva referencias locales por ID, excluye literales al restaurar', () => {
    const token = noteLink(note('n_1', '# [Diseño] 😃'));
    expect(token).toBe('[Diseño 😃](nota://n_1)');
    expect(parseInline(token)[0]).toEqual({ text: 'Diseño 😃', noteId: 'n_1' });
    const examples = '\r\n~~~\r\n' + token + '\r\n~~~\r\n\x60' + token + '\x60';
    expect(remapNoteLinks(token + examples, new Map([['n_1', 'n_2']]))).toBe(token.replace('n_1', 'n_2') + examples);
    expect(noteLinks(examples).targets.size).toBe(0);
    expect(noteLinks('[a](nota://../x)').targets.size).toBe(0);
  });
  test('las flechas se derivan del texto, sin duplicar conexiones manuales ni cruzar espacios', () => {
    const a = note('a', '[b](nota://b) [b](nota://b) [c](nota://c) [d](nota://d) [a](nota://a)');
    const b = note('b', 'Título nuevo'), c = note('c', 'Otra', 'otro');
    const derived = canvasEdges([a, b, c], []);
    expect(derived).toHaveLength(1);
    expect(derived[0]).toMatchObject({ sourceId: 'a', targetId: 'b', directed: true });
    expect(canvasEdges([a, c], [])).toHaveLength(0);
    const manual = { ...derived[0], reference: undefined, id: 'manual', directed: false };
    expect(canvasEdges([a,b,c], [manual])).toEqual([manual]);
  });
  test('una sola conexión mutua conserva ambos destinos, su orientación y el recuento accesible', () => {
    const a = note('a', 'Hotel Oaxaca\n[Ciudad](nota://b)');
    const b = note('b', 'Ciudad Oaxaca\n[Hotel](nota://a)');
    const edges = canvasEdges([a, b], []);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ reference: 'mutual', sourceId: 'a', targetId: 'b' });
    expect(canvasEdges([b, a], [])).toEqual(edges);
    expect(connectionCounts(edges)).toEqual(new Map([['a', 1], ['b', 1]]));
    const titles = new Map([['a', 'Hotel'], ['b', 'Ciudad']]);
    expect(describeEdge(edges[0], titles)).toBe('Hotel y Ciudad se enlazan entre sí');
    const single = canvasEdges([note('a', 'Hotel'), b], [])[0];
    expect(describeEdge(single, titles)).toBe('Ciudad enlaza a Hotel');
    expect(generateSuggestions({ source: a, candidates: [b], existingEdges: edges })).toEqual([]);
    const sourceRect = { x: 0, y: 0, w: 100, h: 80 };
    for (const [x, y, blocked] of [[420, 0, 0], [420, 190, 0], [420, 0, 1], [0, 420, 1]]) {
      const targetRect = { ...sourceRect, x, y };
      const obstacle = { ...sourceRect, x: x ? 118 : 0, y: y ? 100 : 0 };
      const route = routeEdge(sourceRect, targetRect, blocked ? [obstacle] : []);
      const routes = [{ edge: edges[0], sourceRect, targetRect, route }];
      const start = sourceArrowBase(route), end = route.arrowBase;
      expect(Math.hypot(start.ux, start.uy)).toBeCloseTo(1);
      expect((start.x - route.samples[1].x) * start.ux + (start.y - route.samples[1].y) * start.uy).toBeGreaterThan(0);
      for (const [point, id] of [[start, 'a'], [end, 'b']] as const) {
        const hit = hitCanvasRoutes(routes, point.x, point.y, 8)!;
        expect(referenceTarget(hit, routes, point.x, point.y)).toBe(id);
      }
    }
  });
  test('filtra referencias sin volver a leer los cuerpos y detiene lecturas al cerrar', async () => {
    let closed = false;
    async function* rows() {
      try {
        yield note('a', 'México');
        yield note('b', 'Oaxaca');
      } finally {
        closed = true;
      }
    }
    const choices = await writingChoices('@', '', rows());
    expect(filterChoices(choices, atEnd('@mex')!).map(c => c.label)).toEqual(['México']);
    expect(filterChoices(choices, atEnd('@oax')!).map(c => c.label)).toEqual(['Oaxaca']);
    closed = false;
    expect(await writingChoices('@', '', rows(), () => false)).toEqual([]);
    expect(closed).toBe(true);
  });
  test('sugerencias explicables y resumen extraído del texto local', async () => {
    const body = 'Plan de viaje /sug';
    const choices = await writingChoices('/', replaceTrigger(body, atEnd(body)!, '').text, [note('a', 'Lista de viaje'), note('b', 'Taller')]);
    expect(choices).toHaveLength(1);
    expect(choices[0].hint).toBe('viaje');
    expect(summarize('Hola. Plan de viaje largo. Viaje.')).toContain('Plan de viaje largo');
    expect(runCommand('/res', atEnd('/res')!, 'Resumen')).toBeNull();
  });
});

test('el resumen omite código y medios, conserva la puntuación y nunca corta a mitad de frase', () => {
  expect(summarize('¿Qué pasa?')).toBe('¿Qué pasa?');
  expect(summarize('Hola. Plan de viaje largo. Viaje.')).toBe('Plan de viaje largo.');
  const body = 'Viaje uno. Memoria y aprendizaje en el repaso espaciado. Otra frase corta. Repaso de memoria y aprendizaje.';
  expect(summarize(body)).toBe('Memoria y aprendizaje en el repaso espaciado. Repaso de memoria y aprendizaje.');

  const long = 'La memoria y el aprendizaje mejoran con repaso espaciado porque el cerebro consolida cada recuerdo cuando vuelve a recuperarlo en el momento adecuado';
  const longSummary = summarize(`${long}.`);
  expect(longSummary).toBe(`${long}.`);
  expect(longSummary.endsWith('…')).toBe(false);

  const noisy = '```\nplan viaje viaje\n```\n\n![margen](adjunto://att_1)\n\nHola mundo.';
  expect(summarize(noisy)).toBe('Hola mundo.');
  expect(summarize('```\nsolo código\n```')).toBe('');
  expect(summarize('![margen](adjunto://att_1)')).toBe('');
});

test('si el puerto frontal queda bloqueado el conector sale por otra cara', () => {
  const a = { x: 0, y: 0, w: 100, h: 80 };
  const b = { ...a, x: 450 };
  const obstacle = { ...a, x: 118 };
  const route = routeEdge(a, b, [obstacle]);
  expect(route.kind).toBe('detour');
  expect(route.samples[0].x).toBe(50);
  expect(route.samples.some(p => p.x > 108 && p.x < 228 && p.y > -10 && p.y < 90)).toBe(false);
  expect(route.arrowBase.ux).toBe(0);
  expect(Math.abs(route.arrowBase.uy)).toBe(1);
  expect(route.d).toContain('Q');
});
