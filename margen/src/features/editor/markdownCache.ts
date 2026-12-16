import { parseMarkdown, type MarkdownBlock } from '../../domain/markdown';

export const MARKDOWN_PARSE_CACHE_LIMIT = 200;

const parseCache = new Map<string, MarkdownBlock[]>();

/** Parseo de Markdown con caché LRU acotada: los bloques sin cambios no se vuelven a analizar. */
export function parseMarkdownCached(markdown: string): MarkdownBlock[] {
  const hit = parseCache.get(markdown);
  if (hit) {
    parseCache.delete(markdown);
    parseCache.set(markdown, hit);
    return hit;
  }
  const blocks = parseMarkdown(markdown);
  parseCache.set(markdown, blocks);
  if (parseCache.size > MARKDOWN_PARSE_CACHE_LIMIT) {
    const oldest = parseCache.keys().next().value;
    if (oldest !== undefined) parseCache.delete(oldest);
  }
  return blocks;
}

export function markdownCacheSize(): number {
  return parseCache.size;
}

export function clearMarkdownCache(): void {
  parseCache.clear();
}
