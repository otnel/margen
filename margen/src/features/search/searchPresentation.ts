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

/** Prefer an excerpt around an actual matching word, not the start of a long note.
 * Use original word offsets, so removing accents never shifts the source indices.
 */
export function searchExcerpt(body:string, query:string, max=136):string {
  const source = stripMarkdownInline(stripMediaTokens(body)).replace(/\s+/g,' ').trim();
  if (!source || max < 1) return '';
  const terms = normalizeText(query).match(/[a-z0-9]+/g) ?? [];
  const match = [...source.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].find(word=>terms.some(term=>normalizeText(word[0]).startsWith(term)));
  if (!match || match.index === undefined) return truncate(source,max);
  // Show the actual hit even when it appears in the first line of the note.
  // Falling back to the derived summary here can hide the searched term.
  const at = match.index;
  let start = Math.max(0,at-38);
  const boundary = source.indexOf(' ',start);
  if (boundary >= start && boundary < at) start=boundary+1;
  return (start ? '…' : '') + truncate(source.slice(start),max-(start?1:0));
}
