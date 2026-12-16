import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Altura del teclado por plataforma para la fila contextual.
 * iOS usa willShow/willChangeFrame; Android usa didShow. La decisión de mostrar
 * herramientas depende del foco del campo, no de si hay teclado visible.
 */
export function useEditorKeyboard(insetsBottom: number, onHide?: () => void): { keyboardHeight: number; bottomInset: number } {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const onHideRef = useRef(onHide);
  onHideRef.current = onHide;

  useEffect(() => {
    const isIOS = Platform.OS === 'ios';
    const showEvent = isIOS ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = isIOS ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hidden = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      onHideRef.current?.();
    });
    const frame = isIOS
      ? Keyboard.addListener('keyboardWillChangeFrame', (e) => {
          setKeyboardHeight(e.endCoordinates?.height ?? 0);
        })
      : null;
    return () => {
      shown.remove();
      hidden.remove();
      frame?.remove();
    };
  }, []);

  const bottomInset = keyboardHeight > 120 ? 4 : Math.max(insetsBottom, 8);
  return { keyboardHeight, bottomInset };
}
