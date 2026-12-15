import { expect, test } from 'bun:test';
import { applyDocumentChange, documentChange, DocumentOperationHistory } from '../../src/domain/documentOperations';

const caret = (start: number) => ({ start, end: start });
test('delta round trips exact Markdown, mixed newlines, media and Unicode', () => {
  const old = '## Título\r\n\r\n~~~\nA\n\n~~~\r\n![margen](adjunto://a?w=0.5)\r\n👩🏽‍💻';
  const next = old.replace('w=0.5', 'w=0.75').replace('👩🏽‍💻', '👨🏽‍💻');
  const delta = documentChange(old, next)!;
  expect(applyDocumentChange(old, delta)).toBe(next);
  expect(applyDocumentChange(next, delta, true)).toBe(old);
  expect(documentChange('😀','😁')).toEqual({start:0, removed:'😀', inserted:'😁'});
  expect(documentChange('😀','🨀')).toEqual({start:0, removed:'😀', inserted:'🨀'});
  expect(documentChange(old,old)).toBeNull();
  expect(applyDocumentChange('unexpected', delta)).toBeNull();
});

test('adjacent typing, explicit format and retained media undo independently', () => {
  const history = new DocumentOperationHistory();
  history.record('', 'a', caret(0), undefined, 'typing', 1);
  history.record('a','ab',caret(1),undefined,'typing',200);
  history.record('ab','**ab**',{start:0,end:2},{start:2,end:4},'explicit',201);
  const attached = '**ab**\n\n![margen](adjunto://photo)\n';
  history.record('**ab**',attached,caret(6),caret(attached.length),'explicit',202);
  expect(history.undo(attached)?.text).toBe('**ab**');
  expect(history.undo('**ab**')).toEqual({text:'ab',selection:{start:0,end:2}});
  expect(history.undo('ab')).toEqual({text:'',selection:caret(0)});
  expect(history.canUndo).toBe(false);
  expect(history.redo('')).toEqual({text:'ab',selection:caret(2)});
  expect(history.redo('ab')?.text).toBe('**ab**');
  expect(history.redo('**ab**')?.text).toBe(attached);
  expect(history.canRedo).toBe(false);
});

test('backspace merges, forward delete merges, cursor jumps and pauses do not', () => {
  const history = new DocumentOperationHistory();
  history.record('abcd','abc',caret(4),undefined,'typing',1);
  history.record('abc','ab',caret(3),undefined,'typing',100);
  history.record('ab','b',caret(0),undefined,'typing',200);
  history.record('b','',caret(0),undefined,'typing',300);
  expect(history.undo('')?.text).toBe('ab');
  expect(history.undo('ab')?.text).toBe('abcd');
  history.clear();
  history.record('', 'a',caret(0),undefined,'typing',10);
  history.record('a','ab',caret(1),undefined,'typing',1000);
  history.breakGroup();
  history.record('ab','abc',caret(2),undefined,'typing',1001);
  expect(history.undo('abc')?.text).toBe('ab');
  expect(history.undo('ab')?.text).toBe('a');
});

test('redo fork and divergence fail closed, preserving source', () => {
  const history = new DocumentOperationHistory();
  history.record('a','ab',caret(1),undefined,'typing',1);
  expect(history.undo('ab')?.text).toBe('a');
  history.record('a','ac',caret(1),undefined,'typing',2);
  expect(history.canRedo).toBe(false);
  expect(history.undo('az')).toBeNull();
  expect(history.canUndo).toBe(false);
  history.record('az','az!',caret(2),undefined,'typing',3);
  history.record('external','external!',caret(8),undefined,'typing',4);
  expect(history.undo('external!')?.text).toBe('external');
  expect(history.canUndo).toBe(false);
});

test('large unchanged source is not copied into each history payload', () => {
  const source = 'x'.repeat(100_000);
  const history = new DocumentOperationHistory(2, 100);
  history.record(source,source+'a',caret(source.length),undefined,'explicit',1);
  history.record(source+'a',source+'ab',caret(source.length+1),undefined,'explicit',2);
  history.record(source+'ab',source+'abc',caret(source.length+2),undefined,'explicit',3);
  expect(history.retainedUnits).toBe(2);
  expect(history.undo(source+'abc')?.text).toBe(source+'ab');
  expect(history.undo(source+'ab')?.text).toBe(source+'a');
  expect(history.canUndo).toBe(false);
  history.clear();
  history.record('', 'x'.repeat(150), caret(0),undefined,'explicit',4);
  expect(history.retainedUnits).toBe(150);
  expect(history.undo('x'.repeat(150))?.text).toBe('');
});

test('deterministic mixed edits and replays preserve exact source', () => {
  const history = new DocumentOperationHistory();
  const versions = ['A\r\n~~~\r\n\u{1f600}\r\n~~~\r\n'];
  let seed = 123456789;
  const random = (n: number) => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed % n; };
  const fragments = ['é','\r\n','👩🏽‍💻','![margen](adjunto://photo?w=0.5)','**','', ' '];
  for (let i=0;i<60;i++) {
    const old = versions[versions.length-1];
    const start = random(old.length+1);
    const end = Math.min(old.length,start+random(5));
    const next = old.slice(0,start)+fragments[random(fragments.length)]+old.slice(end);
    if (next === old) continue;
    history.record(old,next,caret(start),undefined,'explicit',i);
    versions.push(next);
  }
  for (let i=versions.length-1;i>0;i--) expect(history.undo(versions[i])?.text).toBe(versions[i-1]);
  expect(history.canUndo).toBe(false);
  for (let i=0;i<versions.length-1;i++) expect(history.redo(versions[i])?.text).toBe(versions[i+1]);
  expect(history.canRedo).toBe(false);
});
