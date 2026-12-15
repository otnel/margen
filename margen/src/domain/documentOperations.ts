/** Reversible edits of the canonical Markdown, in UTF-16 offsets (native selection offsets).
 * No parsing or serialization: whitespace, fenced code and media tokens remain exact.
 */
export interface DocumentSelection { start: number; end: number }
export interface DocumentChange {
  start: number;
  removed: string;
  inserted: string;
}
interface Entry {
  change: DocumentChange;
  before: DocumentSelection;
  after: DocumentSelection;
  kind: 'typing' | 'explicit';
  timestamp: number;
}

function highSurrogate(code: number): boolean { return code >= 0xd800 && code <= 0xdbff; }
function lowSurrogate(code: number): boolean { return code >= 0xdc00 && code <= 0xdfff; }
function splitsPair(text: string, at: number): boolean {
  return at > 0 && at < text.length && highSurrogate(text.charCodeAt(at - 1)) && lowSurrogate(text.charCodeAt(at));
}

/** The shortest contiguous replacement, without slicing apart a surrogate pair. */
export function documentChange(before: string, after: string): DocumentChange | null {
  if (before === after) return null;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  if (splitsPair(before, start) || splitsPair(after, start)) start--;
  let oldEnd = before.length, newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  if (splitsPair(before, oldEnd) || splitsPair(after, newEnd)) { oldEnd++; newEnd++; }
  return { start, removed: before.slice(start, oldEnd), inserted: after.slice(start, newEnd) };
}

export function applyDocumentChange(source: string, change: DocumentChange, reverse = false): string | null {
  const removed = reverse ? change.inserted : change.removed;
  const inserted = reverse ? change.removed : change.inserted;
  if (!Number.isInteger(change.start) || change.start < 0 || change.start > source.length ||
      change.start + removed.length > source.length || source.slice(change.start, change.start + removed.length) !== removed) return null;
  return source.slice(0, change.start) + inserted + source.slice(change.start + removed.length);
}

function clampSelection(selection: DocumentSelection, length: number): DocumentSelection {
  const start = Math.max(0, Math.min(length, selection.start));
  const end = Math.max(start, Math.min(length, selection.end));
  return { start, end };
}

function mergeTyping(previous: DocumentChange, next: DocumentChange): DocumentChange | null {
  if (!previous.removed && !next.removed && next.start === previous.start + previous.inserted.length) {
    return { start: previous.start, removed: '', inserted: previous.inserted + next.inserted };
  }
  if (!previous.inserted && !next.inserted) {
    if (next.start + next.removed.length === previous.start) {
      return { start: next.start, removed: next.removed + previous.removed, inserted: '' };
    }
    if (next.start === previous.start) {
      return { start: previous.start, removed: previous.removed + next.removed, inserted: '' };
    }
  }
  return null;
}

/** Session-only history. Only the current source and changed spans are retained.
 * Limits: 100 groups by default, plus a soft payload budget (the newest edit is
 * retained even when it alone exceeds the budget so a large paste can be undone).
 */
export class DocumentOperationHistory {
  private undoEntries: Entry[] = [];
  private redoEntries: Entry[] = [];
  private currentSource: string | null = null;
  private interrupted = false;

  constructor(private readonly maxGroups = 100, private readonly maxUnits = 2_000_000) {}

  get canUndo(): boolean { return this.undoEntries.length > 0; }
  get canRedo(): boolean { return this.redoEntries.length > 0; }
  /** Sum of stored change payload lengths; not a measurement of runtime memory. */
  get retainedUnits(): number {
    return [...this.undoEntries, ...this.redoEntries].reduce((sum, entry) =>
      sum + entry.change.removed.length + entry.change.inserted.length, 0);
  }

  clear(): void {
    this.undoEntries = [];
    this.redoEntries = [];
    this.currentSource = null;
    this.interrupted = true;
  }

  breakGroup(): void { this.interrupted = true; }

  record(before: string, after: string, beforeSelection: DocumentSelection,
    afterSelection: DocumentSelection | undefined, kind: Entry['kind'], now: number): void {
    if (this.currentSource !== null && this.currentSource !== before) this.clear();
    const change = documentChange(before, after);
    if (!change) return;
    const hadRedo = this.canRedo;
    this.redoEntries = [];
    const entry: Entry = {
      change,
      before: clampSelection(beforeSelection, before.length),
      after: clampSelection(afterSelection ?? {
        start: change.start + change.inserted.length, end: change.start + change.inserted.length,
      }, after.length),
      kind,
      timestamp: now,
    };
    const last = this.undoEntries[this.undoEntries.length - 1];
    const merged = !this.interrupted && !hadRedo && kind === 'typing' && last?.kind === 'typing' &&
      now >= last.timestamp && now - last.timestamp <= 700
      ? mergeTyping(last.change, change) : null;
    if (merged && last) {
      this.undoEntries[this.undoEntries.length - 1] = { ...entry, change: merged, before: last.before };
    } else {
      this.undoEntries.push(entry);
    }
    this.currentSource = after;
    this.interrupted = kind !== 'typing';
    while (this.undoEntries.length > 1 &&
      (this.undoEntries.length > this.maxGroups || this.retainedUnits > this.maxUnits)) this.undoEntries.shift();
  }

  undo(source: string): { text: string; selection: DocumentSelection } | null {
    if (this.currentSource !== source) { this.clear(); return null; }
    const entry = this.undoEntries[this.undoEntries.length - 1];
    if (!entry) return null;
    const text = applyDocumentChange(source, entry.change, true);
    if (text === null) { this.clear(); return null; }
    this.undoEntries.pop();
    this.redoEntries.push(entry);
    this.currentSource = text;
    this.breakGroup();
    return { text, selection: entry.before };
  }

  redo(source: string): { text: string; selection: DocumentSelection } | null {
    if (this.currentSource !== source) { this.clear(); return null; }
    const entry = this.redoEntries[this.redoEntries.length - 1];
    if (!entry) return null;
    const text = applyDocumentChange(source, entry.change);
    if (text === null) { this.clear(); return null; }
    this.redoEntries.pop();
    this.undoEntries.push(entry);
    this.currentSource = text;
    this.breakGroup();
    return { text, selection: entry.after };
  }
}
