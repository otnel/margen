import { expect,test } from 'bun:test';
import { truncate } from '../../src/domain/text';
import {
  appendUniqueResults,
  applySearchFailure,
  applySearchPage,
  emptySearchResults,
  formatSearchResultCount,
  searchExcerpt,
  searchRequestIsCurrent,
  type SearchResultsState,
} from '../../src/features/search/searchPresentation';

test('old searches are rejected immediately, including during debounce',()=>{
  expect(searchRequestIsCurrent(1,2)).toBe(false);
  expect(searchRequestIsCurrent(2,2)).toBe(true);
});

test('re-searching the same query invalidates the previous request',()=>{
  const first=4, second=5;
  expect(searchRequestIsCurrent(first,second)).toBe(false);
  expect(searchRequestIsCurrent(second,second)).toBe(true);
});

test('pagination does not duplicate results when note order changes',()=>{
  expect(appendUniqueResults([{id:'a'},{id:'b'}],[{id:'b'},{id:'c'},{id:'c'}])).toEqual([{id:'a'},{id:'b'},{id:'c'}]);
});

test('appendUniqueResults preserves order, dedupes and never mutates inputs',()=>{
  const previous=[{id:'a'},{id:'b'}];
  const incoming=[{id:'b'},{id:'c'},{id:'c'},{id:'a'}];
  const merged=appendUniqueResults(previous,incoming);
  expect(merged).toEqual([{id:'a'},{id:'b'},{id:'c'}]);
  expect(merged).not.toBe(previous);
  expect(previous).toEqual([{id:'a'},{id:'b'}]);
  expect(incoming).toEqual([{id:'b'},{id:'c'},{id:'c'},{id:'a'}]);
  expect(appendUniqueResults([],[])).toEqual([]);
});

test('excerpt finds a matching word deep in the document and preserves accents',()=>{
  const body='# Ideas\n\n'+ 'Un párrafo de contexto. '.repeat(20)+'La hipótesis de **topología** conecta estas ideas.';
  const snippet=searchExcerpt(body,'topologia');
  expect(snippet).toContain('topología');
  expect(snippet.length).toBeLessThanOrEqual(136);
  expect(snippet.startsWith('…')).toBe(true);
});

test('excerpt matches accented queries and unaccented source words',()=>{
  const body='Contexto. '.repeat(15)+'Una nota sobre corazon y mente.';
  expect(searchExcerpt(body,'corazón')).toContain('corazon');
  expect(searchExcerpt(body,'CORAZÓN')).toContain('corazon');
  expect(searchExcerpt('La hipótesis de topología conecta','topología')).toContain('topología');
});

test('excerpt matches unicode words and partial prefixes',()=>{
  const body='Contexto largo. '.repeat(12)+'東京での会議 y Ελληνικά sobre über Mut.';
  expect(searchExcerpt(body,'東京')).toContain('東京');
  expect(searchExcerpt(body,'ελληνικα')).toContain('Ελληνικά');
  expect(searchExcerpt(body,'ÜBER')).toContain('über');
  expect(searchExcerpt(body,'Ελλ')).toContain('Ελληνικά');
});

test('excerpt ignores internal media tokens',()=>{
  const body='# Nota\n\n![margen](adjunto://abc123)\n\nTexto sobre topología.';
  const snippet=searchExcerpt(body,'topologia');
  expect(snippet).not.toContain('adjunto://');
  expect(snippet).toContain('topología');
});

test('excerpt falls back to the start when nothing matches',()=>{
  const body='Primera línea sin coincidencias.\n\nSegunda línea.';
  const source='Primera línea sin coincidencias. Segunda línea.';
  expect(searchExcerpt(body,'ausente')).toBe(source);
  expect(searchExcerpt(body,'ausente',12)).toBe(truncate(source,12));
  expect(searchExcerpt(body,'')).toBe(source);
});

test('excerpt respects maximum length bounds',()=>{
  const body='Contexto '.repeat(40)+'término final '+'relleno '.repeat(40);
  expect(searchExcerpt(body,'termino').length).toBeLessThanOrEqual(136);
  for (const max of [1,4,10,40]) {
    expect(searchExcerpt(body,'termino',max).length).toBeLessThanOrEqual(max);
  }
  expect(searchExcerpt(body,'ausente',1)).toBe('…');
  expect(searchExcerpt(body,'termino',0)).toBe('');
  expect(searchExcerpt(body,'termino',-3)).toBe('');
  expect(searchExcerpt(body,'termino',Number.NaN)).toBe('');
  expect(searchExcerpt('','termino')).toBe('');
});

test('formatSearchResultCount uses singular and plural labels',()=>{
  expect(formatSearchResultCount(0,false)).toBe('0 resultados');
  expect(formatSearchResultCount(1,false)).toBe('1 resultado');
  expect(formatSearchResultCount(2,false)).toBe('2 resultados');
  expect(formatSearchResultCount(1,true)).toBe('1 resultado cargado');
  expect(formatSearchResultCount(20,true)).toBe('20 resultados cargados');
  expect(formatSearchResultCount(Number.NaN,false)).toBe('0 resultados');
  expect(formatSearchResultCount(-2,true)).toBe('0 resultados cargados');
});

test('emptySearchResults starts without items or errors',()=>{
  expect(emptySearchResults()).toEqual({items:[],offset:0,hasMore:false,loading:false,searched:false,error:null,itemsQuery:''});
});

test('applySearchPage loads a new query page',()=>{
  const next=applySearchPage(emptySearchResults<{id:string}>(),{items:[{id:'a'},{id:'b'}],hasMore:true},'gato',0,false);
  expect(next).toEqual({items:[{id:'a'},{id:'b'}],offset:2,hasMore:true,loading:false,searched:true,error:null,itemsQuery:'gato'});
});

test('re-searching the same query replaces the page instead of appending',()=>{
  const previous:SearchResultsState<{id:string}>={
    ...emptySearchResults<{id:string}>(),items:[{id:'a'},{id:'b'}],offset:2,hasMore:true,searched:true,itemsQuery:'gato',
  };
  const next=applySearchPage(previous,{items:[{id:'c'}],hasMore:false},'gato',0,false);
  expect(next).toEqual({items:[{id:'c'}],offset:1,hasMore:false,loading:false,searched:true,error:null,itemsQuery:'gato'});
});

test('applySearchPage appends and dedupes while keeping the raw server offset',()=>{
  const previous:SearchResultsState<{id:string}>={
    ...emptySearchResults<{id:string}>(),items:[{id:'a'},{id:'b'}],offset:2,hasMore:true,searched:true,itemsQuery:'gato',
  };
  const next=applySearchPage(previous,{items:[{id:'b'},{id:'c'},{id:'c'}],hasMore:true},'gato',2,true);
  expect(next.items).toEqual([{id:'a'},{id:'b'},{id:'c'}]);
  expect(next.offset).toBe(5);
  expect(next.hasMore).toBe(true);
  expect(next.itemsQuery).toBe('gato');
  expect(next.error).toBeNull();
  expect(next.loading).toBe(false);
  expect(previous.items).toEqual([{id:'a'},{id:'b'}]);
});

test('an empty page stops pagination even if hasMore was reported',()=>{
  const previous:SearchResultsState<{id:string}>={
    ...emptySearchResults<{id:string}>(),items:[{id:'a'}],offset:1,hasMore:true,searched:true,itemsQuery:'gato',
  };
  const next=applySearchPage(previous,{items:[],hasMore:true},'gato',1,true);
  expect(next.items).toEqual([{id:'a'}]);
  expect(next.offset).toBe(1);
  expect(next.hasMore).toBe(false);
});

test('error on append preserves loaded pages and pagination state',()=>{
  const previous:SearchResultsState<{id:string}>={
    ...emptySearchResults<{id:string}>(),items:[{id:'a'},{id:'b'}],offset:2,hasMore:true,searched:true,itemsQuery:'gato',
  };
  const next=applySearchFailure(previous,'gato',true,'Sin conexión');
  expect(next.items).toBe(previous.items);
  expect(next.offset).toBe(2);
  expect(next.hasMore).toBe(true);
  expect(next.searched).toBe(true);
  expect(next.loading).toBe(false);
  expect(next.error).toBe('Sin conexión');
  expect(next.itemsQuery).toBe('gato');
});

test('error on a new query clears previous results',()=>{
  const previous:SearchResultsState<{id:string}>={
    ...emptySearchResults<{id:string}>(),items:[{id:'a'}],offset:1,hasMore:true,searched:true,itemsQuery:'gato',
  };
  const next=applySearchFailure(previous,'perro',false,'Fallo de búsqueda');
  expect(next).toEqual({items:[],offset:0,hasMore:false,loading:false,searched:false,error:'Fallo de búsqueda',itemsQuery:''});
});

test('error re-searching the same query keeps already loaded results',()=>{
  const previous:SearchResultsState<{id:string}>={
    ...emptySearchResults<{id:string}>(),items:[{id:'a'}],offset:1,hasMore:true,searched:true,itemsQuery:'gato',
  };
  const next=applySearchFailure(previous,'gato',false,'Fallo de búsqueda');
  expect(next.items).toBe(previous.items);
  expect(next.offset).toBe(1);
  expect(next.hasMore).toBe(true);
  expect(next.searched).toBe(true);
  expect(next.itemsQuery).toBe('gato');
  expect(next.error).toBe('Fallo de búsqueda');
});
