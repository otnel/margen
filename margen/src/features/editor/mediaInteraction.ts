import { clampWidthScale, findMediaRanges } from '../../domain/mediaTokens';
import { markdownRanges, type SourceRange } from './sourceRanges';

/** Horizontal movement is expressed in document-width units, not image pixels. */
export function resizeMediaScale(initial: number, dx: number, availableWidth: number): number {
  const base=clampWidthScale(initial);
  if (!Number.isFinite(dx) || !Number.isFinite(availableWidth) || availableWidth<=0) return base;
  return clampWidthScale(base+dx/availableWidth);
}

export type MediaMoveDirection = -1 | 1;
interface FlowRange extends SourceRange { attachmentId?: string }

/** Source ranges without separator newlines, so swapping neighbors preserves the rest of the document. */
function documentBlocks(source: string): FlowRange[] {
  const result: FlowRange[] = [];
  let cursor=0;
  const addText=(start:number,end:number)=>{
    const chunk=source.slice(start,end);
    if (!chunk.trim()) return;
    for (const r of markdownRanges(chunk)) {
      if (r.end>r.start) result.push({start:start+r.start,end:start+r.end});
    }
  };
  for (const media of findMediaRanges(source)) {
    addText(cursor,media.start);
    const content=source.slice(media.start,media.end).replace(/(?:\r\n|\n|\r)$/,'');
    result.push({start:media.start,end:media.start+content.length,attachmentId:media.attachmentId});
    cursor=media.end;
  }
  addText(cursor,source.length);
  return result;
}

/** Swap one media block with its neighboring document block. No file or attachment mutation. */
export function moveMediaBlock(source:string, attachmentId:string, direction:MediaMoveDirection): string {
  const blocks=documentBlocks(source);
  const matches=blocks.filter(b=>b.attachmentId===attachmentId);
  // A repeated reference is ambiguous in the current selection model.
  if (matches.length!==1) return source;
  const index=blocks.indexOf(matches[0]), neighbor=blocks[index+direction];
  if (!neighbor) return source;
  const a=blocks[Math.min(index,index+direction)], b=blocks[Math.max(index,index+direction)];
  const next=source.slice(0,a.start)+source.slice(b.start,b.end)+source.slice(a.end,b.start)+source.slice(a.start,a.end)+source.slice(b.end);
  // Moving past an unclosed code fence could hide a real attachment. Refuse any
  // swap that changes the multiset of recognized references or their widths.
  const signature=(value:string)=>findMediaRanges(value).map(r=>JSON.stringify([r.attachmentId,r.widthScale])).sort().join('\n');
  return signature(next)===signature(source)?next:source;
}
