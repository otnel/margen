import { noteLink, noteLinks } from '../../domain/knowledge';
import { applyMarkdownFormat, parseMarkdown, type FormatResult, type InlineSpan, type TextSelection } from '../../domain/markdown';
import { documentNewline, scanDocumentLines, stripMediaTokens } from '../../domain/mediaTokens';
import { extractTerms, scoreTerms } from '../../domain/suggestions';
import { deriveTitle, normalizeText, stripMarkdownInline } from '../../domain/text';

export interface Trigger extends TextSelection {
  kind: '/' | '@' | '#';
  query: string;
}

const TRIGGER_WINDOW = 2000;

export function writingTrigger(body: string, selection: TextSelection): Trigger | null {
  const { start, end } = selection;
  if (start !== end || end < 0 || end > body.length) return null;
  // Solo la línea actual (y como mucho sus últimos 2000 caracteres): no se corta
  // el documento completo en cada pulsación.
  const newline = end > 0 ? Math.max(body.lastIndexOf('\n', end - 1), body.lastIndexOf('\r', end - 1)) : -1;
  const lineStart = newline + 1;
  const windowStart = Math.max(lineStart, end - TRIGGER_WINDOW);
  const windowText = body.slice(windowStart, end);
  const match = /(?:^|\s)([/@#])([\p{L}\p{M}\p{N}_-]*)$/u.exec(windowText);
  if (!match) return null;
  // Si la ventana empieza a mitad de línea, `^` solo vale cuando el carácter real
  // anterior también separa (p. ej. un espacio), nunca dentro de una palabra.
  if (match.index === 0 && !/\s/.test(match[0][0]) && windowStart > 0 && !/\s/.test(body[windowStart - 1])) return null;
  const nextCodePoint = body.codePointAt(end);
  const nextChar = nextCodePoint === undefined ? '' : String.fromCodePoint(nextCodePoint);
  if (/[\p{L}\p{M}\p{N}_-]/u.test(nextChar)) return null;
  const at = end - match[2].length - 1;
  let prose = false;
  const hasCodeBefore = (() => {
    const tick = body.indexOf('\x60');
    if (tick !== -1 && tick < at) return true;
    const tilde = body.indexOf('~');
    return tilde !== -1 && tilde < at;
  })();
  if (!hasCodeBefore) {
    prose = true;
  } else {
    scanDocumentLines(body, item => {
      if (item.kind !== 'text' || at < item.start || at >= item.end) return;
      const prefix = body.slice(item.start, at).replace(/\x60[^\x60]*\x60/g, '');
      prose = !prefix.includes('\x60');
    });
  }
  return prose ? { start: at, end, kind: match[1] as Trigger['kind'], query: normalizeText(match[2]) } : null;
}

export const commands = [
  'Título', 'Lista', 'Emoji', 'Referencia', 'Etiqueta', 'Sugerir', 'Resumen',
  'Importante', 'Pregunta', 'Tarea', 'Numeración', 'Cita', 'Subtítulo', 'Negrita', 'Cursiva', 'Código', 'Enlace',
  'Tachado', 'Resaltado', 'Separador',
] as const;
export type Command = typeof commands[number];

const prefixes = { Título: '# ', Subtítulo: '## ', Lista: '- ', Cita: '> ', Importante: '! ', Pregunta: '? ', Tarea: '- [ ] ', Numeración: '1. ' };
const formats = { Negrita: 'bold', Cursiva: 'italic', Código: 'code', Enlace: 'link', Tachado: 'strike', Resaltado: 'highlight' } as const;

export function replaceTrigger(body: string, trigger: TextSelection, text: string): FormatResult {
  const at = trigger.start + text.length;
  return {
    text: body.slice(0, trigger.start) + text + body.slice(trigger.end),
    selection: { start: at, end: at },
  };
}

export function runCommand(body: string, trigger: Trigger, command: Command): FormatResult | null {
  const clean = replaceTrigger(body, trigger, '').text;
  const at = trigger.start;
  if (command in formats) return applyMarkdownFormat(formats[command as keyof typeof formats], clean, at, at);
  if (command === 'Referencia' || command === 'Etiqueta') return replaceTrigger(body, trigger, command === 'Referencia' ? '@' : '#');
  const newline = documentNewline(body);
  const needsLine = /\S/.test(body.slice(0, at).split(/[\r\n]/).pop() ?? '');
  const line = needsLine ? newline : '';
  if (command === 'Separador') return replaceTrigger(body, trigger, line + '---' + newline);
  if (command === 'Resumen') {
    const summary = summarize(clean);
    if (!summary) return null;
    return replaceTrigger(body, trigger, line + '> ' + summary + newline);
  }
  if (command in prefixes) return replaceTrigger(body, trigger, line + prefixes[command as keyof typeof prefixes]);
  return null;
}

function spansText(spans: InlineSpan[]): string {
  return spans.map(span => span.text).join('');
}

/** Divide en frases conservando su puntuación original; nunca corta a mitad de frase. */
function splitSentences(text: string): string[] {
  const source = text.replace(/\s+/g, ' ').trim();
  if (!source) return [];
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') continue;
    if (ch === '.' && i > 0 && i + 1 < source.length && /\d/.test(source[i - 1]) && /\d/.test(source[i + 1])) continue;
    let end = i + 1;
    while (end < source.length && /[.!?…]/.test(source[end])) end++;
    while (end < source.length && /["'”’»)\]]/.test(source[end])) end++;
    if (end < source.length && !/\s/.test(source[end])) continue;
    const sentence = source.slice(start, end).trim();
    if (sentence) sentences.push(sentence);
    start = end;
    while (start < source.length && /\s/.test(source[start])) start++;
    i = start - 1;
  }
  const tail = source.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences;
}

/** Extractive summary: rank by recurring terms, then preserve the author's sentence order. */
export function summarize(body: string) {
  const sentences: string[] = [];
  for (const block of parseMarkdown(body)) {
    if (block.type === 'media' || block.type === 'rule' || block.type === 'code') continue;
    if (block.type === 'list') {
      for (const item of block.items) sentences.push(...splitSentences(spansText(item)));
    } else {
      sentences.push(...splitSentences(spansText(block.spans)));
    }
  }
  if (!sentences.length) return '';
  const frequency = new Map<string, number>();
  const ranked = sentences.map((sentence, index) => {
    const terms = extractTerms(sentence);
    terms.forEach(t => frequency.set(t, (frequency.get(t) ?? 0) + 1));
    return { sentence, index, terms, score: 0 };
  });
  for (const item of ranked) {
    item.score = item.terms.reduce((sum, term) => sum + (frequency.get(term) ?? 0), 0) / Math.sqrt(item.terms.length || 1);
  }
  return ranked.filter(item => item.score).sort((a, b) => b.score - a.score)
    .slice(0, sentences.length > 3 ? 2 : 1).sort((a, b) => a.index - b.index)
    .map(item => item.sentence).join(' ');
}

export type Candidate = { id: string; body: string };
export interface Choice { label: string; value: string; hint?: string }

/** Scan once per open menu. Keep only labels and scores, never the whole workspace. */
export async function writingChoices(
  kind: Trigger['kind'], clean: string, candidates: AsyncIterable<Candidate> | Iterable<Candidate>,
  active: () => boolean = () => true,
): Promise<Choice[]> {
  const suggest = kind === '/';
  const current = suggest ? noteLinks(clean) : undefined;
  const terms = kind === '#' ? [] : extractTerms(stripMarkdownInline(stripMediaTokens(clean)));
  const scores = new Map<string, { label: string; score: number }>();
  const notes: (Choice & { score: number })[] = [];
  for await (const note of candidates) {
    if (!active()) return [];
    if (kind === '#') {
      for (const [key, label] of noteLinks(note.body).tags) {
        scores.set(key, { label, score: (scores.get(key)?.score ?? 0) + 1 });
      }
    } else {
      const label = deriveTitle(note.body);
      if (current?.targets.has(note.id)) continue;
      const { score, shared } = scoreTerms(terms, extractTerms(stripMarkdownInline(stripMediaTokens(note.body))));
      if (suggest && !shared.length) continue;
      notes.push({ label, value: noteLink(note), score, hint: suggest ? shared.slice(0, 2).join(', ') : undefined });
    }
  }
  if (kind === '#') {
    return [...scores.values()].sort((a,b) => b.score - a.score)
      .map(({ label }) => ({ label, value: label }));
  }
  return notes.sort((a,b) => b.score - a.score);
}

/** Convierte las candidatas indexadas de `note_tags` en opciones de la barra. */
export function tagChoices(tags: readonly { tag: string; count?: number }[]): Choice[] {
  return tags.map(({ tag }) => ({ label: tag, value: tag }));
}

export function filterChoices(choices: Choice[], trigger: Trigger): Choice[] {
  if (trigger.kind === '/' || !trigger.query) return choices;
  return choices.filter(({ label }) => trigger.kind === '#'
    ? normalizeText(label.slice(1)).startsWith(trigger.query)
    : normalizeText(label).includes(trigger.query));
}
