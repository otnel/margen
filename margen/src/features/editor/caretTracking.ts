export interface CaretSelection {
  start: number;
  end: number;
}

/**
 * Caret (UTF-16) tras un cambio de texto sin evento de selección: fin del tramo
 * insertado entre el prefijo y el sufijo comunes. Para pegar, borrar o escribir
 * una letra coincide con el cursor nativo.
 */
export function caretAfterTextChange(previous: string, next: string): CaretSelection {
  const max = Math.min(previous.length, next.length);
  let prefix = 0;
  while (prefix < max && previous.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix += 1;
  let suffix = 0;
  while (
    suffix < max - prefix &&
    previous.charCodeAt(previous.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) suffix += 1;
  const inserted = next.length - prefix - suffix;
  const at = prefix + Math.max(0, inserted);
  return { start: at, end: at };
}
