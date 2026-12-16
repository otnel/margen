import { normalizeText, stripMarkdownInline, truncate } from '../../domain/text';
import { stripMediaTokens } from '../../domain/mediaTokens';

/** Keep server offset independent of de-duplicated visible results. */
export function appendUniqueResults<T extends {id:string}>(previous:readonly T[], incoming:readonly T[]):T[] {
  const seen = new Set(previous.map(item=>item.id));
  const next = [...previous];
  for (const item of incoming) {
    if (!seen.has(item.id)) { seen.add(item.id); next.push(item); }
  }
  return next;
}

export function searchRequestIsCurrent(request:number, latest:number):boolean {
  return request === latest;
}

/** Number of visible results, with a stable Spanish label for the live region. */
export function formatSearchResultCount(count:number, hasMore:boolean):string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (hasMore) return `${safe} ${safe === 1 ? 'resultado cargado' : 'resultados cargados'}`;
  return `${safe} ${safe === 1 ? 'resultado' : 'resultados'}`;
}

export interface SearchPage<T extends {id:string}> {
  items: readonly T[];
  hasMore: boolean;
}

export interface SearchResultsState<T extends {id:string}> {
  items: T[];
  offset: number;
  hasMore: boolean;
  loading: boolean;
  searched: boolean;
  error: string | null;
  /** Consulta a la que pertenecen los elementos visibles (para no mezclar extractos). */
  itemsQuery: string;
}

export function emptySearchResults<T extends {id:string}>():SearchResultsState<T> {
  return { items: [], offset: 0, hasMore: false, loading: false, searched: false, error: null, itemsQuery: '' };
}

/** Merge a successful page. Re-searching the same text replaces the visible page. */
export function applySearchPage<T extends {id:string}>(
  previous:SearchResultsState<T>,
  page:SearchPage<T>,
  text:string,
  offset:number,
  append:boolean,
):SearchResultsState<T> {
  return {
    items: appendUniqueResults(append ? previous.items : [], page.items),
    offset: offset + page.items.length,
    hasMore: page.hasMore && page.items.length > 0,
    searched: true,
    loading: false,
    error: null,
    itemsQuery: append ? previous.itemsQuery : text,
  };
}

/** A failed page keeps already loaded results; a failed new query drops old items. */
export function applySearchFailure<T extends {id:string}>(
  previous:SearchResultsState<T>,
  text:string,
  append:boolean,
  message:string,
):SearchResultsState<T> {
  const keep = append || previous.itemsQuery === text;
  return {
    items: keep ? previous.items : [],
    offset: keep ? previous.offset : 0,
    hasMore: keep ? previous.hasMore : false,
    searched: keep ? previous.searched : false,
    loading: false,
    error: message,
    itemsQuery: keep ? previous.itemsQuery : '',
  };
}

const WORD_RE = /[\p{L}\p{N}\p{M}]+/gu;

/** Prefer an excerpt around an actual matching word, not the start of a long note.
 * Use original word offsets, so removing accents never shifts the source indices.
 */
export function searchExcerpt(body:string, query:string, max=136):string {
  const source = stripMarkdownInline(stripMediaTokens(body)).replace(/\s+/g,' ').trim();
  if (!source || !(max >= 1)) return '';
  const limit = Math.floor(max);
  const terms = normalizeText(query).match(WORD_RE) ?? [];
  const match = [...source.matchAll(WORD_RE)].find(word=>terms.some(term=>normalizeText(word[0]).startsWith(term)));
  if (!match || match.index === undefined) return truncate(source,limit);
  // Show the actual hit even when it appears in the first line of the note.
  // Falling back to the derived summary here can hide the searched term.
  const at = match.index;
  let start = Math.max(0,at-38);
  const boundary = source.indexOf(' ',start);
  if (boundary >= start && boundary < at) start=boundary+1;
  return (start ? '…' : '') + truncate(source.slice(start),limit-(start?1:0));
}
