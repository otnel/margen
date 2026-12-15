import { describe, expect, test } from 'bun:test';
import { markdownRanges, paragraphInsertion, rangeFromAnchors, replaceSourceRange, shouldStartUndoGroup } from '../../src/features/editor/sourceRanges';

describe('lossless visual Markdown ranges', () => {
  test('preserves CRLF, leading whitespace, separators and untouched blocks', () => {
    const source = '  # One\r\n\r\n**Two**\r\n\r\n  Three\r\n';
    const ranges = markdownRanges(source);
    expect(ranges.map(r => source.slice(r.start,r.end))).toEqual(['  # One','**Two**','  Three']);
    expect(replaceSourceRange(source,ranges[1],'_Updated_')).toBe('  # One\r\n\r\n_Updated_\r\n\r\n  Three\r\n');
  });
  test('does not break fenced code on empty lines', () => {
    const source = 'Title\n\n```js\nlet a = 1;\n\nlet b = 2;\n```\n\nEnd';
    const ranges = markdownRanges(source);
    expect(ranges.length).toBe(3);
    expect(source.slice(ranges[1].start,ranges[1].end)).toContain('1;\n\nlet b');
  });
  test('anchors identify edits without altering the other content', () => {
    expect(rangeFromAnchors('beforeNEWafter','before','after')).toEqual({start:6,end:9});
    expect(rangeFromAnchors('different','before','after')).toBeNull();
    expect(markdownRanges('')).toEqual([{start:0,end:0}]);
    expect(() => replaceSourceRange('abc',{start:2,end:8},'x')).toThrow();
  });
});

test('writing after media preserves CRLF and the surrounding content', () => {
  const before='A\r\n\r\n![margen](adjunto://x)\r\n';
  const after='\r\nB';
  const result=paragraphInsertion(before+after,before.length,'Nueva idea');
  expect(result.source).toBe(before+'\r\nNueva idea\r\n'+after);
  expect(result.source.slice(result.range.start,result.range.end)).toBe('Nueva idea');
  expect(paragraphInsertion('A',1,'B').source).toBe('A\n\nB');
  expect(paragraphInsertion('',0,'B').source).toBe('B');
});
test('typing immediately after undo forks history instead of resurrecting stale redo',()=>{
  expect(shouldStartUndoGroup(1000,900,2,true)).toBe(true);
  expect(shouldStartUndoGroup(1000,900,2,false)).toBe(false);
  expect(shouldStartUndoGroup(1000,0,2,false)).toBe(true);
  expect(shouldStartUndoGroup(1000,900,0,false)).toBe(true);
});
