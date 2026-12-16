import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/**
 * Altura del teclado por plataforma para la fila contextual.
 * iOS usa willShow/willChangeFrame; Android usa didShow. En iPad solo se
 * reserva altura cuando el teclado está acoplado al borde inferior: teclados
 * flotante, partido o con hardware se tratan como ocultos, igual que hace
 * KeyboardAvoidingView. La decisión de mostrar herramientas depende del foco
 * del campo, no de si hay teclado visible.
 */
export function useEditorKeyboard(insetsBottom: number, onHide?: () => void): { keyboardHeight: number; bottomInset: number } {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const onHideRef = useRef(onHide);
  onHideRef.current = onHide;

  useEffect(() => {
    const isIOS = Platform.OS === 'ios';
    const showEvent = isIOS ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = isIOS ? 'keyboardWillHide' : 'keyboardDidHide';
    const applyFrame = (end: { height?: number; screenY?: number } | undefined) => {
      const height = end?.height ?? 0;
      if (height <= 0) {
        setKeyboardHeight(0);
        return;
      }
      if (isIOS && typeof end?.screenY === 'number') {
        const screenHeight = Dimensions.get('screen').height;
        const docked = end.screenY + height >= screenHeight - 2;
        setKeyboardHeight(docked ? height : 0);
        return;
      }
      setKeyboardHeight(height);
    };
    const shown = Keyboard.addListener(showEvent, (e) => {
      applyFrame(e.endCoordinates);
    });
    const hidden = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      onHideRef.current?.();
    });
    const frame = isIOS
      ? Keyboard.addListener('keyboardWillChangeFrame', (e) => {
          applyFrame(e.endCoordinates);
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
