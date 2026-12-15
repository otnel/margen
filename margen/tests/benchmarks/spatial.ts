import { indexNotes, queryNotes, visibleWorld } from '../../src/features/canvas/spatial';
import type { NoteWithPlacement } from '../../src/domain/types';

const sizes = process.argv.slice(2).map(Number).filter(n => Number.isSafeInteger(n) && n > 0 && n <= 1000000);
const counts = sizes.length ? sizes : [1000, 10000, 100000];
const iterations = 200;
function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a,b) => a-b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
}
for (const count of counts) {
  const notes: NoteWithPlacement[] = Array.from({length:count}, (_, index) => ({
    id: 'n'+index, workspaceId:'benchmark', bodyFormat:'markdown', body: 'Idea '+index, preview:'', revision:1,
    createdAt:'', updatedAt:'', attachmentCount:0,
    placement:{ noteId:'n'+index, workspaceId:'benchmark', x:(index % 250)*260, y:Math.floor(index/250)*150, width:236, height:104 },
  }));
  const t0 = performance.now();
  const spatial = indexNotes(notes);
  const indexMs = performance.now()-t0;
  const timings: number[] = [];
  let mounted = 0;
  for (let i=0; i<iterations+10; i++) {
    const note = notes[(i*7919)%count];
    const z = i%2 ? 1 : 0.5;
    const rect = visibleWorld({x:-note.placement.x*z+200,y:-note.placement.y*z+400,z},400,800);
    const start = performance.now();
    const result = queryNotes(spatial,rect);
    if(i>=10) { timings.push(performance.now()-start); mounted=Math.max(mounted,result.length); }
  }
  console.log(JSON.stringify({ count, iterations, indexMs, queryP50Ms:percentile(timings,0.5), queryP95Ms:percentile(timings,0.95), maxVisible:mounted }));
}
console.log('Synthetic in-memory domain benchmark only; no SQLite, native rendering, frame time or device memory measured.');
