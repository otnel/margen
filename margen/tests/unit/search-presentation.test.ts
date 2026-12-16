import { expect,test } from 'bun:test';
import { appendUniqueResults, searchExcerpt, searchRequestIsCurrent } from '../../src/features/search/searchPresentation';
test('old searches are rejected immediately, including during debounce',()=>{
  expect(searchRequestIsCurrent(1,2)).toBe(false);
  expect(searchRequestIsCurrent(2,2)).toBe(true);
});
test('pagination does not duplicate results when note order changes',()=>{
  expect(appendUniqueResults([{id:'a'},{id:'b'}],[{id:'b'},{id:'c'},{id:'c'}])).toEqual([{id:'a'},{id:'b'},{id:'c'}]);
});
test('excerpt finds a matching word deep in the document and preserves accents',()=>{
  const body='# Ideas\n\n'+ 'Un párrafo de contexto. '.repeat(20)+'La hipótesis de **topología** conecta estas ideas.';
  const snippet=searchExcerpt(body,'topologia');
  expect(snippet).toContain('topología');
  expect(snippet.length).toBeLessThanOrEqual(136);
  expect(snippet.startsWith('…')).toBe(true);
});
