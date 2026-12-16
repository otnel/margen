import type { AttachmentDocumentState } from './types';

/** A pending legacy/imported file may still need an initial token. Once managed,
 * absence is intentional and survives refresh, restart, undo and redo. */
export function nextAttachmentDocumentState(state: AttachmentDocumentState, referenced: boolean, wasManaged: boolean): AttachmentDocumentState {
  if (referenced) return 'active';
  return state === 'pending' && !wasManaged ? 'pending' : 'detached';
}

export function pendingAttachmentTokens<T extends {id:string;documentState?:AttachmentDocumentState}>(attachments: readonly T[], known: ReadonlySet<string>): T[] {
  return attachments.filter(a => (a.documentState ?? 'pending') === 'pending' && !known.has(a.id));
}
