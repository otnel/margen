# Notas de plataforma — Margen

Checklist operativo de comportamiento iOS/Android. Lo marcado como **pendiente de verificación nativa** requiere un development build en dispositivo físico; no se ha certificado en emulador ni simulador.

## Splash y arranque

- `app.json` configura `expo-splash-screen` con `./assets/splash-icon.png` (ancho 160, `contain`) sobre `#FFFFFF` en claro y `#101010` en oscuro, alineado con los tokens de canvas.
- `SplashScreen.preventAutoHideAsync()` se llama al cargar el módulo raíz; `hideAsync()` se ejecuta siempre en el `finally` del intento de arranque (también si falla o si el componente se desmonta).
- Un solo intento de arranque idempotente en `src/app/_layout.tsx`: guard de montaje, bloqueo de intentos concurrentes y contador de intentos. Reintentar solo reabre SQLite y revalida el espacio por defecto; no borra datos.
- Transiciones de pila: `fade` de 180 ms; con Reduce Motion se desactiva la animación.

## Permisos

- Único permiso solicitado al usuario: fotos (`photosPermission` en español) para adjuntar imágenes a notas.
- Cámara y micrófono desactivados en `expo-image-picker` (`cameraPermission: false`, `microphonePermission: false`): sin cadenas de uso en iOS y bloqueados en Android.
- `android.blockedPermissions` bloquea `RECORD_AUDIO`, `CAMERA`, `READ_EXTERNAL_STORAGE` y `WRITE_EXTERNAL_STORAGE`.
- El almacenamiento de notas y adjuntos vive en el directorio privado de documentos de la app; exportar/importar usa el selector y `expo-sharing`, sin permisos amplios de almacenamiento.
- `expo-haptics` declara `VIBRATE` (permiso normal, no requiere diálogo). Es la única excepción esperada al manifiesto mínimo.
- **Pendiente de verificación nativa:** revisar manifiesto fusionado (`npx expo config --type introspect`) y diálogo de fotos en iOS 14+ / Android Photo Picker.

## Copia de seguridad

- `android.allowBackup: false` desactiva la copia automática de Android y aleja los datos de la nube; el respaldo explícito es la exportación manual de paquetes/contexto.
- Los datos locales (SQLite + archivos en documentos) no se comparten entre dispositivos salvo importación manual.
- **Pendiente de verificación nativa:** comprobar que ningún módulo reintroduce `allowBackup` o reglas de extracción, y confirmar transferencia directa entre dispositivos (D2D) por fabricante en Android 12+; en iOS revisar si la carpeta de datos entra en la copia de iCloud del dispositivo.

## Atrás y gesto predictivo

- `android.predictiveBackGestureEnabled: true`; `softwareKeyboardLayoutMode: "resize"` para que el teclado redimensione el editor.
- Se eliminó `gestureEnabled: false` de `nota/[id]` y `boceto/[id]`: el swipe-back nativo de iOS y el gesto atrás de Android quedan habilitados.
- El botón/gesto físico de Android se maneja con `useHardwareBack(handler, enabled)` (`src/hooks/useHardwareBack.ts`): solo Android, consciente del foco (`useFocusEffect`), el handler devuelve `true` si consume el evento.
- **Pendiente de verificación nativa:** las pantallas de nota y boceto aún deben migrar a `usePreventRemove` (u equivalente) para esperar el guardado durable antes de salir por swipe/gesto; hasta entonces el gesto nativo puede salir sin pasar por el guardado actual. Verificar animación predictiva en Android 13+ y el gesto de borde en iOS.

## Hápticas

- `src/design/haptics.ts` envuelve `expo-haptics` con API segura: `selection()`, `impactLight()`, `impactMedium()`, `success()`, `warning()`, `error()`; `setHapticsEnabled(bool)` permite silenciarlas.
- En web, entornos sin módulo nativo o si una llamada falla, degrada a no-op sin lanzar errores (ni promesas rechazadas).
- Reservar vibración para acciones discretas (selección, conexión, guardado confirmado); no usar en borrados ni acciones destructivas.
- **Pendiente de verificación nativa:** respuesta del Taptic Engine en iOS, del Vibrator en Android y respeto al ajuste del sistema de feedback táctil.

## Dynamic Type y accesibilidad de texto

- Los `Text` usan escalado del sistema (sin `allowFontScaling={false}`) con las tipografías de tokens; las superficies de error usan `ScrollView` para no cortar con tamaño ampliado.
- **Pendiente de verificación nativa:** iOS Tamaño de texto hasta accesibilidad máxima y Android `fontScale` 200%; revisar barra del editor, hojas, menús y esta pantalla de recuperación. Objetivos táctiles: 44 pt iOS / 48 dp Android.

## Áreas seguras y orientación

- `GestureHandlerRootView` + `SafeAreaProvider` en la raíz; las pantallas consumen `useSafeAreaInsets`; `StatusBar` sigue el esquema claro/oscuro del tema.
- `ErrorRecoverySurface` evita depender de proveedores del layout raíz (p. ej. safe-area) para poder renderizar si el shell falla; usa padding amplio y contenido desplazable.
- `orientation: "default"`; `supportsTablet: true` en iOS.
- **Pendiente de verificación nativa:** notch/Dynamic Island, barra de gestos, tablet, rotación horizontal y teclado visible en nota/boceto.

## Recuperación de errores

- `ErrorBoundary` genérico en `src/components/ErrorBoundary.tsx` captura errores de render; muestra "Algo salió mal" y "Reintentar".
- El reintento limpia el error de render (y remonta el árbol con nueva `key`) sin tocar SQLite ni archivos; `onReset` opcional nunca debe borrar datos.
- `src/app/_layout.tsx` exporta `ErrorBoundary` (convención de Expo Router) reutilizando la misma superficie con `retry`.
- Error de arranque: superficie "No se pudo abrir Margen" con detalle y "Reintentar" sobre el intento idempotente.

## Pendiente de verificación nativa (resumen)

1. Development builds iOS/Android: splash claro/oscuro y transición sin parpadeo.
2. Gestos atrás: swipe iOS, borde Android 13+ predictivo, botón físico y teclado visible; integrar `usePreventRemove` en nota/boceto y probar edición sin guardar.
3. Permisos: manifiesto fusionado sin cámara/mic/almacenamiento; selector de fotos y denegación de permiso.
4. Respaldo: `adb backup`/D2D por fabricante y iCloud en iOS.
5. Hápticas en dispositivo con ajuste del sistema desactivado.
6. Dynamic Type 200%, VoiceOver/TalkBack y áreas seguras en todas las orientaciones.
7. ErrorBoundary: forzar un error de render y confirmar que los datos persisten tras reintentar y reiniciar la app.
