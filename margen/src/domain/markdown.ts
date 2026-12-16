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

const INLINE_RE = /(\*{1,3}(?!\*)|_{1,3}(?!_)|~~|==|\x60+)([^\r\n]+?)\1|\[([^\]\r\n]+)\]\(([^)\s]+)\)/g;
const INLINE_ESCAPABLE = /[\\`*_{}[\]()#+\-.!~=|>]/;

export interface InlineToken {
  prefix: string;
  spans: InlineSpan[];
  suffix: string;
}

/** Keep delimiters for the native editor so selection and IME offsets always match the source. */
export function inlineTokens(source: string, depth = 0): InlineToken[] {
  const tokens: InlineToken[] = [];
  const plain = (text: string) => {
    if (!text) return;
    let cursor = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\\' && i + 1 < text.length && INLINE_ESCAPABLE.test(text[i + 1])) {
        if (i > cursor) tokens.push({ prefix: '', spans: splitTags({ text: text.slice(cursor, i) }), suffix: '' });
        tokens.push({ prefix: '\\', spans: splitTags({ text: text[i + 1] }), suffix: '' });
        i += 1;
        cursor = i + 1;
      }
    }
    if (cursor < text.length) tokens.push({ prefix: '', spans: splitTags({ text: text.slice(cursor) }), suffix: '' });
  };
  let last = 0;
  const re = new RegExp(INLINE_RE.source, INLINE_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const [raw, mark, content, label, url] = match;
    const at = match.index;
    if (mark && isEscapedAt(source, at)) {
      re.lastIndex = at + 1;
      continue;
    }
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
      const markChar = mark[0];
      if (mark === '~~') span.strike = true;
      else if (mark === '==') span.highlight = true;
      else if (markChar === '\x60') span.code = true;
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
    // CommonMark: closing '#' run only counts when preceded by whitespace.
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);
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

function isRepeatedChar(value: string): boolean {
  if (!value) return false;
  const ch = value[0];
  for (let i = 1; i < value.length; i++) if (value[i] !== ch) return false;
  return true;
}

/** Una marca escapada por un número impar de barras invertidas es literal. */
function isEscapedAt(text: string, index: number): boolean {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) slashes++;
  return slashes % 2 === 1;
}

interface CodeSpanRange {
  start: number;
  innerStart: number;
  innerEnd: number;
  end: number;
}

/** Tramos de código inline con vallas de una o varias comillas invertidas. */
function findCodeSpans(line: string, base: number): CodeSpanRange[] {
  const spans: CodeSpanRange[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`' && !isEscapedAt(line, i)) {
      let openEnd = i + 1;
      while (openEnd < line.length && line[openEnd] === '`') openEnd++;
      const fence = openEnd - i;
      let j = openEnd;
      let closeStart = -1;
      let closeEnd = -1;
      while (j < line.length) {
        if (line[j] === '`' && !isEscapedAt(line, j)) {
          let k = j + 1;
          while (k < line.length && line[k] === '`') k++;
          if (k - j === fence) {
            closeStart = j;
            closeEnd = k;
            break;
          }
          j = k;
        } else {
          j++;
        }
      }
      if (closeStart >= 0) {
        spans.push({ start: base + i, innerStart: base + openEnd, innerEnd: base + closeStart, end: base + closeEnd });
        i = closeEnd;
      } else {
        i = openEnd;
      }
    } else {
      i++;
    }
  }
  return spans;
}

function codeSpansForRange(text: string, start: number, end: number): CodeSpanRange[] {
  const spans: CodeSpanRange[] = [];
  if (!text.length) return spans;
  let lineStart = start > 0 ? text.lastIndexOf('\n', start - 1) + 1 : 0;
  const maxStart = end >= text.length ? text.length - 1 : end;
  while (lineStart <= maxStart) {
    let lineEnd = text.indexOf('\n', lineStart);
    if (lineEnd < 0) lineEnd = text.length;
    spans.push(...findCodeSpans(text.slice(lineStart, lineEnd), lineStart));
    if (lineEnd >= text.length || lineEnd >= end) break;
    lineStart = lineEnd + 1;
  }
  return spans;
}

function delimiterRunBefore(text: string, pos: number, ch: string, codeSpans: CodeSpanRange[]): string {
  let start = pos;
  while (start > 0 && text[start - 1] === ch) start--;
  if (start === pos || isEscapedAt(text, start)) return '';
  if (ch !== '`' && codeSpans.some(span => start >= span.innerStart && pos <= span.innerEnd)) return '';
  return text.slice(start, pos);
}

function delimiterRunAfter(text: string, pos: number, ch: string, codeSpans: CodeSpanRange[]): string {
  let end = pos;
  while (end < text.length && text[end] === ch) end++;
  if (end === pos || isEscapedAt(text, pos)) return '';
  if (ch !== '`' && codeSpans.some(span => pos >= span.innerStart && end <= span.innerEnd)) return '';
  return text.slice(pos, end);
}

function longestRun(value: string, ch: string): number {
  let longest = 0;
  let current = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === ch) {
      current += 1;
      if (current > longest) longest = current;
    } else {
      current = 0;
    }
  }
  return longest;
}

function applyInlineFormatClassic(
  text: string,
  sel: TextSelection,
  before: string,
  after: string,
  placeholder: string,
): FormatResult {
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

/** Envuelve o desenvuelve una selección con marcas inline, respetando tiradas de delimitadores. */
export function applyInlineFormat(
  text: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string,
): FormatResult {
  const sel = clampSelection(text, start, end);
  const runAware = before === after && isRepeatedChar(before) && '`*_~='.includes(before[0]);
  if (!runAware) return applyInlineFormatClassic(text, sel, before, after, placeholder);

  const ch = before[0];
  const codeAction = ch === '`';
  const selected = text.slice(sel.start, sel.end);
  const codeSpans = codeSpansForRange(text, sel.start, sel.end);
  const enclosing = codeSpans.find(span => sel.start >= span.innerStart && sel.end <= span.innerEnd);
  // El contenido de código es literal: no se desenvuelve ni se le inyecta énfasis.
  if (!codeAction && enclosing) return { text, selection: sel };
  if (codeAction && enclosing && !(sel.start === enclosing.innerStart && sel.end === enclosing.innerEnd)) {
    return { text, selection: sel };
  }

  const openRun = delimiterRunBefore(text, sel.start, ch, codeSpans);
  const closeRun = delimiterRunAfter(text, sel.end, ch, codeSpans);
  const emphasis = ch === '*' || ch === '_';

  // 1. Par envolvente exacto (o componente de una tirada triple / valla de código).
  if (openRun && closeRun) {
    if (codeAction) {
      if (openRun.length === closeRun.length) {
        const size = openRun.length;
        const newText = text.slice(0, sel.start - size) + selected + text.slice(sel.end + size);
        return {
          text: newText,
          selection: { start: sel.start - size, end: sel.end - size },
        };
      }
    } else if (openRun === before && closeRun === after) {
      const newText = text.slice(0, sel.start - before.length) + selected + text.slice(sel.end + after.length);
      return {
        text: newText,
        selection: { start: sel.start - before.length, end: sel.end - before.length },
      };
    } else if (emphasis && (before.length === 1 || before.length === 2) && openRun.length === 3 && closeRun.length === 3) {
      const size = before.length;
      const newText = text.slice(0, sel.start - size) + selected + text.slice(sel.end + size);
      return {
        text: newText,
        selection: { start: sel.start - size, end: sel.end - size },
      };
    }
  }

  // 2. Marcas incluidas dentro de la propia selección.
  if (selected.length) {
    let lead = 0;
    while (lead < selected.length && selected[lead] === ch) lead++;
    if (lead && (isEscapedAt(text, sel.start) || codeSpans.some(span => sel.start >= span.innerStart && sel.start < span.innerEnd))) {
      lead = 0;
    }
    let trail = 0;
    while (trail < selected.length - lead && selected[selected.length - 1 - trail] === ch) trail++;
    if (trail) {
      const trailStart = selected.length - trail;
      if (
        isEscapedAt(text, sel.start + trailStart) ||
        codeSpans.some(span => sel.start + trailStart >= span.innerStart && sel.start + trailStart < span.innerEnd)
      ) {
        trail = 0;
      }
    }
    let removeLead = 0;
    let removeTrail = 0;
    if (codeAction && lead > 0 && trail > 0 && lead === trail) {
      removeLead = lead;
      removeTrail = trail;
    } else if (emphasis && lead > 0 && trail > 0) {
      if (lead === before.length && trail === after.length) {
        removeLead = lead;
        removeTrail = trail;
      } else if ((before.length === 1 || before.length === 2) && lead === 3 && trail === 3) {
        removeLead = before.length;
        removeTrail = before.length;
      }
    } else if (
      !emphasis &&
      openRun === '' &&
      closeRun === '' &&
      lead === before.length &&
      trail === after.length
    ) {
      removeLead = lead;
      removeTrail = trail;
    }
    if (removeLead > 0 || removeTrail > 0) {
      const inner = selected.slice(removeLead, selected.length - removeTrail);
      const newText = text.slice(0, sel.start) + inner + text.slice(sel.end);
      return {
        text: newText,
        selection: { start: sel.start, end: sel.start + inner.length },
      };
    }
  }

  // 3. Envolver la selección (o el marcador de posición) sin tocar las marcas vecinas.
  const content = selected.length ? selected : placeholder;
  let open = before;
  let close = after;
  let pad = '';
  if (codeAction) {
    open = '`'.repeat(Math.max(1, longestRun(content, '`') + 1));
    close = open;
    if (content.startsWith('`') || content.endsWith('`')) pad = ' ';
  }
  const inserted = open + pad + content + pad + close;
  const newText = text.slice(0, sel.start) + inserted + text.slice(sel.end);
  const contentStart = sel.start + open.length + pad.length;
  return {
    text: newText,
    selection: { start: contentStart, end: contentStart + content.length },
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
  const lineStart = start > 0 ? text.lastIndexOf('\n', start - 1) + 1 : 0;
  let lineEnd = text.indexOf('\n', end);
  if (lineEnd < 0) lineEnd = text.length;
  return { lineStart, lineEnd };
}

interface LineInfo {
  oldStart: number;
  oldLength: number;
  newStart: number;
  oldPrefixLen: number;
  newPrefixLen: number;
}

interface LineTransform {
  text: string;
  oldPrefixLen: number;
  newPrefixLen: number;
}

/** Aplica transformaciones de prefijo por línea y recalcula la selección con los deltas reales. */
function applyLineTransform(
  text: string,
  sel: TextSelection,
  lineStart: number,
  lineEnd: number,
  lines: string[],
  transform: (line: string, index: number) => LineTransform,
): FormatResult {
  const oldStarts: number[] = [];
  let oldOffset = lineStart;
  for (const line of lines) {
    oldStarts.push(oldOffset);
    oldOffset += line.length + 1;
  }
  const infos: LineInfo[] = [];
  let newBlock = '';
  let newOffset = lineStart;
  for (let i = 0; i < lines.length; i++) {
    const next = transform(lines[i], i);
    infos.push({
      oldStart: oldStarts[i],
      oldLength: lines[i].length,
      newStart: newOffset,
      oldPrefixLen: next.oldPrefixLen,
      newPrefixLen: next.newPrefixLen,
    });
    newBlock += next.text;
    if (i < lines.length - 1) newBlock += '\n';
    newOffset += next.text.length + 1;
  }
  const newText = text.slice(0, lineStart) + newBlock + text.slice(lineEnd);
  const mapPosition = (position: number): number => {
    let info = infos[infos.length - 1];
    for (const candidate of infos) {
      if (position >= candidate.oldStart && position <= candidate.oldStart + candidate.oldLength) {
        info = candidate;
        break;
      }
      if (position > candidate.oldStart + candidate.oldLength) info = candidate;
      else break;
    }
    const local = Math.max(0, position - info.oldStart);
    if (local < info.oldPrefixLen) return info.newStart + Math.min(local, info.newPrefixLen);
    return info.newStart + info.newPrefixLen + (local - info.oldPrefixLen);
  };
  const clamp = (value: number) => Math.max(0, Math.min(newText.length, value));
  let newStart = clamp(mapPosition(sel.start));
  let newEnd = clamp(mapPosition(sel.end));
  if (newStart > newEnd) [newStart, newEnd] = [newEnd, newStart];
  return { text: newText, selection: { start: newStart, end: newEnd } };
}

/** Alterna un prefijo de línea (encabezado, lista, cita) en todas las líneas seleccionadas. */
export function toggleLinePrefix(text: string, start: number, end: number, prefix: string, matcher?: RegExp): FormatResult {
  const sel = clampSelection(text, start, end);
  const { lineStart, lineEnd } = linesTouching(text, sel.start, sel.end);
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const test = matcher ?? new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const allPrefixed = lines.some(l => test.test(l)) && lines.every((l) => !l.trim() || test.test(l));
  return applyLineTransform(text, sel, lineStart, lineEnd, lines, (line) => {
    if (!line.trim() && lines.length > 1) return { text: line, oldPrefixLen: 0, newPrefixLen: 0 };
    if (allPrefixed) {
      const match = test.exec(line);
      if (!match) return { text: line, oldPrefixLen: 0, newPrefixLen: 0 };
      return {
        text: line.replace(test, ''),
        oldPrefixLen: match[0].length,
        newPrefixLen: 0,
      };
    }
    return { text: prefix + line, oldPrefixLen: 0, newPrefixLen: prefix.length };
  });
}

/** Encabezado: cada línea se transforma por separado; «## » alterna y otros niveles pasan a «## ». */
function toggleHeading(text: string, start: number, end: number): FormatResult {
  const sel = clampSelection(text, start, end);
  const { lineStart, lineEnd } = linesTouching(text, sel.start, sel.end);
  const lines = text.slice(lineStart, lineEnd).split('\n');
  return applyLineTransform(text, sel, lineStart, lineEnd, lines, (line) => {
    if (!line.trim() && lines.length > 1) return { text: line, oldPrefixLen: 0, newPrefixLen: 0 };
    const heading = /^(\s{0,3})(#{1,6})([ \t]+)/.exec(line);
    if (heading) {
      const oldPrefixLen = heading[0].length;
      const indentLen = heading[1].length;
      const rest = line.slice(oldPrefixLen);
      if (heading[2].length === 2) {
        const indent = indentLen ? line.slice(0, indentLen) : '';
        return { text: indent + rest, oldPrefixLen, newPrefixLen: indentLen };
      }
      const indent = indentLen ? line.slice(0, indentLen) : '';
      const nextPrefix = indent + '## ';
      return { text: nextPrefix + rest, oldPrefixLen, newPrefixLen: nextPrefix.length };
    }
    const indentMatch = /^[ \t]*/.exec(line)!;
    const indent = indentMatch[0];
    return {
      text: indent + '## ' + line.slice(indent.length),
      oldPrefixLen: indent.length,
      newPrefixLen: indent.length + 3,
    };
  });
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
      return toggleHeading(text, start, end);
    case 'list':
      return toggleLinePrefix(text, start, end, '- ', /^\s*(?:[-*+]|\d+[.)])\s+/);
    case 'quote':
      return toggleLinePrefix(text, start, end, '> ', /^\s*>\s?/);
    default:
      return { text, selection: { start, end } };
  }
}
