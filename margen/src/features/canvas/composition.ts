import type { NoteWithPlacement } from '@/domain/types';
import { deriveSummary, truncate } from '@/domain/text';
import { parseMarkdown, type InlineSpan } from '@/domain/markdown';
import { radius as radiusTokens } from '@/design/tokens';

export type NoteCompositionKind = 'fragment' | 'heading' | 'prose' | 'media' | 'code';
export type NoteRenderLevel = 'detail' | 'compact';
/**
 * Naturaleza editorial del primer bloque significativo. Es ortogonal a `kind`:
 * una pregunta puede ser fragmento, prosa o encabezado; una cita se compone
 * como prosa en papel; una lista conserva sus marcadores.
 */
export type NoteNature = 'standard' | 'question' | 'quote' | 'list';

/** Split inline spans on hard line breaks so titles and excerpts stay separate. */
function pushSpanLines(lines: InlineSpan[][], spans: InlineSpan[]): void {
  let current: InlineSpan[] = [];
  const flush = () => {
    if (current.length) lines.push(current);
    current = [];
  };
  for (const span of spans) {
    const parts = span.text.split('\n');
    if (parts.length === 1) {
      current.push(span);
      continue;
    }
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) flush();
      if (parts[i]) current.push({ ...span, text: parts[i] });
    }
  }
  flush();
}

const CANVAS_TEXT_LIMIT = 4096;
const MAX_CANVAS_TEXT_CACHE = 1000;
const CANVAS_TEXT_CACHE = new Map<string, { title: InlineSpan[]; excerpt: InlineSpan[] }>();

/** Limit rich text to the first visible rows. The full source stays in the editor. */
export function canvasText(body: string, kind: NoteCompositionKind) {
  const source = body.slice(0, CANVAS_TEXT_LIMIT);
  const cacheKey = kind + ' ' + source;
  const cached = CANVAS_TEXT_CACHE.get(cacheKey);
  if (cached) {
    // Refresh recency so recently visible notes stay cached.
    CANVAS_TEXT_CACHE.delete(cacheKey);
    CANVAS_TEXT_CACHE.set(cacheKey, cached);
    return cached;
  }
  const lines: InlineSpan[][] = [];
  for (const block of parseMarkdown(source)) {
    if (block.type === 'media') continue;
    if (block.type === 'rule') continue;
    if (block.type === 'list') {
      block.items.forEach((item, i) => pushSpanLines(lines, [{ text: block.markers[i] + ' ' }, ...item]));
    } else if (block.type === 'task') {
      pushSpanLines(lines, [{ text: block.checked ? '☑ ' : '☐ ' }, ...block.spans.map(span => ({ ...span, strike: block.checked || span.strike }))]);
    } else if (block.type === 'callout') {
      pushSpanLines(lines, [{ text: block.mark === '!' ? '¡Importante!  ' : 'Pregunta  ', bold: true }, ...block.spans]);
    } else if (block.type === 'code') {
      pushSpanLines(lines, [{ text: block.text, code: true }]);
    } else if (block.type === 'quote') {
      pushSpanLines(lines, block.spans.map(span => ({ ...span, italic: true })));
    } else {
      pushSpanLines(lines, block.spans);
    }
  }
  const join = (rows: InlineSpan[][]) => rows.slice(0, 8).flatMap((line, i) => i ? [{ text: '\n' }, ...line] : line);
  // Heading and prose separate a title line from the multi-line excerpt.
  const result = kind === 'heading' || kind === 'prose'
    ? { title: lines[0] ?? [], excerpt: join(lines.slice(1)) }
    : { title: join(lines), excerpt: [] };
  CANVAS_TEXT_CACHE.set(cacheKey, result);
  while (CANVAS_TEXT_CACHE.size > MAX_CANVAS_TEXT_CACHE) {
    const oldest = CANVAS_TEXT_CACHE.keys().next().value;
    if (oldest === undefined) break;
    CANVAS_TEXT_CACHE.delete(oldest);
  }
  return result;
}

/**
 * Sistema de composición de notas: el contenido decide el formato editorial.
 * Un pensamiento de dos palabras ocupa una hoja breve y grande; un párrafo
 * respira como prosa; una imagen manda; un bloque de código usa monoespaciada.
 * Todas las decisiones son deterministas y viven en unidades de mundo.
 */
export interface NoteComposition {
  kind: NoteCompositionKind;
  /** Matiz editorial del contenido; `standard` para medios y código. */
  nature: NoteNature;
  surface: 'ink' | 'paper' | 'media';
  width: number;
  radius: number;
  paddingX: number;
  paddingY: number;
  gap: number;
  titleFontSize: number;
  titleLineHeight: number;
  titleFontWeight: '400' | '500' | '600';
  titleLetterSpacing: number;
  titleFontFamily?: 'monospace';
  /** Citas: título y extracto en cursiva, sin cambiar métricas de altura. */
  italicTitle: boolean;
  italicExcerpt: boolean;
  /** Marca discreta (`?`) para preguntas; nunca se anuncia por lector de pantalla. */
  marker: '?' | null;
  excerptFontSize: number;
  excerptLineHeight: number;
  excerptFontFamily?: 'monospace';
  maxTitleLines: number;
  maxExcerptLines: number;
  showTitle: boolean;
  mediaHeight: number | null;
  displayTitle: string;
  displayExcerpt: string;
  metaText: string;
  compactHeight: number;
  estimatedHeight: number;
}

export type NoteCompositionInput = Pick<NoteWithPlacement, 'body' | 'attachmentCount' | 'imageUri' | 'hasSketch' | 'sketchAttachmentId'>;

function clampInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function charsPerLine(innerWidth: number, fontSize: number, monospace: boolean): number {
  return Math.max(9, Math.floor(innerWidth / (fontSize * (monospace ? 0.62 : 0.53))));
}

function metaFor(note: NoteCompositionInput, kind: NoteCompositionKind): string {
  const count = note.attachmentCount;
  if (count <= 0) return '';
  if (kind === 'media') {
    // La imagen habla por sí sola; solo añadimos pie si hay más de un adjunto.
    return count > 1 ? `${count} adjuntos` : '';
  }
  if (count === 1) {
    if (note.hasSketch) return 'Boceto';
    if (note.imageUri) return 'Imagen';
    return '1 adjunto';
  }
  return `${count} adjuntos`;
}

const PARAGRAPH_BLOCK_START = /^\s{0,3}(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|```|~~~|[!?]\s|\[[ xX]\]|(?:-{3,}|\*{3,}|_{3,})\s*$|!\[margen\]\()/;

/**
 * A paragraph with soft line breaks is split into its first line (title) and
 * the remaining text (excerpt), matching the prose composition class.
 */
function splitMultilineParagraph(body: string): { title: string; excerpt: string } | null {
  if (!body.includes('\n')) return null;
  const lines = body.split(/\r?\n/);
  let start = 0;
  while (start < lines.length && !lines[start].trim()) start += 1;
  if (start >= lines.length || PARAGRAPH_BLOCK_START.test(lines[start])) return null;
  let end = start + 1;
  while (end < lines.length && lines[end].trim() && !PARAGRAPH_BLOCK_START.test(lines[end])) end += 1;
  if (end - start < 2) return null;
  const title = deriveSummary(lines[start], 140, 0).title;
  if (!title || title === 'Sin título') return null;
  const rest = deriveSummary(lines.slice(start + 1).join('\n'), 240, 240);
  const restTitle = rest.title === 'Sin título' ? '' : rest.title;
  const excerpt = truncate([restTitle, rest.excerpt].filter(Boolean).join(' ').trim(), 240);
  return { title, excerpt };
}

const NATURE_SCAN_LIMIT = 4096;

function spansPlainText(spans: InlineSpan[]): string {
  return spans.map(span => span.text).join('');
}

function firstNonEmptyLine(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return '';
}

/**
 * Detecta la naturaleza a partir del primer bloque significativo, ignorando
 * medios y separadores. Los bloques de código devuelven `standard` para que
 * interrogantes, `>` o guiones dentro de un ejemplo nunca cambien la nota.
 * Precedencia: cita > lista/tarea > pregunta.
 */
export function detectNoteNature(body: string): NoteNature {
  const source = body.slice(0, NATURE_SCAN_LIMIT);
  for (const block of parseMarkdown(source)) {
    if (block.type === 'media' || block.type === 'rule') continue;
    if (block.type === 'code') return 'standard';
    if (block.type === 'quote') return spansPlainText(block.spans).trim() ? 'quote' : 'standard';
    if (block.type === 'list' || block.type === 'task') return 'list';
    if (block.type === 'callout') {
      const text = spansPlainText(block.spans).trim();
      if (block.mark === '?' && text) return 'question';
      return firstNonEmptyLine(text).endsWith('?') ? 'question' : 'standard';
    }
    const line = firstNonEmptyLine(spansPlainText(block.spans));
    return line.endsWith('?') ? 'question' : 'standard';
  }
  return 'standard';
}

interface CachedCompositionEntry {
  body: string;
  attachmentCount: number;
  imageUri: string | null | undefined;
  hasSketch: boolean | undefined;
  sketchAttachmentId: string | null | undefined;
  value: NoteComposition;
}

// Object-keyed WeakMap handles repeated calls with the same note object (index,
// grouping, routes) in O(1) without retaining discarded notes. The bounded LRU
// keyed by content covers callers that build a fresh input object per call.
const COMPOSITION_OBJECT_CACHE = new WeakMap<object, CachedCompositionEntry>();
const COMPOSITION_TEXT_CACHE = new Map<string, NoteComposition>();
const MAX_COMPOSITION_CACHE = 5000;
const MAX_COMPOSITION_KEY_BODY = 4096;

function compositionMatches(entry: CachedCompositionEntry, note: NoteCompositionInput): boolean {
  return entry.body === note.body
    && entry.attachmentCount === note.attachmentCount
    && entry.imageUri === note.imageUri
    && entry.hasSketch === note.hasSketch
    && entry.sketchAttachmentId === note.sketchAttachmentId;
}

function compositionEntry(note: NoteCompositionInput, value: NoteComposition): CachedCompositionEntry {
  return {
    body: note.body,
    attachmentCount: note.attachmentCount,
    imageUri: note.imageUri,
    hasSketch: note.hasSketch,
    sketchAttachmentId: note.sketchAttachmentId,
    value,
  };
}

function compositionKey(note: NoteCompositionInput): string | null {
  // Only content that affects the result: attachment presence, not URIs.
  if (note.body.length > MAX_COMPOSITION_KEY_BODY) return null;
  return `${note.attachmentCount}|${note.hasSketch ? 1 : 0}|${note.imageUri ? 1 : 0}|${note.sketchAttachmentId ? 1 : 0} ${note.body}`;
}

function rememberComposition(note: NoteCompositionInput, key: string | null, value: NoteComposition): NoteComposition {
  COMPOSITION_OBJECT_CACHE.set(note, compositionEntry(note, value));
  if (key !== null) {
    if (COMPOSITION_TEXT_CACHE.has(key)) COMPOSITION_TEXT_CACHE.delete(key);
    COMPOSITION_TEXT_CACHE.set(key, value);
    while (COMPOSITION_TEXT_CACHE.size > MAX_COMPOSITION_CACHE) {
      const oldest = COMPOSITION_TEXT_CACHE.keys().next().value;
      if (oldest === undefined) break;
      COMPOSITION_TEXT_CACHE.delete(oldest);
    }
  }
  return value;
}

export function composeNote(note: NoteCompositionInput): NoteComposition {
  const cached = COMPOSITION_OBJECT_CACHE.get(note);
  if (cached && compositionMatches(cached, note)) return cached.value;
  const key = compositionKey(note);
  if (key !== null) {
    const textCached = COMPOSITION_TEXT_CACHE.get(key);
    if (textCached) {
      COMPOSITION_TEXT_CACHE.delete(key);
      COMPOSITION_TEXT_CACHE.set(key, textCached);
      COMPOSITION_OBJECT_CACHE.set(note, compositionEntry(note, textCached));
      return textCached;
    }
  }
  return rememberComposition(note, key, buildComposition(note));
}

function buildComposition(note: NoteCompositionInput): NoteComposition {
  const summary = deriveSummary(note.body, 140, 240);
  const trimmed = note.body.trim();
  const hasImage = !!note.imageUri;
  const hasVisual = hasImage || !!note.sketchAttachmentId;
  const explicitHeading = /^#{1,6}\s+/.test(trimmed);
  const isCode = /^ {0,3}(?:`{3,}|~{3,})/.test(trimmed);
  let hasText = summary.title !== 'Sin título';
  const fallbackTitle = hasImage ? 'Imagen' : note.hasSketch ? 'Boceto' : note.attachmentCount > 0 ? 'Archivo adjunto' : 'Sin título';
  let displayTitle = hasText ? summary.title : fallbackTitle;
  let displayExcerpt = summary.excerpt;
  const multiline = splitMultilineParagraph(note.body);
  if (multiline) {
    displayTitle = multiline.title;
    displayExcerpt = multiline.excerpt;
    hasText = true;
  }

  let kind: NoteCompositionKind;
  if (hasVisual) kind = 'media';
  else if (isCode) kind = 'code';
  else if (explicitHeading) kind = 'heading';
  else if (hasText && !displayExcerpt && summary.title.length <= 30 && !trimmed.includes('nota://') && note.attachmentCount === 0) kind = 'fragment';
  else kind = 'prose';

  // Medios y código ya tienen su propia clase visual; el resto de notas puede
  // matizarse como cita, pregunta o lista sin tocar título ni extracto.
  const nature: NoteNature = kind === 'media' || kind === 'code' ? 'standard' : detectNoteNature(note.body);
  // Las citas siempre respiran como prosa en papel, incluso si son breves.
  if (nature === 'quote') kind = 'prose';

  let width: number;
  let paddingX: number;
  let paddingY: number;
  let gap: number;
  let titleFontSize: number;
  let titleLineHeight: number;
  let titleFontWeight: '400' | '500' | '600';
  let titleLetterSpacing: number;
  let titleFontFamily: 'monospace' | undefined;
  let excerptFontSize: number;
  let excerptLineHeight: number;
  let excerptFontFamily: 'monospace' | undefined;
  let maxTitleLines: number;
  let maxExcerptLines: number;
  let mediaHeight: number | null = null;

  switch (kind) {
    case 'fragment':
      width = clampInt(64 + summary.title.length * 9, 144, 232); paddingX = 16; paddingY = 16; gap = 8;
      titleFontSize = 20; titleLineHeight = 28; titleFontWeight = '600'; titleLetterSpacing = -0.3;
      excerptFontSize = 14; excerptLineHeight = 21;
      maxTitleLines = 2; maxExcerptLines = 0;
      break;
    case 'heading':
      width = 280; paddingX = 16; paddingY = 16; gap = 8;
      titleFontSize = 22; titleLineHeight = 30; titleFontWeight = '600'; titleLetterSpacing = -0.3;
      excerptFontSize = 15; excerptLineHeight = 23;
      maxTitleLines = 3; maxExcerptLines = 5;
      break;
    case 'code':
      width = 292; paddingX = 16; paddingY = 16; gap = 8;
      titleFontSize = 15; titleLineHeight = 23; titleFontWeight = '500'; titleLetterSpacing = 0; titleFontFamily = 'monospace';
      excerptFontSize = 14; excerptLineHeight = 22; excerptFontFamily = 'monospace';
      maxTitleLines = 6; maxExcerptLines = 0;
      break;
    case 'media':
      width = 288; paddingX = 16; paddingY = 16; gap = 6;
      titleFontSize = 18; titleLineHeight = 26; titleFontWeight = '500'; titleLetterSpacing = -0.1;
      excerptFontSize = 15; excerptLineHeight = 23;
      maxTitleLines = 3; maxExcerptLines = 4;
      mediaHeight = 184;
      break;
    case 'prose':
    default:
      width = 272; paddingX = 16; paddingY = 16; gap = 8;
      titleFontSize = 19; titleLineHeight = 27; titleFontWeight = '600'; titleLetterSpacing = -0.2;
      excerptFontSize = 16; excerptLineHeight = 24;
      maxTitleLines = 3; maxExcerptLines = 5;
      break;
  }

  let italicTitle = false;
  let italicExcerpt = false;
  let marker: '?' | null = null;
  if (nature === 'quote') {
    // Cita: peso medio en cursiva, sin tracking negativo; conserva ancho 272.
    italicTitle = true;
    italicExcerpt = true;
    titleFontWeight = '500';
    titleLetterSpacing = 0;
  } else if (nature === 'question') {
    marker = '?';
  } else if (nature === 'list') {
    titleFontWeight = '500';
  }

  const showTitle = hasText || (!hasVisual && note.attachmentCount > 0);
  const metaText = !hasText && note.attachmentCount === 1 ? '' : metaFor(note, kind);
  // Brief thoughts and standalone drawings/images sit directly on the page.
  const surface = kind === 'fragment' ? 'ink' : kind === 'media' && !showTitle && !metaText ? 'media' : 'paper';
  if (surface === 'media') { paddingX = 0; paddingY = 0; }
  const innerWidth = Math.max(80, width - paddingX * 2);

  const titleChars = charsPerLine(innerWidth, titleFontSize, titleFontFamily === 'monospace');
  const excerptChars = charsPerLine(innerWidth, excerptFontSize, excerptFontFamily === 'monospace');
  const titleLines = showTitle ? clampInt(Math.ceil(displayTitle.length / titleChars), 1, maxTitleLines) : 0;
  const excerptLines = displayExcerpt && maxExcerptLines > 0
    ? clampInt(Math.ceil(displayExcerpt.length / excerptChars), 1, maxExcerptLines)
    : 0;

  let estimatedHeight = (mediaHeight ?? 0) + paddingY * 2;
  let textBlocks = 0;
  if (titleLines > 0) { estimatedHeight += titleLines * titleLineHeight; textBlocks += 1; }
  if (excerptLines > 0) {
    if (textBlocks > 0) estimatedHeight += gap;
    estimatedHeight += excerptLines * excerptLineHeight;
    textBlocks += 1;
  }
  if (metaText) {
    if (textBlocks > 0) estimatedHeight += gap;
    estimatedHeight += 16;
  }
  estimatedHeight = Math.max(40, Math.round(estimatedHeight));

  const compactHeight = estimatedHeight;
  const radius = radiusTokens.note;

  return {
    kind,
    nature,
    surface,
    width,
    radius,
    paddingX,
    paddingY,
    gap,
    titleFontSize,
    titleLineHeight,
    titleFontWeight,
    titleLetterSpacing,
    titleFontFamily,
    italicTitle,
    italicExcerpt,
    marker,
    excerptFontSize,
    excerptLineHeight,
    excerptFontFamily,
    maxTitleLines,
    maxExcerptLines,
    showTitle,
    mediaHeight,
    displayTitle,
    displayExcerpt,
    metaText,
    compactHeight,
    estimatedHeight,
  };
}
