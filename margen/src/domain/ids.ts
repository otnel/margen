let counter = 0;

/** Identificador local estable y único; no requiere red ni backend. */
export function newId(prefix = 'id'): string {
  const c = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto : undefined;
  if (c?.randomUUID) {
    return `${prefix}_${c.randomUUID()}`;
  }
  counter += 1;
  const t = Date.now().toString(36);
  const r1 = Math.floor(Math.random() * 0xffffffff).toString(36);
  const r2 = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `${prefix}_${t}${counter.toString(36)}${r1}${r2}`;
}
