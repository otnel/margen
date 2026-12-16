// Dominio puro de «Desprender pensamiento»: extrae una frase seleccionada a una
// nota nueva enlazada a su origen. El cuerpo de la nota fuente nunca se modifica.
import { noteLink } from '../../domain/knowledge';
import { deriveTitle, truncate } from '../../domain/text';

export interface DetachedThought {
  body: string;
  fragment: string;
  sourceTitle: string;
}

const DEFAULT_NOTE_WIDTH = 272;
const DETACH_GAP = 48;
const REFERENCE_PREFIX = '— Desprendido de ';

/** Normaliza saltos a LF, compacta bloques de líneas en blanco y recorta solo el exterior. */
function normalizeFragment(selectedText: string): string {
  return selectedText
    .replace(/\r\n?/g, '\n')
    .replace(/\n(?:[ \t]*\n){2,}/g, '\n\n')
    .trim();
}

/** Misma etiqueta visible que produce `noteLink`, para que el título y el enlace coincidan. */
function sourceLabel(body: string): string {
  return truncate(deriveTitle(body), 52).replace(/[[\]\x60*_]/g, '').trim() || 'Nota';
}

/**
 * Construye el cuerpo de la nota desprendida: fragmento + línea en blanco + referencia
 * en su propio párrafo. La referencia es un enlace Markdown estándar `nota://`, por lo
 * que `canvasEdges`, `noteLinks`, `remapNoteLinks` y la restauración de paquetes la
 * reconocen sin sintaxis nueva. Si el fragmento deja una valla de código sin cerrar,
 * la referencia queda dentro de ese bloque: el fragmento no se reinterpreta.
 */
export function buildDetachedThought(
  selectedText: string,
  source: { id: string; body: string },
): DetachedThought | null {
  const fragment = normalizeFragment(selectedText);
  if (!fragment) return null;
  const sourceTitle = sourceLabel(source.body);
  const reference = REFERENCE_PREFIX + noteLink(source);
  return {
    body: fragment + '\n\n' + reference,
    fragment,
    sourceTitle,
  };
}

function validWidth(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Coloca la nota desprendida a la derecha de la fuente, con 48 u de separación. */
export function detachedPlacement(
  sourcePlacement: { x: number; y: number; width?: number; height?: number },
  sourceWidth?: number,
): { x: number; y: number } {
  const baseX = finiteOrZero(sourcePlacement.x);
  const baseY = finiteOrZero(sourcePlacement.y);
  const width = validWidth(sourceWidth) ?? validWidth(sourcePlacement.width) ?? DEFAULT_NOTE_WIDTH;
  const x = baseX + width + DETACH_GAP;
  return { x: Number.isFinite(x) ? x : baseX, y: baseY };
}
