import { inlineTokens, type HeadingLevel, type InlineSpan } from '../../domain/markdown';
import { documentNewline, scanDocumentLines } from '../../domain/mediaTokens';
import { documentChange } from '../../domain/documentOperations';

export interface LiveSpan extends InlineSpan {
  heading?: HeadingLevel;
  syntax?: boolean;
  marker?: boolean;
  callout?: boolean;
  quote?: boolean;
  checked?: boolean;
}

/** Native selection, paste, undo and slash commands use the same UTF-16 string.
 * Styling never replaces a character. Unfinished syntax stays visible while typing.
 */
export function liveMarkdown(source: string): LiveSpan[] {
  const runs: LiveSpan[] = [];
  scanDocumentLines(source, ({ kind, line, newline }) => {
    const push = (span: LiveSpan) => { if (span.text) runs.push(span); };
    if (kind !== 'text') {
      push({ text: line, code: true, marker: kind !== 'code' });
    } else {
      const prefix = /^ {0,3}(?:(#{1,6})|([!?])|(>)|((?:[-*+]\s+)?\[[ xX]\])|([-*+]|\d+[.)]))[ \t]+/.exec(line);
      const block: Omit<LiveSpan, 'text'> = {};
      if (prefix) {
        if (prefix[1]) block.heading = prefix[1].length as HeadingLevel;
        if (prefix[2]) block.callout = true;
        if (prefix[3]) block.quote = true;
        if (prefix[4]) block.checked = /x/i.test(prefix[4]);
        push({ text: prefix[0], ...block, syntax: !!block.heading, marker: !block.heading });
      }
      const rest = line.slice(prefix?.[0].length ?? 0);
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(rest)) {
        push({ text: rest, marker: true });
      } else {
        for (const token of inlineTokens(rest)) {
          const link = token.prefix === '[';
          // Keep editable web addresses visible; the raw source mode exposes local IDs.
          const hide = !link || !!token.spans[0]?.noteId;
          push({ text: token.prefix, syntax: hide, marker: !hide });
          for (const span of token.spans) push({ ...block, ...span });
          push({ text: token.suffix, syntax: hide, marker: !hide });
        }
      }
    }
    push({ text: newline });
  });
  return runs;
}

/** Only a single Return at a list item's end continues it. Pasted text stays literal. */
export function continueList(previous: string, next: string) {
  if (next.length <= previous.length || next.length > previous.length + 2 || !/[\r\n]/.test(next)) return null;
  const change = documentChange(previous, next);
  if (!change || change.removed || !/^(?:\r\n|\r|\n)$/.test(change.inserted)) return null;
  const at = change.start;
  if (at < previous.length && !/[\r\n]/.test(previous[at])) return null;
  let line = '';
  scanDocumentLines(previous, item => {
    if (item.kind === 'text' && item.start + item.line.length === at) line = item.line;
  });
  const match = /^([ \t]*)(?:(?:([-*+])\s+)?(\[[ xX]\])|([-*+])|(\d{1,8})([.)]))[ \t]+(.*)$/.exec(line);
  if (!match) return null;
  const [, indent, bullet, task, simple, number, delimiter, content] = match;
  const prefix = task ? (bullet ? bullet + ' ' : '') + '[ ]' : simple ?? (Number(number) + 1) + delimiter;
  const before = content.trim() ? previous.slice(0, at) + documentNewline(previous) + indent + prefix + ' '
    : previous.slice(0, at - line.length);
  return { text: before + previous.slice(at), caret: before.length };
}
