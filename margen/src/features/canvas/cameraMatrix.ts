import { useAnimatedProps } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

/**
 * Matriz column-major [a, b, c, d, tx, ty] que proyecta mundo -> pantalla:
 * screen = world * z + (x, y).
 *
 * Se anima en el hilo de UI: los SVG del tamaño del viewport pueden dibujar
 * trayectorias en coordenadas de mundo y seguirlas con la cámara sin asignar
 * bitmaps proporcionales al zoom ni re-renderizar en JS en cada frame.
 */
export function useCameraMatrix(
  camX: SharedValue<number>,
  camY: SharedValue<number>,
  camZ: SharedValue<number>,
) {
  return useAnimatedProps(() => {
    'worklet';
    const z = Math.max(0.15, camZ.value);
    return { matrix: [z, 0, 0, z, camX.value, camY.value] };
  });
}
