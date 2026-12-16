// Markdown básico: parser seguro para vista previa y utilidades de formato.
// No genera HTML ni interpreta HTML del usuario.
import { parseMediaTokenLine, scanDocumentLines } from './mediaTokens';

export interface InlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  highlight?: boolean;
  link?: string | null;
  noteId?: string;
  tag?: string;
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
export type MarkdownBlock =
  | { type: 'callout'; mark: '!' | '?'; spans: InlineSpan[] }
  | { type: 'rule' }
  | { type: 'task'; checked: boolean; offset: number; spans: InlineSpan[] }
  | { type: 'heading'; level: HeadingLevel; spans: InlineSpan[] }
  | { type: 'paragraph'; spans: InlineSpan[] }
  | { type: 'quote'; spans: InlineSpan[] }
  | { type: 'list'; items: InlineSpan[][]; markers: string[] }
  | { type: 'code'; text: string }
  | { type: 'media'; attachmentId: string; widthScale: number };

/** Solo se aceptan enlaces http/https sin espacios ni caracteres de control. */
export function isSafeHttpUrl(url: string): boolean {
  if (!url || /[\s\u0000-\u001f\u007f]/.test(url)) return false;
  if (!/^https?:\/\/[^/?#]+/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const INLINE_RE = /(\*{1,3}(?!\*)|_{1,3}(?!_)|~~|==|\x60)([^\r\n]+?)\1|\[([^\]\r\n]+)\]\(([^)\s]+)\)/g;

export interface InlineToken {
  prefix: string;
  spans: InlineSpan[];
  suffix: string;
}

/** Keep delimiters for the native editor so selection and IME offsets always match the source. */
export function inlineTokens(source: string, depth = 0): InlineToken[] {
  const tokens: InlineToken[] = [];
  const plain = (text: string) => {
    if (text) tokens.push({ prefix: '', spans: splitTags({ text }), suffix: '' });
  };
  let last = 0;
  for (const match of source.matchAll(INLINE_RE)) {
    const [raw, mark, content, label, url] = match;
    const at = match.index!;
    // An incomplete **word* must not turn into italic text while typing.
    if (mark && (source[at - 1] === mark[0] || (mark[0] === '_' && /[\p{L}\p{N}]/u.test(source[at - 1] ?? '')))) continue;
    plain(source.slice(last, at));
    if (url) {
      const note = /^nota:\/\/([a-zA-Z0-9_-]+)$/.exec(url);
      const span: InlineSpan = { text: label };
      if (note) span.noteId = note[1];
      else if (isSafeHttpUrl(url)) span.link = url;
      tokens.push({ prefix: '[', spans: [span], suffix: '](' + url + ')' });
    } else {
      const span: InlineSpan = { text: content };
      if (mark === '~~') span.strike = true;
      else if (mark === '==') span.highlight = true;
      else if (mark === '\x60') span.code = true;
      else {
        if (mark.length > 1) span.bold = true;
        if (mark.length !== 2) span.italic = true;
      }
      if (!span.code && depth < 4 && /[*_~=\x60\[]/.test(content)) {
        const inner = inlineTokens(content, depth + 1);
        tokens.push({ prefix: mark, spans: [], suffix: '' });
        for (const token of inner) {
          tokens.push({ ...token, spans: token.spans.map(child => ({ ...span, ...child })) });
        }
        tokens.push({ prefix: '', spans: [], suffix: mark });
      } else {
        tokens.push({ prefix: mark, spans: splitTags(span), suffix: mark });
      }
    }
    last = at + raw.length;
  }
  plain(source.slice(last));
  return tokens;
}

export function parseInline(source: string): InlineSpan[] {
  return inlineTokens(source).flatMap(token => token.spans);
}

/** Only prose can introduce tags. Keep code, link labels and URL fragments literal. */
function splitTags(span: InlineSpan): InlineSpan[] {
  if (span.code || 'link' in span || span.noteId || !span.text.includes('#')) return [span];
  const parts: InlineSpan[] = [];
  let cursor = 0;
  for (const match of span.text.matchAll(/(?:^|[\s([{¿¡,;:])(#(?:[\p{L}\p{N}_])[\p{L}\p{M}\p{N}_-]*)/gu)) {
    const tag = match[1];
    const end = match.index! + match[0].length;
    const start = end - tag.length;
    if (start > cursor) parts.push({ ...span, text: span.text.slice(cursor, start) });
    parts.push({ ...span, text: tag, tag });
    cursor = end;
  }
  if (cursor < span.text.length) parts.push({ ...span, text: span.text.slice(cursor) });
  return parts;
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines: Parameters<Parameters<typeof scanDocumentLines>[1]>[0][] = [];
  scanDocumentLines(source, line => lines.push(line));
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let markers: string[] = [];
  let quote: string[] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', spans: parseInline(paragraph.join('\n')) });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (listItems.length) {
      blocks.push({ type: 'list', markers, items: listItems.map((item) => parseInline(item)) });
      listItems = [];
      markers = [];
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      blocks.push({ type: 'quote', spans: parseInline(quote.join('\n')) });
      quote = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const item of lines) {
    const line = item.line;
    if (code !== null) {
      if (item.kind === 'fence-close') {
        blocks.push({ type: 'code', text: code.join('\n') });
        code = null;
      } else {
        code.push(line);
      }
      continue;
    }
    if (item.kind === 'fence-open') {
      flushAll();
      code = [];
      continue;
    }
    const media = parseMediaTokenLine(line);
    if (media) {
      flushAll();
      blocks.push({ type: 'media', attachmentId: media.attachmentId, widthScale: media.widthScale });
      continue;
    }
    if (!line.trim()) {
      flushAll();
      continue;
    }
    const callout = /^ {0,3}([!?])\s+(.*)$/.exec(line);
    const task = /^\s*(?:[-*+]\s+)?\[([ xX])\](?:\s+(.*)|$)/.exec(line);
    if (callout) {
      flushAll();
      blocks.push({ type: 'callout', mark: callout[1] as '!' | '?', spans: parseInline(callout[2]) });
      continue;
    }
    if (task) {
      flushAll();
      blocks.push({ type: 'task', checked: task[1] !== ' ', offset: item.start + line.indexOf('[') + 1, spans: parseInline(task[2] ?? '') });
      continue;
    }
    if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushAll();
      blocks.push({ type: 'rule' });
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushAll();
      blocks.push({
        type: 'heading',
        level: heading[1].length as HeadingLevel,
        spans: parseInline(heading[2]),
      });
      continue;
    }
    const quoteLine = line.match(/^\s{0,3}>\s?(.*)$/);
    if (quoteLine) {
      flushParagraph();
      flushList();
      quote.push(quoteLine[1]);
      continue;
    }
    const listLine = line.match(/^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/);
    if (listLine) {
      flushParagraph();
      flushQuote();
      markers.push(listLine[1] ? listLine[1] + '.' : '•');
      listItems.push(listLine[2]);
      continue;
    }
    flushList();
    flushQuote();
    paragraph.push(line.trim());
  }
  if (code !== null) blocks.push({ type: 'code', text: code.join('\n') });
  flushAll();
  return blocks;
}

export interface TextSelection {
  start: number;
  end: number;
}

export interface FormatResult {
  text: string;
  selection: TextSelection;
}

export type MarkdownFormatAction = 'bold' | 'italic' | 'code' | 'link' | 'heading' | 'list' | 'quote' | 'strike' | 'highlight' | 'important' | 'task';

function clampSelection(text: string, start: number, end: number): TextSelection {
  const a = Math.max(0, Math.min(text.length, Math.min(start, end)));
  const b = Math.max(0, Math.min(text.length, Math.max(start, end)));
  return { start: a, end: b };
}

/** Envuelve o desenvuelve una selección con marcas inline. */
export function applyInlineFormat(
  text: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string,
): FormatResult {
  const sel = clampSelection(text, start, end);
  const selected = text.slice(sel.start, sel.end);
  const alreadyWrapped =
    sel.start >= before.length &&
    text.slice(sel.start - before.length, sel.start) === before &&
    text.slice(sel.end, sel.end + after.length) === after;
  if (alreadyWrapped) {
    const newText = text.slice(0, sel.start - before.length) + selected + text.slice(sel.end + after.length);
    return {
      text: newText,
      selection: { start: sel.start - before.length, end: sel.end - before.length },
    };
  }
  if (selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length) {
    const inner = selected.slice(before.length, selected.length - after.length);
    const newText = text.slice(0, sel.start) + inner + text.slice(sel.end);
    return {
      text: newText,
      selection: { start: sel.start, end: sel.start + inner.length },
    };
  }
  const content = selected.length ? selected : placeholder;
  const newText = text.slice(0, sel.start) + before + content + after + text.slice(sel.end);
  return {
    text: newText,
    selection: { start: sel.start + before.length, end: sel.start + before.length + content.length },
  };
}

export function applyLinkFormat(text: string, start: number, end: number): FormatResult {
  const sel = clampSelection(text, start, end);
  const selected = text.slice(sel.start, sel.end) || 'texto';
  const url = 'https://';
  const inserted = `[${selected}](${url})`;
  const newText = text.slice(0, sel.start) + inserted + text.slice(sel.end);
  const urlStart = sel.start + selected.length + 3;
  return { text: newText, selection: { start: urlStart, end: urlStart + url.length } };
}

function linesTouching(text: string, start: number, end: number): { lineStart: number; lineEnd: number } {
  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  let lineEnd = text.indexOf('\n', end);
  if (lineEnd < 0) lineEnd = text.length;
  return { lineStart, lineEnd };
}

/** Alterna un prefijo de línea (encabezado, lista, cita) en todas las líneas seleccionadas. */
export function toggleLinePrefix(text: string, start: number, end: number, prefix: string, matcher?: RegExp): FormatResult {
  const sel = clampSelection(text, start, end);
  const { lineStart, lineEnd } = linesTouching(text, sel.start, sel.end);
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const test = matcher ?? new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const allPrefixed = lines.some(l => test.test(l)) && lines.every((l) => !l.trim() || test.test(l));
  let deltaFirst = 0;
  const updated = lines.map((l, index) => {
    if (!l.trim() && lines.length > 1) return l;
    if (allPrefixed) {
      const removed = l.replace(test, '');
      if (index === 0) deltaFirst = removed.length - l.length;
      return removed;
    }
    const next = prefix + l;
    if (index === 0) deltaFirst = next.length - l.length;
    return next;
  });
  const newBlock = updated.join('\n');
  const newText = text.slice(0, lineStart) + newBlock + text.slice(lineEnd);
  const lengthDelta = newBlock.length - block.length;
  return {
    text: newText,
    selection: {
      start: Math.max(lineStart, sel.start + deltaFirst),
      end: Math.max(lineStart, sel.end + lengthDelta),
    },
  };
}

export function applyMarkdownFormat(action: MarkdownFormatAction, text: string, start: number, end: number): FormatResult {
  switch (action) {
    case 'strike':
      return applyInlineFormat(text, start, end, '~~', '~~', 'texto');
    case 'highlight':
      return applyInlineFormat(text, start, end, '==', '==', 'texto');
    case 'important':
      return toggleLinePrefix(text, start, end, '! ');
    case 'task':
      return toggleLinePrefix(text, start, end, '- [ ] ', /^\s*(?:[-*+]\s+)?\[[ xX]\]\s*/);
    case 'bold':
      return applyInlineFormat(text, start, end, '**', '**', 'texto');
    case 'italic':
      return applyInlineFormat(text, start, end, '*', '*', 'texto');
    case 'code':
      return applyInlineFormat(text, start, end, '`', '`', 'código');
    case 'link':
      return applyLinkFormat(text, start, end);
    case 'heading':
      return toggleLinePrefix(text, start, end, '## ', /^#{1,6}\s+/);
    case 'list':
      return toggleLinePrefix(text, start, end, '- ', /^\s*(?:[-*+]|\d+[.)])\s+/);
    case 'quote':
      return toggleLinePrefix(text, start, end, '> ', /^\s*>\s?/);
    default:
      return { text, selection: { start, end } };
  }
}
