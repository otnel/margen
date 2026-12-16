import type { NoteWithPlacement } from '@/domain/types';
import { deriveSummary } from '@/domain/text';
import { parseMarkdown, type InlineSpan } from '@/domain/markdown';

export type NoteCompositionKind = 'fragment' | 'heading' | 'prose' | 'media' | 'code';
export type NoteRenderLevel = 'detail' | 'compact';

/** Limit rich text to the first visible rows. The full source stays in the editor. */
export function canvasText(body: string, kind: NoteCompositionKind) {
  const lines: InlineSpan[][] = [];
  for (const block of parseMarkdown(body.slice(0, 4096))) {
    if (block.type === 'media') continue;
    if (block.type === 'rule') continue;
    if (block.type === 'list') {
      block.items.forEach((item, i) => lines.push([{ text: block.markers[i] + ' ' }, ...item]));
    } else if (block.type === 'task') {
      lines.push([{ text: block.checked ? '☑ ' : '☐ ' }, ...block.spans.map(span => ({ ...span, strike: block.checked || span.strike }))]);
    } else if (block.type === 'callout') {
      lines.push([{ text: block.mark === '!' ? '¡Importante!  ' : 'Pregunta  ', bold: true }, ...block.spans]);
    } else if (block.type === 'code') {
      lines.push([{ text: block.text, code: true }]);
    } else if (block.type === 'quote') {
      lines.push(block.spans.map(span => ({ ...span, italic: true })));
    } else {
      lines.push(block.spans);
    }
  }
  const join = (rows: InlineSpan[][]) => rows.slice(0, 8).flatMap((line, i) => i ? [{ text: '\n' }, ...line] : line);
  if (kind === 'heading') return { title: lines[0], excerpt: join(lines.slice(1)) };
  return { title: join(lines), excerpt: [] };
}

/**
 * Sistema de composición de notas: el contenido decide el formato editorial.
 * Un pensamiento de dos palabras ocupa una hoja breve y grande; un párrafo
 * respira como prosa; una imagen manda; un bloque de código usa monoespaciada.
 * Todas las decisiones son deterministas y viven en unidades de mundo.
 */
export interface NoteComposition {
  kind: NoteCompositionKind;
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

export function composeNote(note: NoteCompositionInput): NoteComposition {
  const summary = deriveSummary(note.body, 140, 240);
  const trimmed = note.body.trim();
  const hasImage = !!note.imageUri;
  const hasVisual = hasImage || !!note.sketchAttachmentId;
  const explicitHeading = /^#{1,6}\s+/.test(trimmed);
  const isCode = /^ {0,3}(?:`{3,}|~{3,})/.test(trimmed);
  const hasText = summary.title !== 'Sin título';
  const fallbackTitle = hasImage ? 'Imagen' : note.hasSketch ? 'Boceto' : note.attachmentCount > 0 ? 'Archivo adjunto' : 'Sin título';
  let displayTitle = hasText ? summary.title : fallbackTitle;
  let displayExcerpt = summary.excerpt;

  let kind: NoteCompositionKind;
  if (hasVisual) kind = 'media';
  else if (isCode) kind = 'code';
  else if (explicitHeading) kind = 'heading';
  else if (hasText && !displayExcerpt && summary.title.length <= 30 && !trimmed.includes('nota://') && note.attachmentCount === 0) kind = 'fragment';
  else kind = 'prose';

  if (kind === 'prose' && hasText && displayExcerpt) {
    displayTitle = (displayTitle + '\n' + displayExcerpt).slice(0, 380);
    displayExcerpt = '';
  }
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
      width = clampInt(54 + summary.title.length * 9, 112, 196); paddingX = 13; paddingY = 12; gap = 0;
      titleFontSize = 20; titleLineHeight = 27; titleFontWeight = '500'; titleLetterSpacing = -0.3;
      excerptFontSize = 13; excerptLineHeight = 19;
      maxTitleLines = 2; maxExcerptLines = 0;
      break;
    case 'heading':
      width = 252; paddingX = 17; paddingY = 16; gap = 6;
      titleFontSize = 22; titleLineHeight = 29; titleFontWeight = '600'; titleLetterSpacing = -0.3;
      excerptFontSize = 14; excerptLineHeight = 21;
      maxTitleLines = 3; maxExcerptLines = 4;
      break;
    case 'code':
      width = 268; paddingX = 14; paddingY = 14; gap = 6;
      titleFontSize = 14; titleLineHeight = 21; titleFontWeight = '500'; titleLetterSpacing = 0; titleFontFamily = 'monospace';
      excerptFontSize = 13; excerptLineHeight = 20; excerptFontFamily = 'monospace';
      maxTitleLines = 6; maxExcerptLines = 0;
      break;
    case 'media':
      width = 264; paddingX = 15; paddingY = 13; gap = 4;
      titleFontSize = 16; titleLineHeight = 22; titleFontWeight = '500'; titleLetterSpacing = -0.1;
      excerptFontSize = 14; excerptLineHeight = 20;
      maxTitleLines = 3; maxExcerptLines = 3;
      mediaHeight = 148;
      break;
    case 'prose':
    default:
      width = 236; paddingX = 16; paddingY = 15; gap = 5;
      titleFontSize = 17; titleLineHeight = 24; titleFontWeight = '400'; titleLetterSpacing = -0.1;
      excerptFontSize = 17; excerptLineHeight = 24;
      maxTitleLines = 7; maxExcerptLines = 0;
      break;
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
  const radius = surface === 'paper' ? 8 : 4;

  return {
    kind,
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
