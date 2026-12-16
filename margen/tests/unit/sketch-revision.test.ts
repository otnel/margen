import { expect, test } from 'bun:test';
import { commitSketchRevision } from '../../src/domain/sketchRevision';
import { sha256Hex, utf8Encode } from '../../src/domain/sha256';

function fixture(fault: 'write'|'read'|'publish'|'ambiguous'|'committed'|null=null) {
  const bytes=utf8Encode('new ink');
  const files=new Map([['old',utf8Encode('old ink')]]);
  let current='old';
  const storage={
    write: async (path:string,data:Uint8Array)=>{files.set(path,data);if(fault==='write')throw Error('write');return {size:data.length,sha256:sha256Hex(data)};},
    read:async(path:string)=>fault==='read'?utf8Encode('bad'):files.get(path)!,
    publish:async(path:string)=>{if(fault==='publish'||fault==='ambiguous')throw Error('transaction');current=path;if(fault==='committed')throw Error('ack');},
    cleanup:(path:string)=>{files.delete(path);},
    currentPath:async()=>{if(fault==='ambiguous')throw Error('offline');return current;},
  };
  return {files,storage,bytes,current:()=>current};
}

for(const fault of ['write','read','publish'] as const) test('keeps old source after '+fault+' failure',async()=>{
  const f=fixture(fault);
  await expect(commitSketchRevision('old','new',f.bytes,f.storage)).rejects.toThrow();
  expect(f.current()).toBe('old');
  expect(f.files.has('old')).toBe(true);
  expect(f.files.has('new')).toBe(false);
});
test('publishes verified revision before releasing old source',async()=>{
  const f=fixture();
  await commitSketchRevision('old','new',f.bytes,f.storage);
  expect(f.current()).toBe('new');
  expect(f.files.get('new')).toEqual(f.bytes);
  expect(f.files.has('old')).toBe(false);
});
test('ambiguous transaction retains both sources',async()=>{
  const f=fixture('ambiguous');
  await expect(commitSketchRevision('old','new',f.bytes,f.storage)).rejects.toThrow();
  expect(f.files.has('old')).toBe(true);
  expect(f.files.has('new')).toBe(true);
});
test('lost acknowledgement after commit does not discard published bytes',async()=>{
  const f=fixture('committed');
  await commitSketchRevision('old','new',f.bytes,f.storage);
  expect(f.current()).toBe('new');
  expect(f.files.has('new')).toBe(true);
});

test('first revision uses the same verified publish protocol without a prior file',async()=>{
  const f=fixture();
  await commitSketchRevision(null,'new',f.bytes,f.storage);
  expect(f.current()).toBe('new');
  expect(f.files.get('new')).toEqual(f.bytes);
  expect(f.files.has('old')).toBe(true);
});

test('reusing the current revision path is rejected before writing',async()=>{
  const f=fixture();
  await expect(commitSketchRevision('old','old',f.bytes,f.storage)).rejects.toThrow();
  expect(f.current()).toBe('old');
  expect(f.files.has('old')).toBe(true);
  expect(f.files.size).toBe(1);
});

test('a cleanup failure after publish keeps the verified revision and reports success',async()=>{
  const f=fixture();
  const storage={...f.storage,cleanup:()=>{throw new Error('disk busy');}};
  const info=await commitSketchRevision('old','new',f.bytes,storage);
  expect(info).toEqual({size:f.bytes.length,sha256:sha256Hex(f.bytes)});
  expect(f.current()).toBe('new');
  expect(f.files.has('new')).toBe(true);
});

test('a cleanup failure during verification failure preserves the original error',async()=>{
  const f=fixture('read');
  const storage={...f.storage,cleanup:()=>{throw new Error('disk busy');}};
  await expect(commitSketchRevision('old','new',f.bytes,storage)).rejects.toThrow('verificar');
  expect(f.current()).toBe('old');
  expect(f.files.has('old')).toBe(true);
  // La limpieza fallida deja un archivo huérfano, pero la fuente activa sigue intacta.
  expect(f.files.has('new')).toBe(true);
});
