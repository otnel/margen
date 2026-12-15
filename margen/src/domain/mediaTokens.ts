/** Tokens de medio nativos de Margen dentro del Markdown del documento. */
export const MEDIA_TOKEN_LINE_RE = /^\s*!\[margen\]\(adjunto:\/\/([A-Za-z0-9_.:-]+)(?:\?w=([0-9]+(?:\.[0-9]+)?))?\)\s*$/;

export interface MediaTokenInfo {
  attachmentId: string;
  widthScale: number;
}

export function clampWidthScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(1, Math.max(0.35, Math.round(scale * 100) / 100));
}

export function mediaToken(attachmentId: string, widthScale = 1): string {
  const w = clampWidthScale(widthScale);
  const query = w < 0.999 ? `?w=${w}` : '';
  return `![margen](adjunto://${attachmentId}${query})`;
}

export function parseMediaTokenLine(line: string): MediaTokenInfo | null {
  const match = MEDIA_TOKEN_LINE_RE.exec(line);
  if (!match) return null;
  const widthScale = match[2] !== undefined ? clampWidthScale(Number(match[2])) : 1;
  return { attachmentId: match[1], widthScale };
}

export function parseMediaToken(raw: string): MediaTokenInfo | null {
  return parseMediaTokenLine(raw.trim());
}

export function isMediaTokenLine(line: string): boolean {
  return MEDIA_TOKEN_LINE_RE.test(line);
}

/** Elimina tokens de medio del texto usado para títulos, extractos o búsqueda. */
export function stripMediaTokens(input: string): string {
  return input
    .split(/\r?\n/)
    .filter((line) => !isMediaTokenLine(line))
    .join('\n')
    .replace(/!\[margen\]\(adjunto:\/\/[^)]+\)/g, '');
}

export interface DocumentMediaRange {
  start: number;
  end: number;
  attachmentId: string;
  widthScale: number;
}

/** Rangos de líneas de medio en el cuerpo, incluyendo su salto de línea. */
export function findMediaRanges(body: string): DocumentMediaRange[] {
  const ranges: DocumentMediaRange[] = [];
  const re = /[^\r\n]*(?:\r\n|\n|\r|$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    if (match[0].length === 0) break;
    const line = match[0].replace(/(?:\r\n|\n|\r)$/, '');
    const token = parseMediaTokenLine(line);
    if (token) {
      ranges.push({ start: match.index, end: match.index + match[0].length, attachmentId: token.attachmentId, widthScale: token.widthScale });
    }
    if (match.index + match[0].length >= body.length) break;
  }
  return ranges;
}

export function referencedAttachmentIds(body: string): Set<string> {
  return new Set(findMediaRanges(body).map((r) => r.attachmentId));
}

function appendToken(body: string, token: string): string {
  if (!body) return `${token}\n`;
  const sep = body.endsWith('\n\n') ? '' : body.endsWith('\n') ? '\n' : '\n\n';
  return `${body}${sep}${token}\n`;
}

/** Añade tokens al final para adjuntos existentes sin token (migración y bocetos nuevos). */
export function appendMissingAttachmentTokens(
  body: string,
  attachments: { id: string; createdAt: string }[],
): string {
  const referenced = referencedAttachmentIds(body);
  let next = body;
  const ordered = [...attachments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const att of ordered) {
    if (referenced.has(att.id)) continue;
    next = appendToken(next, mediaToken(att.id));
    referenced.add(att.id);
  }
  return next;
}

/** Inserta una línea de medio en la posición del cursor, separada como bloque. */
export function insertMediaTokenAt(
  body: string,
  offset: number,
  attachmentId: string,
  widthScale = 1,
): { text: string; tokenStart: number; tokenEnd: number } {
  const pos = Math.max(0, Math.min(body.length, Math.floor(offset)));
  const before = body.slice(0, pos);
  const after = body.slice(pos);
  const prefix = before.length === 0 || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const suffix = after.length === 0 || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const token = mediaToken(attachmentId, widthScale);
  const text = before + prefix + token + suffix + after;
  const tokenStart = before.length + prefix.length;
  return { text, tokenStart, tokenEnd: tokenStart + token.length };
}

/** Quita las líneas de medio de un adjunto y normaliza los huecos dejados. */
export function removeAttachmentToken(body: string, attachmentId: string): string {
  const ranges = findMediaRanges(body).filter((r) => r.attachmentId === attachmentId);
  if (!ranges.length) return body;
  let out = '';
  let cursor = 0;
  for (const r of ranges) {
    out += body.slice(cursor, r.start);
    cursor = r.end;
  }
  out += body.slice(cursor);
  return out.replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '');
}

export function updateMediaTokenWidth(body: string, attachmentId: string, widthScale: number): string {
  const w = clampWidthScale(widthScale);
  const escaped = attachmentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`!\\[margen\\]\\(adjunto:\\/\\/${escaped}(?:\\?w=[0-9.]+)?\\)`, 'g');
  return body.replace(re, mediaToken(attachmentId, w));
}

/** Rewrite only standalone media references, preserving every separator and width. */
export function remapMediaReferences(body: string, ids: ReadonlyMap<string, string>): string {
  let result = '', cursor = 0;
  for (const range of findMediaRanges(body)) {
    const nextId = ids.get(range.attachmentId);
    if (!nextId) continue;
    const original = body.slice(range.start, range.end);
    result += body.slice(cursor, range.start) + original.replace('adjunto://' + range.attachmentId, 'adjunto://' + nextId);
    cursor = range.end;
  }
  return result + body.slice(cursor);
}

/** Legacy exports have portable Markdown links, but no exact source or width metadata.
 * Match only the generated link for an attachment owned by the restored note.
 */
export function restoreLegacyMediaLinks(body: string, links: ReadonlyMap<string, string>): string {
  return body.replace(/[^\r\n]+/g, line => {
    const token = links.get(line);
    return token ?? line;
  });
}
