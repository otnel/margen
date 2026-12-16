// Utilidades de texto para títulos, resúmenes y estimaciones. Funciones puras.
import { isMediaTokenLine } from './mediaTokens';

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export interface NoteSummary {
  title: string;
  excerpt: string;
}

const HEADING_RE = /^\s{0,3}#{1,6}\s+/;
const QUOTE_RE = /^\s{0,3}>\s?/;
const LIST_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;

export function stripMarkdownInline(input: string): string {
  return input
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1$2')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/==([^=]+)==/g, '$1');
}

function cleanLine(line: string): string {
  if (isMediaTokenLine(line)) return '';
  return stripMarkdownInline(line.replace(HEADING_RE, '').replace(QUOTE_RE, '').replace(LIST_RE, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Deriva título y extracto sin modificar jamás el cuerpo original de la nota. */
export function deriveSummary(body: string, maxTitle = 120, maxExcerpt = 180): NoteSummary {
  const lines = body.split(/\r?\n/);
  let titleIndex = -1;
  let title = '';
  for (let i = 0; i < lines.length; i += 1) {
    const candidate = cleanLine(lines[i]);
    if (candidate) {
      titleIndex = i;
      title = candidate;
      break;
    }
  }
  if (titleIndex < 0) {
    return { title: 'Sin título', excerpt: '' };
  }
  const rest: string[] = [];
  for (let i = titleIndex + 1; i < lines.length; i += 1) {
    const cleaned = cleanLine(lines[i]);
    if (cleaned) rest.push(cleaned);
  }
  const excerpt = rest.join(' ').replace(/\s+/g, ' ').trim();
  return {
    title: truncate(title, maxTitle),
    excerpt: truncate(excerpt, maxExcerpt),
  };
}

export function truncate(value: string, max: number): string {
  if (max <= 0) return '';
  if (value.length <= max) return value;
  if (max === 1) return '…';
  return value.slice(0, max - 1).trimEnd() + '…';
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
