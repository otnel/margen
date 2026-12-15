import { describe, expect, test } from 'bun:test';
import { resizeMediaScale, moveMediaBlock } from '../../src/features/editor/mediaInteraction';
describe('direct media resize',()=>{
  test('horizontal delta maps to document width and clamps to valid range',()=>{
    expect(resizeMediaScale(0.5,100,400)).toBe(0.75);
    expect(resizeMediaScale(0.75,-100,400)).toBe(0.5);
    expect(resizeMediaScale(0.5,1000,400)).toBe(1);
    expect(resizeMediaScale(0.5,-1000,400)).toBe(0.35);
  });
  test('invalid metrics leave the committed scale unchanged',()=>{
    expect(resizeMediaScale(0.75,10,0)).toBe(0.75);
    expect(resizeMediaScale(0.75,Infinity,400)).toBe(0.75);
    expect(resizeMediaScale(0.75,10,NaN)).toBe(0.75);
  });
});

test('reorder preserves exact separators, width and surrounding text',()=>{
  const token='![margen](adjunto://image?w=0.75)';
  const original='A\r\n\r\n'+token+'\r\n\r\nB';
  const moved=moveMediaBlock(original,'image',-1);
  expect(moved).toBe(token+'\r\n\r\nA\r\n\r\nB');
  expect(moveMediaBlock(moved,'image',1)).toBe(original);
  expect(moveMediaBlock(original,'image',1)).toBe('A\r\n\r\nB\r\n\r\n'+token);
});
test('reordering supports consecutive media and respects code boundaries',()=>{
  const a='![margen](adjunto://a)', b='![margen](adjunto://b?w=0.5)';
  expect(moveMediaBlock(a+'\n'+b,'b',-1)).toBe(b+'\n'+a);
  expect(moveMediaBlock(a+'\n\n```\nexample','a',1)).toBe(a+'\n\n```\nexample');
  expect(moveMediaBlock(a+'\n\n'+a,'a',1)).toBe(a+'\n\n'+a);
  expect(moveMediaBlock(a,'a',-1)).toBe(a);
});
