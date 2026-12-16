import { useCallback, useState } from 'react';
import type { ViewStyle } from 'react-native';

/** Estado de foco para anillos visibles con teclado externo, Switch Control o web. */
export function useFocusRing() {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  return { focused, onFocus, onBlur };
}

/**
 * Indicador de foco visible de 2 px, fuera de la caja y sin alterar el layout.
 * Usa `outline` (soportado por React Native en web, iOS y Android): el
 * desplazamiento deja un hueco que mantiene el contraste también sobre
 * controles rellenos con el color de acento.
 */
export function focusRingStyle(color: string, focused: boolean, offset = 2): ViewStyle | null {
  if (!focused) return null;
  return { outlineStyle: 'solid', outlineWidth: 2, outlineColor: color, outlineOffset: offset };
}

/** Añade alfa a un color hexadecimal (#RGB o #RRGGBB) para ripples y capas. */
export function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return color;
  const value = match[1].length === 3
    ? match[1].split('').map((ch) => ch + ch).join('')
    : match[1];
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
