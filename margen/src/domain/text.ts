// Utilidades de texto para títulos, resúmenes y estimaciones. Funciones puras.
import { parseMarkdown, type InlineSpan } from './markdown';

/** Normaliza para búsqueda: minúsculas, sin diacríticos ni marcas combinantes. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
}

export interface NoteSummary {
  title: string;
  excerpt: string;
}

const INLINE_ESCAPABLE = /[\\`*_{}[\]()#+\-.!~=|>]/;

interface LinkMatch {
  label: string;
  end: number;
}

function matchLinkAt(input: string, open: number): LinkMatch | null {
  if (input[open] !== '[') return null;
  let depth = 0;
  let i = open;
  for (; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (depth !== 0 || i >= input.length || input[i + 1] !== '(') return null;
  const closeBracket = i;
  let parens = 0;
  let j = i + 1;
  for (; j < input.length; j++) {
    const ch = input[j];
    if (ch === '\\') {
      j += 1;
      continue;
    }
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '(') parens += 1;
    else if (ch === ')') {
      parens -= 1;
      if (parens === 0) break;
    }
  }
  if (parens !== 0 || j >= input.length) return null;
  const label = input.slice(open + 1, closeBracket);
  return label ? { label, end: j + 1 } : null;
}

interface ClosingRun {
  start: number;
  runLen: number;
}

function findClosingRun(input: string, from: number, ch: string, len: number, underscore: boolean): ClosingRun | null {
  let fallback: ClosingRun | null = null;
  let i = from;
  while (i < input.length) {
    if (input[i] === '\\') {
      i += 2;
      continue;
    }
    if (input[i] !== ch) {
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < input.length && input[end] === ch) end += 1;
    const runLen = end - i;
    if (runLen === len) {
      if (!underscore || end >= input.length || !/[\p{L}\p{N}]/u.test(input[end])) {
        return { start: i, runLen };
      }
    } else if (runLen > len) {
      // Una tirada mayor puede cerrar estilos anidados: los últimos `len` caracteres cierran este.
      const start = end - len;
      if (!underscore || end >= input.length || !/[\p{L}\p{N}]/u.test(input[end])) {
        fallback = { start, runLen: len };
      }
    }
    i = end;
  }
  return fallback;
}

/** Quita formato inline sin interpretar HTML; respeta escapes y vallas de código. */
export function stripMarkdownInline(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\' && i + 1 < input.length && INLINE_ESCAPABLE.test(input[i + 1])) {
      out += input[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      let openEnd = i + 1;
      while (openEnd < input.length && input[openEnd] === '`') openEnd += 1;
      const fence = openEnd - i;
      let close = -1;
      let j = openEnd;
      while (j < input.length) {
        if (input[j] === '`') {
          let k = j + 1;
          while (k < input.length && input[k] === '`') k += 1;
          if (k - j === fence) {
            close = j;
            break;
          }
          j = k;
        } else {
          j += 1;
        }
      }
      if (close >= 0) {
        let content = input.slice(openEnd, close);
        if (content.length >= 2 && content.startsWith(' ') && content.endsWith(' ') && /\S/.test(content)) {
          content = content.slice(1, -1);
        }
        out += content;
        i = close + fence;
      } else {
        out += input.slice(i, openEnd);
        i = openEnd;
      }
      continue;
    }
    if (ch === '!' && input[i + 1] === '[') {
      const link = matchLinkAt(input, i + 1);
      if (link) {
        out += stripMarkdownInline(link.label);
        i = link.end;
        continue;
      }
    }
    if (ch === '[') {
      const link = matchLinkAt(input, i);
      if (link) {
        out += stripMarkdownInline(link.label);
        i = link.end;
        continue;
      }
    }
    if (ch === '*' || ch === '_' || ch === '~' || ch === '=') {
      let runEnd = i + 1;
      while (runEnd < input.length && input[runEnd] === ch) runEnd += 1;
      const runLen = runEnd - i;
      const valid =
        ((ch === '*' || ch === '_') && runLen >= 1 && runLen <= 3) ||
        ((ch === '~' || ch === '=') && runLen === 2);
      const intrawordUnderscore = ch === '_' && i > 0 && /[\p{L}\p{N}]/u.test(input[i - 1]);
      if (valid && !intrawordUnderscore) {
        const closer = findClosingRun(input, runEnd, ch, runLen, ch === '_');
        if (closer && closer.start > runEnd) {
          out += stripMarkdownInline(input.slice(runEnd, closer.start));
          i = closer.start + runLen;
          continue;
        }
      }
      out += input.slice(i, runEnd);
      i = runEnd;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function spansText(spans: InlineSpan[]): string {
  return spans.map(span => span.text).join('');
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

interface SummarySegment {
  kind: 'prose' | 'code';
  text: string;
}

function summarySegments(body: string): SummarySegment[] {
  const segments: SummarySegment[] = [];
  for (const block of parseMarkdown(body)) {
    if (block.type === 'media' || block.type === 'rule') continue;
    if (block.type === 'code') {
      const text = block.text.trim();
      if (text) segments.push({ kind: 'code', text });
      continue;
    }
    if (block.type === 'list') {
      for (const item of block.items) {
        for (const line of spansText(item).split(/\r?\n/)) {
          const text = collapseWhitespace(line);
          if (text) segments.push({ kind: 'prose', text });
        }
      }
      continue;
    }
    for (const line of spansText(block.spans).split(/\r?\n/)) {
      const text = collapseWhitespace(line);
      if (text) segments.push({ kind: 'prose', text });
    }
  }
  return segments;
}

const SUMMARY_CACHE = new Map<string, NoteSummary>();
const MAX_SUMMARY_CACHE = 256;
const MAX_CACHED_BODY = 50000;

function computeSummary(body: string, maxTitle: number, maxExcerpt: number): NoteSummary {
  const segments = summarySegments(body);
  const titleIndex = segments.findIndex(segment => segment.kind === 'prose');
  if (titleIndex < 0) {
    const code = segments.find(segment => segment.kind === 'code');
    if (code) {
      const firstLine = code.text.split(/\r?\n/).map(line => line.trim()).find(Boolean) ?? '';
      return { title: truncate('Código', maxTitle), excerpt: truncate(firstLine, maxExcerpt) };
    }
    return { title: 'Sin título', excerpt: '' };
  }
  const title = segments[titleIndex].text;
  const excerpt = collapseWhitespace(
    segments.filter((_, index) => index !== titleIndex).map(segment => segment.text).join(' '),
  );
  return {
    title: truncate(title, maxTitle),
    excerpt: truncate(excerpt, maxExcerpt),
  };
}

/** Deriva título y extracto del contenido sin modificar jamás el cuerpo original de la nota. */
export function deriveSummary(body: string, maxTitle = 120, maxExcerpt = 180): NoteSummary {
  const cacheable = body.length <= MAX_CACHED_BODY;
  const key = cacheable ? `${maxTitle}|${maxExcerpt}|${body}` : '';
  if (cacheable) {
    const cached = SUMMARY_CACHE.get(key);
    if (cached) return { ...cached };
  }
  const summary = computeSummary(body, maxTitle, maxExcerpt);
  if (cacheable) {
    if (SUMMARY_CACHE.size >= MAX_SUMMARY_CACHE) {
      const oldest = SUMMARY_CACHE.keys().next().value;
      if (oldest !== undefined) SUMMARY_CACHE.delete(oldest);
    }
    SUMMARY_CACHE.set(key, summary);
  }
  return { ...summary };
}

interface GraphemeSegmenter {
  segment(input: string): Iterable<{ segment: string }>;
}

interface SegmenterConstructor {
  new (locales?: string | string[], options?: { granularity: 'grapheme' }): GraphemeSegmenter;
}

let graphemeSegmenter: GraphemeSegmenter | null | undefined;

function getGraphemeSegmenter(): GraphemeSegmenter | null {
  if (graphemeSegmenter !== undefined) return graphemeSegmenter;
  try {
    const ctor = (Intl as unknown as { Segmenter?: SegmenterConstructor }).Segmenter;
    graphemeSegmenter = ctor ? new ctor(undefined, { granularity: 'grapheme' }) : null;
  } catch {
    graphemeSegmenter = null;
  }
  return graphemeSegmenter;
}

function* graphemes(value: string): Iterable<string> {
  const segmenter = getGraphemeSegmenter();
  if (!segmenter) {
    yield* value;
    return;
  }
  for (const part of segmenter.segment(value)) yield part.segment;
}

/** Recorta por grafemas (o puntos de código si no hay Intl.Segmenter) sin partir emojis ni acentos. */
export function truncate(value: string, max: number): string {
  if (max <= 0) return '';
  if (!Number.isFinite(max)) return max === Infinity ? value : '';
  const limit = Math.floor(max);
  if (limit <= 0) return '';
  const prefix: string[] = [];
  let count = 0;
  for (const grapheme of graphemes(value)) {
    count += 1;
    if (count <= limit) prefix.push(grapheme);
    if (count > limit) break;
  }
  if (count <= limit) return value;
  if (limit === 1) return '…';
  return prefix.slice(0, limit - 1).join('').trimEnd() + '…';
}

export function deriveTitle(body: string): string {
  return deriveSummary(body).title;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(iso: string, locale = 'es-CR'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  } catch {
    return d.toLocaleString();
  }
}
