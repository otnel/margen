import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

// Registro de superficies modales activas. Permite que DialogProvider sepa si
// hay una hoja/diálogo montado y que el diálogo de confirmación se renderice
// dentro de esa superficie en vez de abrir un segundo Modal nativo (iOS rechaza
// presentar dos modales simultáneos).

let surfaces: string[] = [];
const listeners = new Set<() => void>();
let nextSurfaceId = 0;

function emit(): void {
  for (const listener of listeners) listener();
}

export function createSurfaceId(): string {
  nextSurfaceId += 1;
  return `margen-surface-${nextSurfaceId}`;
}

export function registerSurface(id: string): void {
  if (surfaces.includes(id)) return;
  surfaces = [...surfaces, id];
  emit();
}

export function unregisterSurface(id: string): void {
  if (!surfaces.includes(id)) return;
  surfaces = surfaces.filter((surface) => surface !== id);
  emit();
}

export function subscribeSurfaces(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHasActiveSurface(): boolean {
  return useSyncExternalStore(
    subscribeSurfaces,
    () => surfaces.length > 0,
    () => false,
  );
}

export function useIsTopSurface(id: string): boolean {
  return useSyncExternalStore(
    subscribeSurfaces,
    () => surfaces.length > 0 && surfaces[surfaces.length - 1] === id,
    () => false,
  );
}

export interface DialogHostValue {
  /** Diálogo activo que la superficie modal superior debe pintar en su interior. */
  node: ReactNode | null;
  /** Cierra el diálogo activo (respeta `busy`); lo usa el back nativo de la superficie anfitriona. */
  onBack?: () => void;
}

export const DialogHostContext = createContext<DialogHostValue>({ node: null });

export function useDialogHost(): DialogHostValue {
  return useContext(DialogHostContext);
}
