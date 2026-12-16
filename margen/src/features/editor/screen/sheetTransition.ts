/**
 * Espera breve para que una hoja/modal termine su salida antes de presentar
 * otra superficie nativa (selector de fotos/documentos, navegación o diálogo).
 * ModalSurface mantiene el Modal montado mientras dura la animación de salida;
 * en iOS presentar otro UIViewController mientras se descarta el anterior puede
 * fallar o retrasarse, y en Android la ventana del Modal también se destruye de
 * forma asíncrona.
 */
export const SHEET_DISMISS_DELAY_MS = 220;

/** Resuelve tras la salida de la hoja si había una abierta; si no, de inmediato. */
export function afterSheetClose(hadSheet: boolean): Promise<void> {
  if (!hadSheet) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, SHEET_DISMISS_DELAY_MS);
  });
}
