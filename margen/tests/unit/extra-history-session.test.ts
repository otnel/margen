import { describe, expect, test } from 'bun:test';
import { DocumentOperationHistory } from '../../src/domain/documentOperations';

const caret = (offset: number) => ({ start: offset, end: offset });

describe('DocumentOperationHistory initial state and no-op records', () => {
  test('starts empty and fails closed on undo/redo without a source', () => {
    const history = new DocumentOperationHistory();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
    expect(history.undo('abc')).toBeNull();
    expect(history.redo('abc')).toBeNull();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
  });

  test('no-op records preserve both undo and redo stacks', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'typing', 1);
    history.record('a', 'ab', caret(1), undefined, 'typing', 100);
    expect(history.undo('ab')).toEqual({ text: '', selection: caret(0) });
    expect(history.retainedUnits).toBe(2);

    // Same source, identical before/after: nothing should be cleared.
    history.record('', '', caret(0), { start: 0, end: 0 }, 'typing', 200);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    expect(history.retainedUnits).toBe(2);

    expect(history.redo('')).toEqual({ text: 'ab', selection: caret(2) });
    history.record('ab', 'ab', { start: 1, end: 1 }, undefined, 'explicit', 250);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(2);
  });
});

describe('documentChange selection handling and clamping', () => {
  test('uses a caret after the inserted text when afterSelection is omitted', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'abc', caret(0), undefined, 'explicit', 1);
    expect(history.undo('abc')).toEqual({ text: '', selection: caret(0) });
    expect(history.redo('')).toEqual({ text: 'abc', selection: caret(3) });

    const deletion = new DocumentOperationHistory();
    deletion.record('abc', 'ac', caret(2), undefined, 'explicit', 1);
    expect(deletion.undo('ac')).toEqual({ text: 'abc', selection: caret(2) });
    expect(deletion.redo('abc')).toEqual({ text: 'ac', selection: caret(1) });
  });

  test('clamps out-of-range before and after selections to document bounds', () => {
    const history = new DocumentOperationHistory();
    history.record('abc', 'abcd', { start: -5, end: 99 }, { start: 50, end: 60 }, 'explicit', 1);
    expect(history.undo('abcd')).toEqual({ text: 'abc', selection: { start: 0, end: 3 } });
    expect(history.redo('abc')).toEqual({ text: 'abcd', selection: { start: 4, end: 4 } });

    const negative = new DocumentOperationHistory();
    negative.record('abc', 'abcd', { start: 0, end: -5 }, { start: -2, end: -1 }, 'explicit', 1);
    expect(negative.undo('abcd')).toEqual({ text: 'abc', selection: { start: 0, end: 0 } });
    expect(negative.redo('abc')).toEqual({ text: 'abcd', selection: { start: 0, end: 0 } });
  });

  test('normalizes reversed selections to a collapsed caret', () => {
    const beforeReversed = new DocumentOperationHistory();
    beforeReversed.record('abcdef', 'abcXdef', { start: 4, end: 2 }, undefined, 'explicit', 1);
    expect(beforeReversed.undo('abcXdef')?.selection).toEqual({ start: 4, end: 4 });

    const afterReversed = new DocumentOperationHistory();
    afterReversed.record('abcd', 'abXYcd', { start: 1, end: 2 }, { start: 10, end: 1 }, 'explicit', 1);
    expect(afterReversed.undo('abXYcd')?.selection).toEqual({ start: 1, end: 2 });
    expect(afterReversed.redo('abcd')?.selection).toEqual({ start: 6, end: 6 });
  });

  test('restores explicit spans and grouped typing boundary selections', () => {
    const explicit = new DocumentOperationHistory();
    explicit.record('hola', 'hola mundo', { start: 4, end: 4 }, { start: 10, end: 10 }, 'explicit', 1);
    expect(explicit.undo('hola mundo')).toEqual({ text: 'hola', selection: { start: 4, end: 4 } });
    expect(explicit.redo('hola')).toEqual({ text: 'hola mundo', selection: { start: 10, end: 10 } });

    const grouped = new DocumentOperationHistory();
    grouped.record('', 'a', caret(0), undefined, 'typing', 1);
    grouped.record('a', 'ab', caret(1), undefined, 'typing', 2);
    expect(grouped.undo('ab')).toEqual({ text: '', selection: caret(0) });
    expect(grouped.redo('')).toEqual({ text: 'ab', selection: caret(2) });
  });
});

describe('DocumentOperationHistory grouping rules', () => {
  test('merges typing exactly at 700 ms and splits at 701 ms', () => {
    const boundary = new DocumentOperationHistory();
    boundary.record('', 'a', caret(0), undefined, 'typing', 1000);
    boundary.record('a', 'ab', caret(1), undefined, 'typing', 1700);
    boundary.record('ab', 'abc', caret(2), undefined, 'typing', 2401);
    expect(boundary.undo('abc')).toEqual({ text: 'ab', selection: caret(2) });
    expect(boundary.undo('ab')).toEqual({ text: '', selection: caret(0) });
    expect(boundary.canUndo).toBe(false);

    const chained = new DocumentOperationHistory();
    chained.record('', 'a', caret(0), undefined, 'typing', 0);
    chained.record('a', 'ab', caret(1), undefined, 'typing', 700);
    chained.record('ab', 'abc', caret(2), undefined, 'typing', 1400);
    expect(chained.undo('abc')).toEqual({ text: '', selection: caret(0) });
    expect(chained.canUndo).toBe(false);
    expect(chained.redo('')).toEqual({ text: 'abc', selection: caret(3) });
  });

  test('does not merge when the clock moves backwards', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'typing', 500);
    history.record('a', 'ab', caret(1), undefined, 'typing', 499);
    expect(history.undo('ab')).toEqual({ text: 'a', selection: caret(1) });
    expect(history.undo('a')).toEqual({ text: '', selection: caret(0) });
  });

  test('does not merge insertions with a cursor gap or at an earlier offset', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'hello', caret(0), undefined, 'explicit', 1);
    history.record('hello', 'hello!', caret(5), undefined, 'typing', 2);
    history.record('hello!', 'Xhello!', caret(0), undefined, 'typing', 3);
    expect(history.undo('Xhello!')).toEqual({ text: 'hello!', selection: caret(0) });
    expect(history.undo('hello!')).toEqual({ text: 'hello', selection: caret(5) });
    expect(history.undo('hello')).toEqual({ text: '', selection: caret(0) });

    const leftInsert = new DocumentOperationHistory();
    leftInsert.record('', 'a', caret(0), undefined, 'typing', 1);
    leftInsert.record('a', 'ba', caret(0), undefined, 'typing', 2);
    expect(leftInsert.undo('ba')).toEqual({ text: 'a', selection: caret(0) });
    expect(leftInsert.undo('a')).toEqual({ text: '', selection: caret(0) });
  });

  test('does not merge deletions with a gap', () => {
    const history = new DocumentOperationHistory();
    history.record('abcd', 'abc', caret(4), undefined, 'typing', 1);
    history.record('abc', 'bc', caret(0), undefined, 'typing', 2);
    expect(history.undo('bc')).toEqual({ text: 'abc', selection: caret(0) });
    expect(history.undo('abc')).toEqual({ text: 'abcd', selection: caret(4) });
  });

  test('does not merge inserts with deletes or replacements', () => {
    const backspace = new DocumentOperationHistory();
    backspace.record('ab', 'abc', caret(2), undefined, 'typing', 1);
    backspace.record('abc', 'ab', caret(2), undefined, 'typing', 2);
    expect(backspace.undo('ab')).toEqual({ text: 'abc', selection: caret(2) });
    expect(backspace.undo('abc')).toEqual({ text: 'ab', selection: caret(2) });

    const replaceThenInsert = new DocumentOperationHistory();
    replaceThenInsert.record('abcd', 'abXd', { start: 2, end: 3 }, { start: 3, end: 3 }, 'typing', 1);
    replaceThenInsert.record('abXd', 'abXYd', { start: 3, end: 3 }, { start: 4, end: 4 }, 'typing', 2);
    expect(replaceThenInsert.undo('abXYd')).toEqual({ text: 'abXd', selection: caret(3) });
    expect(replaceThenInsert.undo('abXd')).toEqual({ text: 'abcd', selection: { start: 2, end: 3 } });

    const insertThenReplace = new DocumentOperationHistory();
    insertThenReplace.record('ab', 'axb', caret(1), undefined, 'typing', 1);
    insertThenReplace.record('axb', 'aYb', caret(2), undefined, 'typing', 2);
    expect(insertThenReplace.undo('aYb')).toEqual({ text: 'axb', selection: caret(2) });
    expect(insertThenReplace.undo('axb')).toEqual({ text: 'ab', selection: caret(1) });
  });

  test('explicit edits never merge and interrupt the next typing edit', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'typing', 1);
    history.record('a', 'ab', caret(1), { start: 1, end: 2 }, 'explicit', 2);
    history.record('ab', 'abc', caret(2), undefined, 'typing', 3);
    expect(history.undo('abc')).toEqual({ text: 'ab', selection: caret(2) });
    expect(history.undo('ab')).toEqual({ text: 'a', selection: caret(1) });
    expect(history.undo('a')).toEqual({ text: '', selection: caret(0) });
    expect(history.redo('')).toEqual({ text: 'a', selection: caret(1) });
    expect(history.redo('a')).toEqual({ text: 'ab', selection: { start: 1, end: 2 } });
    expect(history.redo('ab')).toEqual({ text: 'abc', selection: caret(3) });

    const nextGroup = new DocumentOperationHistory();
    nextGroup.record('', 'a', caret(0), undefined, 'typing', 1);
    nextGroup.record('a', 'ab', caret(1), undefined, 'explicit', 2);
    nextGroup.record('ab', 'abc', caret(2), undefined, 'typing', 3);
    nextGroup.record('abc', 'abcd', caret(3), undefined, 'typing', 4);
    expect(nextGroup.undo('abcd')).toEqual({ text: 'ab', selection: caret(2) });
    expect(nextGroup.undo('ab')).toEqual({ text: 'a', selection: caret(1) });
    expect(nextGroup.undo('a')).toEqual({ text: '', selection: caret(0) });
  });

  test('breakGroup splits adjacent typing while the following group still merges', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'typing', 1);
    history.breakGroup();
    expect(history.canUndo).toBe(true);
    history.record('a', 'ab', caret(1), undefined, 'typing', 2);
    history.record('ab', 'abc', caret(2), undefined, 'typing', 3);
    expect(history.undo('abc')).toEqual({ text: 'a', selection: caret(1) });
    expect(history.undo('a')).toEqual({ text: '', selection: caret(0) });
    expect(history.canUndo).toBe(false);
  });

  test('redo breaks the group so the next adjacent typing stays separate', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    history.record('a', 'ab', caret(1), undefined, 'typing', 2);
    expect(history.undo('ab')).toEqual({ text: 'a', selection: caret(1) });
    expect(history.redo('a')).toEqual({ text: 'ab', selection: caret(2) });
    history.record('ab', 'abc', caret(2), undefined, 'typing', 3);
    expect(history.undo('abc')).toEqual({ text: 'ab', selection: caret(2) });
    expect(history.undo('ab')).toEqual({ text: 'a', selection: caret(1) });
    expect(history.undo('a')).toEqual({ text: '', selection: caret(0) });
  });
});

describe('DocumentOperationHistory cap, budget and redo forks', () => {
  test('enforces maxGroups while preserving newest undo and redo traversal', () => {
    const history = new DocumentOperationHistory(3, 1_000_000);
    let text = '';
    const versions = [''];
    for (let i = 0; i < 6; i++) {
      const next = text + String(i);
      history.record(text, next, caret(text.length), undefined, 'explicit', i);
      text = next;
      versions.push(text);
    }
    expect(history.undo(versions[6])?.text).toBe(versions[5]);
    expect(history.undo(versions[5])?.text).toBe(versions[4]);
    expect(history.undo(versions[4])?.text).toBe(versions[3]);
    expect(history.canUndo).toBe(false);
    expect(history.undo(versions[3])).toBeNull();
    expect(history.canRedo).toBe(true);
    expect(history.redo(versions[3])?.text).toBe(versions[4]);
    expect(history.redo(versions[4])?.text).toBe(versions[5]);
    expect(history.redo(versions[5])?.text).toBe(versions[6]);
    expect(history.canRedo).toBe(false);
  });

  test('keeps at least one entry even when maxGroups is 0 or 1', () => {
    for (const maxGroups of [0, 1]) {
      const history = new DocumentOperationHistory(maxGroups, 1_000_000);
      history.record('', 'a', caret(0), undefined, 'explicit', 1);
      history.record('a', 'b', { start: 0, end: 1 }, { start: 0, end: 1 }, 'explicit', 2);
      history.record('b', 'c', { start: 0, end: 1 }, { start: 0, end: 1 }, 'explicit', 3);
      expect(history.undo('c')).toEqual({ text: 'b', selection: { start: 0, end: 1 } });
      expect(history.canUndo).toBe(false);
      expect(history.undo('b')).toBeNull();
      expect(history.canRedo).toBe(true);
      expect(history.redo('b')).toEqual({ text: 'c', selection: { start: 0, end: 1 } });
    }
  });

  test('default maxGroups retains only the newest 100 edits', () => {
    const history = new DocumentOperationHistory();
    let text = '';
    for (let i = 0; i < 102; i++) {
      const next = text + 'x';
      history.record(text, next, caret(text.length), undefined, 'explicit', i);
      text = next;
    }
    let current = text;
    let undoCount = 0;
    while (history.canUndo) {
      const result = history.undo(current);
      expect(result).not.toBeNull();
      current = result!.text;
      undoCount++;
      expect(current.length).toBe(102 - undoCount);
      expect(result!.selection).toEqual(caret(current.length));
    }
    expect(undoCount).toBe(100);
    expect(current).toBe('xx');
    expect(history.undo(current)).toBeNull();
    expect(history.canRedo).toBe(true);
  });

  test('enforces maxUnits at the exact boundary and trims the oldest entry', () => {
    const history = new DocumentOperationHistory(10, 6);
    history.record('', 'aaa', caret(0), undefined, 'explicit', 1);
    history.record('aaa', 'aaaaaa', caret(3), undefined, 'explicit', 2);
    expect(history.retainedUnits).toBe(6);
    history.record('aaaaaa', 'aaaaaaaaa', caret(6), undefined, 'explicit', 3);
    expect(history.retainedUnits).toBe(6);
    expect(history.undo('aaaaaaaaa')).toEqual({ text: 'aaaaaa', selection: caret(6) });
    expect(history.undo('aaaaaa')).toEqual({ text: 'aaa', selection: caret(3) });
    expect(history.canUndo).toBe(false);
  });

  test('retains a single oversized newest edit even when older entries are evicted', () => {
    const history = new DocumentOperationHistory(10, 10);
    history.record('', 'ab', caret(0), undefined, 'explicit', 1);
    history.record('ab', 'abcd', caret(2), undefined, 'explicit', 2);
    const large = 'abcd' + 'Z'.repeat(20);
    history.record('abcd', large, caret(4), undefined, 'explicit', 3);
    expect(history.retainedUnits).toBe(20);
    expect(history.undo(large)).toEqual({ text: 'abcd', selection: caret(4) });
    expect(history.canUndo).toBe(false);
    expect(history.retainedUnits).toBe(20);
    expect(history.undo('abcd')).toBeNull();
    expect(history.canRedo).toBe(true);
    expect(history.redo('abcd')).toEqual({ text: large, selection: caret(24) });
  });

  test('retainedUnits counts both stacks and clear resets everything', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'ab', caret(0), undefined, 'explicit', 1);
    history.record('ab', 'abc', caret(2), undefined, 'explicit', 2);
    expect(history.retainedUnits).toBe(3);
    expect(history.undo('abc')?.text).toBe('ab');
    expect(history.retainedUnits).toBe(3);
    expect(history.undo('ab')?.text).toBe('');
    expect(history.retainedUnits).toBe(3);
    expect(history.redo('')?.text).toBe('ab');
    expect(history.retainedUnits).toBe(3);
    history.clear();
    expect(history.retainedUnits).toBe(0);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo('ab')).toBeNull();
    history.record('', 'x', caret(0), undefined, 'explicit', 3);
    expect(history.undo('x')).toEqual({ text: '', selection: caret(0) });
  });

  test('a new edit after undo clears redo and cannot merge with the prior entry', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'A', caret(0), undefined, 'explicit', 1);
    history.record('A', 'AB', caret(1), undefined, 'typing', 2);
    history.record('AB', 'ABC', caret(2), undefined, 'explicit', 3);
    expect(history.undo('ABC')).toEqual({ text: 'AB', selection: caret(2) });
    expect(history.canRedo).toBe(true);
    history.record('AB', 'ABD', caret(2), undefined, 'typing', 3);
    expect(history.canRedo).toBe(false);
    expect(history.undo('ABD')).toEqual({ text: 'AB', selection: caret(2) });
    expect(history.undo('AB')).toEqual({ text: 'A', selection: caret(1) });
    expect(history.undo('A')).toEqual({ text: '', selection: caret(0) });
    expect(history.canUndo).toBe(false);
  });
});

describe('DocumentOperationHistory external edits and fail-closed sources', () => {
  test('an external edit clears both stacks before recording the new edit', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'typing', 1);
    history.record('a', 'ab', caret(1), undefined, 'typing', 2);
    history.undo('ab');
    expect(history.canRedo).toBe(true);

    history.record('external', 'external!', caret(8), undefined, 'typing', 3);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(1);
    expect(history.undo('external!')).toEqual({ text: 'external', selection: caret(8) });
    expect(history.undo('external')).toBeNull();
    expect(history.canUndo).toBe(false);
  });

  test('a no-op record on a mismatched source still clears history', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    history.record('other', 'other', caret(5), undefined, 'typing', 2);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
    expect(history.undo('other')).toBeNull();
  });

  test('undo with a mismatched source clears both stacks', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    history.record('a', 'ab', caret(1), undefined, 'explicit', 2);
    expect(history.undo('ab')?.text).toBe('a');
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(true);
    expect(history.undo('WRONG')).toBeNull();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
    expect(history.redo('a')).toBeNull();
  });

  test('redo with a mismatched source clears both stacks', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    history.record('a', 'ab', caret(1), undefined, 'explicit', 2);
    expect(history.undo('ab')?.text).toBe('a');
    expect(history.redo('WRONG')).toBeNull();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
    expect(history.redo('a')).toBeNull();
  });

  test('undo/redo with an empty target stack preserves the opposite stack', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    expect(history.redo('a')).toBeNull();
    expect(history.canUndo).toBe(true);
    expect(history.undo('a')).toEqual({ text: '', selection: caret(0) });
    expect(history.undo('')).toBeNull();
    expect(history.canRedo).toBe(true);
    expect(history.redo('')).toEqual({ text: 'a', selection: caret(1) });
  });

  test('undo fails closed and clears history when a stored change no longer applies', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    const internals = history as unknown as {
      undoEntries: Array<{ change: { start: number; removed: string; inserted: string } }>;
    };
    internals.undoEntries[0].change = { start: 0, removed: '', inserted: 'ZZZ' };
    expect(history.undo('a')).toBeNull();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
  });

  test('redo fails closed and clears history when a stored change no longer applies', () => {
    const history = new DocumentOperationHistory();
    history.record('', 'a', caret(0), undefined, 'explicit', 1);
    expect(history.undo('a')).toEqual({ text: '', selection: caret(0) });
    const internals = history as unknown as {
      redoEntries: Array<{ change: { start: number; removed: string; inserted: string } }>;
    };
    internals.redoEntries[0].change = { start: 0, removed: 'ZZZ', inserted: 'a' };
    expect(history.redo('')).toBeNull();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.retainedUnits).toBe(0);
  });
});
