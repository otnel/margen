/** Closing a blank unsaved draft must never delete an already persisted note. */
export function shouldDiscardDraft(body: string, attachmentCount: number, exists: boolean): boolean {
  return !exists && !body.trim() && attachmentCount === 0;
}
