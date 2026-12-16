# Notas de plataforma — Margen

Checklist operativo de comportamiento iOS/Android. Lo marcado como **pendiente de verificación nativa** requiere un development build en dispositivo físico; no se ha certificado en emulador ni simulador.

## Splash y arranque

- `app.json` configura `expo-splash-screen` con `./assets/splash-icon.png` (ancho 160, `contain`) sobre `#FFFFFF` en claro y `./assets/splash-icon-dark.png` sobre `#101010` en oscuro, alineado con los tokens de canvas y la marca monocromática.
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
- **Implementado, pendiente de verificación nativa:** las pantallas de nota y boceto usan `usePreventRemove` solo cuando hay trabajo pendiente (`dirty`/guardando/exportando): una nota o boceto limpio vuelve con el gesto nativo de iOS; con cambios se vacía el guardado antes de salir y un fallo mantiene la pantalla con reintento. Verificar animación predictiva en Android 13+ y el gesto de borde en iOS en dispositivo.

## Modales y diálogos anidados

- `DialogProvider` (`src/components/Dialog.tsx`) mantiene un único `ConfirmDialog` de diálogo; si ya hay una hoja o modal activo, `dialogHost.ts` + `ModalSurface` lo renderizan **incrustado** dentro de la superficie superior (`embedded`) en lugar de abrir un segundo `Modal` nativo. En iOS, presentar dos modales simultáneos desde el mismo controlador falla; este es el caso de borrar un espacio desde su hoja, quitar una conexión desde la lista, eliminar una nota desde «Nota» o purgar un medio retirado.
- `ModalSurface` registra/desregistra cada superficie activa (`registerSurface`/`unregisterSurface`), cede elevación cuando hospeda un diálogo y su back nativo cierra primero el diálogo anidado. Las hojas que lanzan el diálogo siguen montadas hasta terminar la animación de salida (`sheetTransition.ts`).
- **Pendiente de verificación nativa:** confirmar en iOS físico que el diálogo anidado aparece sobre la hoja y que el cierre/restauración de foco es correcto; en Android verificar el apilado y el botón atrás con el diálogo abierto.

## Hápticas

- `src/design/haptics.ts` envuelve `expo-haptics` con API segura: `selection()`, `impactLight()`, `impactMedium()`, `success()`, `warning()`, `error()`; `setHapticsEnabled(bool)` permite silenciarlas.
- En web, entornos sin módulo nativo o si una llamada falla, degrada a no-op sin lanzar errores (ni promesas rechazadas).
- **Android respeta el ajuste del sistema:** en lugar de vibrar con `Vibrator` directo, usa `performAndroidHapticsAsync` con `AndroidHaptics` (`selection→Segment_Tick`, `impactLight→Clock_Tick`, `impactMedium→Context_Click`, `success→Confirm`, `warning/error→Reject`), que pasa por `View.performHapticFeedback`. Si la API o la constante no existen en la versión de Android (p. ej. `Segment_Tick` requiere Android 14), cae a los generadores clásicos. iOS usa los generadores de UIKit (`selectionAsync`, `impactAsync`, `notificationAsync`).
- Reservar vibración para acciones discretas (selección, conexión, guardado confirmado); no usar en borrados ni acciones destructivas.
- **Pendiente de verificación nativa:** respuesta del Taptic Engine en iOS, del Vibrator en Android y respeto al ajuste del sistema de feedback táctil desactivado; confirmar la caída a legacy en versiones antiguas de Android.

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

1. Development builds iOS/Android: splash claro/oscuro, iconos de marca en launcher y transición sin parpadeo.
2. Gestos atrás: swipe iOS, borde Android 13+ predictivo, botón físico y teclado visible; verificar la salida segura con `usePreventRemove` ya integrada en nota/boceto (solo se activa con cambios pendientes) y la edición sin guardar.
3. Permisos: manifiesto fusionado sin cámara/mic/almacenamiento; selector de fotos y denegación de permiso.
4. Respaldo: `adb backup`/D2D por fabricante y iCloud en iOS.
5. Hápticas en dispositivo con ajuste del sistema desactivado; comprobar mapeo `AndroidHaptics` y caída a generadores clásicos.
6. Diálogo anidado sobre hoja en iOS (borrar espacio, quitar conexión, eliminar nota/medio) y cierre de hoja antes de picker/navegación.
7. Dynamic Type 200%, VoiceOver/TalkBack (anuncios `useAnnounce`, navegador accesible de elementos del boceto) y áreas seguras en todas las orientaciones.
8. ErrorBoundary: forzar un error de render y confirmar que los datos persisten tras reintentar y reiniciar la app.

## Configuración Expo verificada (SDK 58, sin build nativo)

- `npx expo-doctor`: 20/20 comprobaciones sin avisos; `npx expo install --check`: dependencias al día (`expo` 58.1.3, `expo-haptics` 58.0.8, `expo-system-ui` 58.0.7, `expo-image-picker` 58.0.10, `expo-router` 58.1.0). `npx expo config --type public` y `--type introspect` resuelven sin errores.
- `newArchEnabled` no se declara: SDK 55+ ejecuta siempre New Architecture (la clave se ignora). `edgeToEdgeEnabled` tampoco se declara: Android 16 lo hace obligatorio y `@expo/prebuild-config` avisa si aparece.
- `expo-system-ui` no figura en `plugins`, pero el plugin por defecto del prebuild lo aplica automáticamente: el `strings.xml` introspectado contiene `expo_system_ui_user_interface_style=automatic` y el Info.plist `UIUserInterfaceStyle=Automatic`.
- Splash: `colors.xml` `#FFFFFF` y `colors-night` `#101010` (coinciden con los tokens `canvas`); en iOS el plugin genera el colorset con apariencia oscura. `expo-splash-screen` 58.0.15.
- Manifiesto fusionado introspectado: `CAMERA`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE` y `WRITE_EXTERNAL_STORAGE` con `tools:node="remove"`; quedan `INTERNET`, `VIBRATE` (expo-haptics) y `SYSTEM_ALERT_WINDOW` (plantilla base de Expo/RN para overlay de desarrollo; no es diálogo de runtime). El Info.plist solo añade `NSPhotoLibraryUsageDescription`; sin `NSCameraUsageDescription` ni `NSMicrophoneUsageDescription`.
- `predictiveBackGestureEnabled: true` → `android:enableOnBackInvokedCallback="true"`; `softwareKeyboardLayoutMode: "resize"` → `adjustResize`; `allowBackup: false` reflejado en el manifiesto; `scheme: "margen"` y `com.margen.notas` coherentes en iOS/Android; orientaciones completas en iPhone/iPad (`supportsTablet: true`).
- **Assets actualizados (2026-12-16):** `icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, `splash-icon.png`, `splash-icon-dark.png` y `favicon.png` usan ahora la marca monocromática (línea de margen azul + chevrón de tinta sobre papel `#F7F7F7`), sin gradientes ni guías de plano. `splash-icon-dark.png` cubre el modo oscuro. La iconografía de UI (`src/components/Icon.tsx`) es SVG propia de trazo 1.7 y creció con los iconos de herramientas (`measure`, `protractor`, `grid`, `template`, `duplicate`, `backlink`, `stats`, `zoom-reset`, etc.). Verificar assets en launcher real y splash nativo antes de publicar.
- **Pendiente de verificación nativa:** Info.plist real del build (el introspect usa la plantilla base con `NSAllowsArbitraryLoads: true`; confirmar ATS del proyecto generado), manifiesto final de release, icono adaptativo en el launcher real y splash claro/oscuro.
