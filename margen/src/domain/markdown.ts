// Markdown básico: parser seguro para vista previa y utilidades de formato.
// No genera HTML ni interpreta HTML del usuario.
import { parseMediaTokenLine, scanDocumentLines } from './mediaTokens';

export interface InlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: string | null;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; spans: InlineSpan[] }
  | { type: 'paragraph'; spans: InlineSpan[] }
  | { type: 'quote'; spans: InlineSpan[] }
  | { type: 'list'; items: InlineSpan[][] }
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

const INLINE_RE = /(\*\*([^*\n]+)\*\*)|(__([^_\n]+)__)|(\*([^*\n]+)\*)|(`([^`\n]+)`)|(\[([^\]\n]+)\]\(([^)\s]+)\))/g;

export function parseInline(source: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  let last = 0;
  INLINE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_RE.exec(source)) !== null) {
    if (m.index > last) {
      spans.push({ text: source.slice(last, m.index) });
    }
    if (m[1] !== undefined) {
      spans.push({ text: m[2], bold: true });
    } else if (m[3] !== undefined) {
      spans.push({ text: m[4], bold: true });
    } else if (m[5] !== undefined) {
      spans.push({ text: m[6], italic: true });
    } else if (m[7] !== undefined) {
      spans.push({ text: m[8], code: true });
    } else if (m[9] !== undefined) {
      const label = m[10];
      const url = m[11];
      if (isSafeHttpUrl(url)) {
        spans.push({ text: label, link: url });
      } else {
        // Enlace no seguro o no soportado: se conserva solo el texto visible.
        spans.push({ text: label });
      }
    }
    last = INLINE_RE.lastIndex;
  }
  if (last < source.length) spans.push({ text: source.slice(last) });
  return spans.filter((s) => s.text.length > 0);
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines: Parameters<Parameters<typeof scanDocumentLines>[1]>[0][] = [];
  scanDocumentLines(source, line => lines.push(line));
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let quote: string[] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', spans: parseInline(paragraph.join(' ')) });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (listItems.length) {
      blocks.push({ type: 'list', items: listItems.map((item) => parseInline(item)) });
      listItems = [];
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      blocks.push({ type: 'quote', spans: parseInline(quote.join(' ')) });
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
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushAll();
      blocks.push({
        type: 'heading',
        level: heading[1].length as 1 | 2 | 3,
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

export type MarkdownFormatAction = 'bold' | 'italic' | 'code' | 'link' | 'heading' | 'list' | 'quote';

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
  const allPrefixed = lines.every((l) => !l.trim() || test.test(l));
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
