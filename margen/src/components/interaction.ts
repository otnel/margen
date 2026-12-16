import { useCallback, useState } from 'react';
import { Platform, type ViewStyle } from 'react-native';

const isWeb = Platform.OS === 'web';

/** Estado de foco para anillos visibles con teclado o web. */
export function useFocusRing() {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  return { focused, onFocus, onBlur };
}

/** Anillo de foco de 2 px; en nativo no altera el estilo. */
export function focusRingStyle(color: string, focused: boolean, offset = 2): ViewStyle | null {
  if (!focused || !isWeb) return null;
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
