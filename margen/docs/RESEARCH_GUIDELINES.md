# Directrices de investigación para Margen

**Fecha:** 2026-12-16 · **Alcance:** síntesis operativa de `docs/research/*.md` (Apple HIG, Material 3/Android, WCAG 2.2 AA, UX espacial, suavidad RN/Expo) y de las auditorías vigentes (`DESIGN_EXCELLENCE`, `DESIGN_REVIEW`, `ACCESSIBILITY_AUDIT`, `PLATFORM_AUDIT`, `PERFORMANCE_AUDIT`, `IDENTITY_EXPLORATION`), aplicada a `margen/src`. No añade requisitos ausentes en esas fuentes y no certifica dispositivo: lo marcado **[verificar]** exige build real en iOS/Android.

**Leyenda de prioridad:** **P0** = violar la regla bloquea merge; **P1** = deuda que degrada calidad percibida; **P2** = pulido.

## 0. Resumen ejecutivo — las cinco palancas

1. **Quitar trabajo del hilo JS por frame** en lienzo, boceto y editor: `previewX/Y` y cámara en SharedValues, índice incremental en `useCanvasScene`, delta en `InlineMarkdownEditor`, pan/zoom del boceto con `transform` (`PERFORMANCE_AUDIT` §1–4, §10).
2. **Cerrar las brechas P0 de accesibilidad real**: lista de elementos del boceto, foco visible nativo, modales anclados con foco y retorno, anuncios iOS con `useAnnounce`, toasts con acción ≥10 s (`ACCESSIBILITY_AUDIT` §1–4, §6).
3. **Un solo lenguaje de movimiento y hápticas**: muelles espaciales/efectos M3 con `mass: 1`, curvas explícitas, Reduce Motion en todo, hápticas discretas con `performAndroidHapticsAsync` (material-android §1, §5).
4. **Un solo kit de componentes y tokens** en hojas, formularios y barras: elimina la sensación de «app distinta» (`DESIGN_REVIEW`).
5. **La identidad se sostiene en gestos con alternativa**: desprender ≠ mover, las lentes no mueven nada, el margen no toca el cuerpo, la IA queda al margen.

## 1. Reglas no negociables (20)

### Visual y editorial

1. **R1 · Superficies planas, tokens únicos (P0).** Prohibido introducir sombras, gradientes, cristal, blur o 3D; radios, espaciado, tipografía y colores salen solo de `src/design/tokens.ts` vía `src/design/theme.ts`. Sin literales ad hoc (`10/12/16/22`) ni `fontSize` fuera de tokens: usar `radius.card`, `canvasHint`, `caption`, `label`, `rowLabel`. Unificar cabeceras/controles en `src/components/` (`ModalHeader`, `ActionMenu`, `Checkbox`, `RadioRow`, `ChoiceChip`, `SectionLabel`, `StatTile`, `FloatingPanel`, `BusyOverlay`) y cubrirlo con un test que detecte literales en `features/`.
2. **R2 · Contraste AA y el color nunca solo (P0).** Texto ≥4.5:1 (≥3:1 grande); controles, conectores, iconos, foco y estados ≥3:1; solo `text`, `muted`, `accent`, `danger`, `success`, `onAccent` como texto. Deshabilitados con `disabledText`/`disabledIcon`, nunca `opacity: 0.45` (`CanvasOverlays.tsx`, `ExportSheet.tsx`). `divider` y `noteHairline` no son texto ni único límite de tarjetas/notas/chips; selección con borde `accent` de 2 px y marca, no solo color. Verificar con `tests/unit/design-contrast.test.ts` en claro y oscuro.
3. **R3 · Editorial y Dynamic Type (P0).** Fuentes del sistema; cuerpo 17/26, columna `layout.maxReadingColumn` (720), margen 24; la composición de 5 clases (`composeNote`: `fragment`/`prose`/`heading`/`code`/`media`) decide forma y superficie (`comp.surface` en `NoteNode.tsx`), no una tarjeta uniforme. `allowFontScaling` siempre activo en contenido; `maxFontSizeMultiplier` sin tope en lectura y ≥1.5 solo en chrome; `numberOfLines={1}` prohibido en títulos, estado de guardado y acciones (`EditorHeader.tsx`, `WritingBar.tsx`, `RelationPopover.tsx`).

### Movimiento y hápticas

4. **R4 · Física M3 espacial/efectos en Reanimated 4 (P0).** `spatial` (posición, escala, radio) puede sobrepasar con ζ≈0.9; `effects` (opacidad, color, scrim) nunca sobrepasa (ζ=1). `withSpring` siempre con `mass: 1` explícito y `damping` calculado (el default de Reanimated 4 es 900/120/4, no es token); `withTiming` siempre con `duration` + `easing: Easing.bezier(...)` (el default 300 ms `inOut(quad)` no es M3). Animar solo `transform`/`opacity`; cero `setState`/`scheduleOnRN` por frame de gesto; config de gesto estable (`useMemo`/refs) en `NoteNode.tsx` y celdas.
5. **R5 · Reduce Motion en todas las capas (P0).** `withSpring`/`withTiming` ya usan `ReduceMotion.System`; las animaciones manuales y de cámara deben leer `AccessibilityInfo.isReduceMotionEnabled()` + `reduceMotionChanged` (los cambios en vivo no re-renderizan con `useReducedMotion()`); iOS puede usar `prefersCrossFadeTransitions()`. Con Reduce Motion: sustituir zoom/desplazamiento/transición espacial por cross-fade ≤150 ms o cambio instantáneo, apretar muelles sin rebote, desactivar cámara animada, parallax, blur y overshoot; mantener el tracking directo del dedo; CSS transitions a 1 ms (nunca 0). Aplicar en `_layout.tsx`, `ModalSurface.tsx`, `CanvasOverlaysHost.tsx`, `Toast.tsx`, `useCanvasCamera.ts`, `useSketchViewport.ts`, `ImageViewer.tsx`.
6. **R6 · Hápticas discretas y semánticas (P1).** Solo en eventos con significado: selección, long-press reconocido, inicio/fin de arrastre, encaje, conexión creada, éxito/error real. Nunca en pan, zoom, tinta, scroll, tecleo ni borrado. Mapa fijo en `src/design/haptics.ts` (iOS generadores UIKit; Android `performAndroidHapticsAsync` + `AndroidHaptics`: `selection→Segment_Tick`, `impactLight→Clock_Tick`, `impactMedium→Context_Click`, `success→Confirm`, `warning/error→Reject`), con fallback legacy seguro. Respetar ajuste del sistema y `setHapticsEnabled`; nunca como única señal; no invocar desde worklet sin pasar al hilo de UI **[verificar]**.

### Lienzo espacial y conectores

7. **R7 · El espacio es memoria; el zoom es semántico (P0).** Nunca reordenar ni reencuadrar automáticamente; posiciones solo cambian por acción explícita con Undo; la cámara se guarda por espacio y abrir una nota no la mueve (`useCanvasSession.ts`, `useCanvasCamera.ts`). Mantener bandas con histéresis (`detail` ≥0.65, `compact` 0.30–0.65, `overview` <0.34; umbrales 60–70 y 30–38) e identidad estable de nodo (`stableDetailLevel`, sin remontar `NoteNode`). En `overview`, agregar en celdas de 768 u/constelaciones sin tocar posiciones; sin minimapa permanente (mapa opcional y escenas guardadas). Límite duro `MAX_RENDERED_NODES = 140` en `spatial.ts`.
8. **R8 · Manipulación directa y prevención de accidentes (P0).** Punto de agarre 1:1 (nunca recentrar); umbral 8–10 pt antes de arrastrar; acciones confirmadas en up-event y cancelables volviendo al origen (pointer cancellation); proyectar destino con velocidad + desaceleración (`withDecay` con `clamp`); rubber-banding en bordes; pan de fondo a un dedo ≠ arrastre de nota; pinch con `maxPointers(1)` no mueve notas. Todo gesto tiene alternativa visible o accionable: «Mover a…»/cruceta, «Conectar» por toque-toque u hoja, zoom +/−/«Ajustar», pad de flechas (`CanvasOverlaysHost.tsx`), `OutlineSheet`, `ConnectionsSheet`.
9. **R9 · Conectores callados y acotados (P0).** Solo hilo activo/vecindad a plena opacidad; etiquetas de arista al enfocar/seleccionar, nunca siempre; texto ≥12–13 px (no 10.5 en `EdgesLayer.tsx`). Puertos deterministas por cara (16–32 u, margen 18 u), ruta que esquiva obstáculos, presupuestos 180/300/420 con caída a geometría natural, caché 2048 (`spatial.ts`, `layout.ts`). Hit test sobre la polilínea dibujada con tolerancia de 16 px (`screenToleranceToWorld`; unificar el 20/camZ de `useCanvasGestures.ts`). SVG acotado al viewport, lotes por color/grosor, sin `non-scaling-stroke` masivo.
10. **R10 · Una modal a la vez; popover solo en ancho regular (P0).** En compact (iPhone/Slide Over) `RelationPopover` y el menú anclado pasan a hoja; nunca dos `Modal` nativos ni dos alertas simultáneas (diálogo anidado dentro de `ModalSurface` vía `dialogHost`, o cerrar y esperar `onHidden`). Destructivas al final y en rojo, con confirmación o undo; alerta solo para pérdida inesperada e irreversible; toda acción del menú contextual existe también en toolbar/hoja; cerrar la hoja antes de picker, navegación o cámara.

### Escritura y margen interactivo

11. **R11 · La escritura viva es el documento (P0).** Formato en el `TextInput` nativo activo; un comando = una edición deshacible; preservar offsets UTF-16, emojis, saltos de línea, orden de medios y round-trip Markdown. Eliminar el coste O(n) por pulsación (`useNoteDocument.ts`, `documentOperations.ts`, `InlineMarkdownEditor.tsx`: delta de selección, set de medios incremental, ancla local, comparador de bloques que ignore offsets, `writingTrigger` limitado a la ventana previa). `WritingBar.tsx`: sacar `query` de la `key`, debounce 150–200 ms con cancelación, `#` por `note_tags` con `LIMIT`, `@` por títulos/índice ligero. Ninguna animación bloquea el primer carácter; nunca fingir guardado (`EditorHeader.tsx`, `EditorBanners.tsx`).
12. **R12 · El margen no toca el cuerpo; desprender ≠ mover (P0).** Anotaciones ancladas por ordinal de bloque + cita + prefijo/sufijo (`editorFlow.ts`, `anchorRecovery.ts`): el Markdown fuente queda byte a byte intacto; si el ancla se invalida, conservar como «sin anclar» con reubicar/desprender, nunca borrar. «Desprender» (`features/editor/detachThought.ts`, `DetachActionBar.tsx`) crea una nota nueva en hueco libre (`findFreeSpot`, 48 u a la derecha) con cita + enlace `nota://` derivado en `canvasEdges`; el origen no cambia; toast «Deshacer» y ruta permanente; disponible sin arrastre desde la barra de selección y el menú.
13. **R13 · Las lentes no mueven nada (P0).** `features/lenses/lensPresentation.ts` es puro (Explorar/Preguntar/Relacionar/Recordar/Enfocar): devuelve énfasis, no filtra posiciones ni desmonta nodos; cámara, selección y orden quedan congelados. Chip persistente «Lente: … · Quitar»; control segmentado con rol, objetivos 44/48 y un solo anuncio con `useAnnounce`; lo atenuado sigue siendo legible AA y accesible; en `overview` las lentes se apagan con aviso; atrás sale primero de la lente; sin animación de entrada.

### Accesibilidad

14. **R14 · WCAG 2.2 AA como suelo, foco y anuncios como contrato (P0).** Todo overlay propio es modal para AT (`accessibilityViewIsModal` + `importantForAccessibility="no-hide-descendants"`), con foco inicial, retorno al disparador, `escape`/back/botón y fondo inerte (`ModalSurface.tsx`, `AnchoredPopover` en `CanvasOverlays.tsx`). Anuncios con `hooks/useAnnounce.ts` (iOS `announceForAccessibility`/`WithOptions`; Android `accessibilityLiveRegion="polite"`), nunca por frame, por letra ni por tick; debounce 400–600 ms en contadores; `assertive` solo en error bloqueante. Toast con acción ≥10 s o persistente, pausable con foco/presión y con alternativa permanente (lista/menú/historial). Objetivos 44 pt iOS / 48 dp Android (`tokens.ts`, `buttons.tsx`).
15. **R15 · Alternativa lineal y acciones para todo lo espacial (P0).** El lienzo no es un único foco ni queda oculto: `OutlineSheet` y `ConnectionsSheet` siempre accesibles; cada `NoteNode` es botón con etiqueta única (título, extracto, conexiones), `accessibilityState.selected` y acciones `activate`/`longpress`/personalizadas; orden de lectura determinista; nodos fuera de pantalla no enfocables; clústeres «N notas en esta región. Acercar». En boceto, `SketchElementPanel` + `SketchPrecisionPanel` permiten seleccionar, editar, duplicar y eliminar sin dibujar; `SketchStage` con rol imagen y resumen. Extender `focusRingStyle` de `components/interaction.ts` a nativo (perímetro 2 px, ≥3:1, distinto de selección) y no anidar interactivos dentro de un `Pressable accessible`.
16. **R16 · 200 %, 320 dp y ajustes del sistema (P0).** `lineHeight` escala con la fuente; no derivar tamaños de layout de `fontScale` (Android 14–16 aplican escala no lineal hasta 200 %); permitir envolver y apilar (cabecera editor <360 dp, `EditorBanners`, `ExportSheet`); hojas y formularios caben a 320 dp (`ModalSurface`, `SearchSheet`, `OutlineSheet`). Leer Bold Text, Increase Contrast, Reduce Transparency, Reduce Motion. Errores en texto + sugerencia + foco al primer inválido; estados `busy`/`disabled`/`checked`/`expanded` programáticos; copy español en tú con botones de resultado («Eliminar nota»/«Conservar nota»).

### Comportamiento nativo Android/iOS

17. **R17 · Atrás, teclado, insets y modales por plataforma (P0).** Edge-to-edge obligatorio (Android 15/16): mapa de insets por borde (`systemBars`, `displayCutout`, `systemGestures`, `ime`), nada crítico bajo barras/cutout. `Modal` siempre con `statusBarTranslucent` + `navigationBarTranslucent`, `onRequestClose`, `supportedOrientations` y `StatusBar style="light"` sobre scrim (`ModalSurface.tsx`, `ImageViewer.tsx`). Una sola política de teclado: auditar `useEditorKeyboard` + `softwareKeyboardLayoutMode: "resize"` sin doble ajuste, y `KeyboardAvoidingView` dentro de modales. Cadena de atrás: diálogo → hoja → selección → guardia sin guardar → pop → home (el lienzo ya la encadena en `CanvasScreen.tsx`; editor y boceto deben consumir antes paleta/barra/selección/panel). `usePreventRemove` solo con cambios pendientes (swipe-back iOS interactivo); no interceptar la franja de borde izquierdo.
18. **R18 · Semántica nativa de menús, hojas y pulsados (P1).** Long-press 400–500 ms con `maxDistance` ~10 pt; mantener 420 ms/10 px en `NoteNode.tsx`; háptica al reconocerse, no durante arrastre; alternativa visible `···` y acción `longpress`. Filas de `ActionMenu` ≥48 dp, destructivas al final y separadas, máximo 5–7 antes de hoja con scroll. En iOS: sheet con Cancel izquierda / Done derecha (nunca Cancel+Done+Back), swipe-down cierra y confirma cambios sin guardar con action sheet. En Android: hoja ≤50 % inicial expandible, diálogo 280–560 dp / padding 24 / máximo 2 acciones con confirmación junto al borde final, destructivo no cierra por fuera y enfoca la opción segura; ripple/state layers 0.08–0.16. No reasignar ⌘Z/⇧⌘Z/⌘B/⌘F; atajos en menús principales, no contextuales.

### Rendimiento

19. **R19 · Presupuesto de frame, hilos, SVG y listas (P0).** 16,67 ms a 60 Hz / 8,3 ms a 120 Hz para todo (JS + UI + render); medir solo en release. No leer `sharedValue.value` desde render/`useEffect`; capturar primitivos, no `theme`/`notes`. Mover cámara, arrastre y `previewX/Y` a SharedValues; resolver al soltar (`useCanvasConnections.ts`, `CanvasStage.tsx`, `EdgesLayer.tsx`); índice incremental y aristas solo de la nota cambiada (`useCanvasScene.ts`); `findFreeSpot` consulta el índice espacial en ventana (`layout.ts`). Boceto: pan/zoom con `transform` Reanimated, caché de path por trazo, borrador en rAF/lote, persistencia con debounce 300–500 ms + flush al salir, sin reconstruir todos los paths (`SketchStage.tsx`, `useSketchGestures.ts`). SVG: un `<Path>` por N puntos, cachear `d`, `strokeWidth={base/scale}` en vez de abusar de `non-scaling-stroke`, sin animar máscaras/clips/gradientes %; Skia solo si el boceto denso o las aristas no alcanzan 60 fps. Listas: FlashList v2 (sin `estimatedItemSize`, sin `key` anidado, `getItemType`, props memoizadas) o FlatList con `getItemLayout`; nada de `ScrollView` ilimitado (`OutlineSheet`, `SearchSheet`); SQLite keyset `(updated_at, id)`, FTS5 `ORDER BY rank`, APIs async, WAL, transacciones serializadas, backfills diferidos tras el primer frame (`database.ts`, `repositories/*`). Migrar gestos por pantalla completa a hooks RNGH 3, sin mezclar API legacy; `console.log` fuera de rutas calientes; evaluar `enableFreeze(true)` y React Compiler en rama aparte.
20. **R20 · IA silenciosa, local y al margen (P0).** Sin botón de chat ni interrupciones; invocación siempre del usuario. Etiqueta honesta: si el motor es heurístico, «Sugerencia local · palabras en común», no «Sugerencia de IA». Motivo factual con hasta 3 términos compartidos, sin porcentajes ni puntuaciones; Aceptar/Rechazar explícitos, anunciados y enfocables; nunca promover a relación guardada sin acción; bloqueo por revisión (`rejectionIsCurrent`) y apagado en ajustes. Lo generado es un borrador nuevo («Borrador · revisar», con fuentes) que no toca el cuerpo hasta «Usar»; remoto solo con opt-in mostrando el texto exacto. Pistas contextuales de 1–2 frases, ≤3 pasos, descartables, máximo 1/día; sin tour modal, badges, rachas ni notificaciones.

## 2. Especificación de interacción (iOS vs Android)

| Interacción | iOS / iPadOS | Android | Alternativa accesible | Reduce Motion |
|---|---|---|---|---|
| **Tap en nota** | Abre el editor; confirma al soltar; no mueve la cámara. | Igual; sin ripple en el nodo, state layer al pulsar. | Botón con `activate`/Enter; `OutlineSheet`. | Apertura directa o fundido ≤150 ms; cámara intacta. |
| **Tap en vacío** | Crea nota en hueco libre (`findFreeSpot`, gap 24 u); si hay selección/menú primero cierra; en `overview` no crea. | Igual. | «Nueva nota» en menú/hoja. | Sin animación de entrada; nota aparece en su sitio. |
| **Pulsación larga** | 420 ms y ≤10 px → menú anclado (Conectar, Seleccionar, Más…); háptica al reconocer. | 500 ms por defecto o 420 ms propio; `Long_Press`/`Context_Click`; menú contextual o hoja. | Acción `longpress` + botón `···` visible; mismo menú en `OutlineSheet`. | El menú aparece sin zoom/rebote. |
| **Arrastrar nota** | 1 dedo, umbral 8 pt, punto de agarre 1:1, háptica al iniciar/soltar; persiste al soltar y revierte si falla SQLite. | Igual; `Drag_Start`/`Gesture_End`; `averageTouches` contra temblor; clic secundario abre el mismo menú. | Modo Mover con pad de flechas (24 u) y «Mover a…». | Sin inercia ni escala; la nota sigue al dedo y encaja sin muelle. |
| **Pan / pinch** | Pan de fondo a 1 dedo; pinch anclado al foco 15–250 %, háptica de tick solo con throttle al cruzar 100 %/snaps; no pisa borde de swipe-back. | Igual; `systemGestures`/insets para no chocar con back/home; botones de zoom 48 dp. | +/−, restablecer, «Ajustar», «Localizar». | Cámara salta al valor final; sin animación de ruta; gesto directo permitido. |
| **Doble toque** | Solo atajo sobre medio ya seleccionado; no es única vía (VoiceOver consume el doble toque como activar). | Igual con TalkBack. | Un toque cuando ya está seleccionado + acción «Abrir» en la fila contextual. | Instantáneo. |
| **Selección múltiple** | Entrar por menú o long-press; tocar alterna con checkmark/borde; panel con contador y acciones masivas; atrás sale de selección. | Igual; cabecera contextual con recuento; teclado: Espacio alterna, Shift+flechas extiende, Ctrl/Cmd+A todo. | Casillas en `OutlineSheet`; acciones etiquetadas («Conectar 3 notas»). | Sin animación de aparición del panel. |
| **Desprender pensamiento** | Desde selección: «Desprender» en barra contextual o menú; nota nueva a 48 u con cita + `nota://`; toast con «Deshacer»; origen intacto. | Igual. | Acción visible sin arrastre; lector anuncia «Anotación en el margen, bloque N» y «Nota desprendida en el lienzo». | Sin vuelo/morph de la hoja; la nota aparece y el toast entra por opacidad breve o directo. |
| **Lentes** | Control segmentado de 5 opciones; un solo anuncio; chip «Lente: … · Quitar»; no mueven posiciones ni cámara. | Igual; atrás sale primero de la lente. | Grupo de opciones con rol + resumen «Lente Preguntar: 3 notas con preguntas abiertas». | Cambio visual inmediato, sin fade automático. |
| **Deshacer / rehacer** | No redefinir gestos estándar (swipe 3 dedos, shake); etiqueta precisa («Deshacer: mover nota»); varios niveles; «Localizar» ofrece volver. | Botones en cabecera; back no sustituye undo; toasts con acción ≥10 s o persistentes. | Botones con label en toolbar/menú; acción en `OutlineSheet`. | Sin animación; restaura y reencuadra si hace falta. |
| **Hápticas** | Impact/Selection/Notification de UIKit; respeta Low Power Mode y ajuste del sistema; no-op si falta Taptic Engine. | `performAndroidHapticsAsync` + `AndroidHaptics`; si falta constante, fallback legacy seguro; `VIBRATE` solo del módulo. | Nunca única señal: siempre cambio visual/texto; ajuste «Vibración al interactuar». | Reduce Motion no cambia hápticas; siguen siendo opcionales y discretas. |

## 3. Tokens de movimiento propuestos (compatibles con Reanimated 4)

Base actual en `src/design/tokens.ts`: `motion = { feedback: 120, transition: 200, slow: 280 }`. Se propone conservarlos como **escala de duración** y añadir curvas y muelles explícitos.

**Duraciones y curvas (transiciones de pantalla y fallback de muelles):**

| Token | Duración | Easing / uso |
|---|---:|---|
| `feedback` (effects fast) | 120–150 ms | tinte, ripple, fade de icono; `Easing.bezier(0.31, 0.94, 0.34, 1)` |
| `transition` (effects default) | 200 ms | scrim, opacidad de panel, toast; `Easing.bezier(0.34, 0.80, 0.34, 1)` |
| `slow` (effects slow) | 280–300 ms | fade de contenido grande; `Easing.bezier(0.34, 0.88, 0.34, 1)` |
| `spatialFast` (fallback) | 350 ms | chips, toggles, snap; Standard `Easing.bezier(0.27, 1.06, 0.18, 1)` |
| `spatialDefault` (fallback) | 500 ms | hojas, paneles, nota que se expande; misma curva |
| `spatialSlow` (fallback) | 750 ms | transición de pantalla / container transform; misma curva |
| Pantalla (`Stack` fade) | 180 ms | `_layout.tsx`; sin cambio |

Curvas legacy M3 disponibles: `standard (0.2, 0, 0, 1)`, `standard decelerate (0, 0, 0, 1)`, `standard accelerate (0.3, 0, 1, 1)`, `emphasized decelerate (0.05, 0.7, 0.1, 1)`, `emphasized accelerate (0.3, 0, 0.8, 0.15)`. Para la calma editorial de Margen, **Standard** (rebote casi nulo) encaja mejor que Expressive en lienzo y listas.

**Muelles (`withSpring`, siempre `mass: 1`):**

| Token | `stiffness` | `damping` | ζ | Uso |
|---|---:|---:|---:|---|
| `spatial.fast` | 1400 | 67.3 | 0.9 | chip, toggle, botón, snap de guía |
| `spatial.default` | 700 | 47.6 | 0.9 | hoja, panel, nota que se expande |
| `spatial.slow` | 300 | 31.2 | 0.9 | pantalla, container transform |
| `effects.fast` | 3800 | 123.3 | 1.0 | tinte de estado, fade de icono |
| `effects.default` | 1600 | 80.0 | 1.0 | scrim, opacidad de panel |
| `effects.slow` | 800 | 56.6 | 1.0 | fade de contenido grande |

Equivalentes Apple/WWDC para gestos: describir por comportamiento, no duración; damping 100 % (sin overshoot) cuando el gesto no trae impulso y ~80 % con momentum; response orientativa 0.28–0.35 s en taps/expansión de nota y 0.4–0.5 s en hojas grandes. Para arrastre con velocidad, destino por proyección (posición + velocidad + desaceleración) y rubber-banding en límites. `useAnimatedStyle` solo con primitivos capturados; no mutar shared values dentro.

**Reduce Motion:** envolver los helpers en un módulo `motion` (p. ej. `withMotionSpring`) que, si `reduceMotion` está activo, devuelva `toValue` con `duration: 0`/sin overshoot; las transiciones espaciales pasan a cross-fade `≤150 ms`; el tracking directo del gesto se conserva; el scrim nunca rebota.

## 4. Presupuestos de rendimiento y plan de medición

Los valores marcados **(propuesta)** son objetivos iniciales de ingeniería a validar en release; no son resultados medidos en dispositivo.

| Métrica | Presupuesto | Cómo se mide |
|---|---|---|
| **Frame time pan/pinch/arrastre** | p95 ≤16,7 ms (60 Hz) y ≤8,3 ms (120 Hz, ProMotion); frames perdidos <1 % con 140 nodos y ~900 aristas en Android gama media **(propuesta)** | Release/`debugOptimized`; Dev Menu → Perf Monitor (JS FPS vs UI FPS por separado); Perfetto `mqt_js`/UI/`RenderThread` con VSync; escenarios de `PERFORMANCE_AUDIT` §9 |
| **Tap → editor** | Respuesta visual ≤100 ms; apertura de nota p95 ≤250 ms; el primer carácter nunca espera a la animación; transición 120–180 ms cancelable **(propuesta)** | `performance.mark/measure` propios (`open_note_ms`, `first_char_ms`); navegación interrumpida; RN DevTools Performance/React Profiler |
| **Guardado p95** | Texto p95 ≤120 ms tras debounce del worker; boceto p95 ≤350 ms tras debounce 300–500 ms + flush al salir, incluyendo SQLite/fsync/SHA-256 **(propuesta)** | `save_ms` con cola serializada; simular error de disco; comprobar que el fallo se muestra y no se finge éxito |
| **Búsqueda p95** | Percepción p95 ≤150 ms tras debounce 150–200 ms; consulta p95 ≤60 ms en 10k notas; nunca respuestas obsoletas **(propuesta)** | `search_ms`; test de escritura rápida/borrado/cancelación; FTS5 con `ORDER BY rank LIMIT`; benchmark `queryNotes` p95 actual 0.036 ms a 10k (escritorio) |
| **Rutas / índice (CI)** | `buildCanvasRoutes` dense-300 p95 <8 ms en escritorio; `indexNotes` caliente 10k ≈4 ms. Hoy dense-300 mide 11,3–22,1 ms: **brecha abierta** | `bun test tests/unit` + `tests/benchmarks/spatial.ts` en CI; los benchmarks de escritorio no certifican 60 fps |
| **Tinta** | Sin `withSpring` en el trazo; solo `SketchLiveInkLayer` por rAF; borrador sin reconstruir paths ajenos; sin caídas de frame en Android gama media **(propuesta)** | Instrumentar `stroke_ms`/`pan_frame_ms`; grabar video 60/120 fps en boceto denso |
| **Reglas SVG** | `<Svg>` acotado al viewport con `transform`; N puntos → un `<Path>`; `strokeWidth={base/scale}` en lugar de `non-scaling-stroke` masivo; sin animar `ClipPath`/máscaras/filtros; gradientes con números exactos; caché de `d` por id + longitud + ancho + color; hit-testing de paths desactivado en SVG decorativo | Revisión de `EdgesLayer.tsx`, `SketchStage.tsx`, `canvasMatrix.ts`; perfilado en grafo denso y boceto con miles de trazos; Skia como salida si no alcanza |
| **Listas / ventanas** | Render solo de viewport + margen 320 u (lienzo) y ventana de lista virtualizada; FlashList v2 (`keyExtractor`, `getItemType`, sin `key` anidado, props memoizadas) o FlatList con `getItemLayout`; paginación keyset SQL; búsqueda/outline por páginas | Pruebas con 1k/10k/100k; medir apertura de `OutlineSheet`/`SearchSheet` y memoria RSS; límites 140 nodos / 180·300·420 rutas / caché 2048 |
| **Instrumentación** | Solo duraciones y etiquetas (`save_ms`, `open_canvas_ms`, `search_ms`); nunca texto de notas ni rutas de archivo; p50/p95/p99 por dispositivo y release | `performance.now()`/`PerformanceObserver` agregados por sesión; comparar release tras release |

## 5. Checklist de aceptación «obsesivamente bella y fluida»

**Lienzo**
- [ ] Pan/pinch/arrastre/conexión a 60/120 Hz sin jank; sin `setState` ni `scheduleOnRN` por frame; `previewX/Y` en SharedValues; rutas sin recalcular por frame.
- [ ] Tap = abrir sin mover cámara; long-press 420 ms/≤10 px abre menú con preview/objetivo resaltado; arrastre con umbral 8 px, háptica discreta y reversión si falla SQLite.
- [ ] Zoom semántico con histéresis sin remontar nodos ni parpadeo; `overview` agrega sin mover posiciones; sin minimapa permanente.
- [ ] Conectores callados, etiquetas al foco, puertos estables, obstáculos esquivados dentro de presupuesto; selección no solo por color; hit tolerance unificada.
- [ ] Lista de notas y conexiones accesibles y actualizadas; foco visible nativo; acciones del menú también en toolbar/hoja; una modal a la vez.
- [ ] Lentes: chip visible, sin movimiento, atenuado AA, un anuncio; «Desprender» accesible sin arrastre.

**Editor**
- [ ] Primer carácter sin espera; cabecera y fila contextual caben a 320 dp y 200 %; «Guardado» se anuncia y se desvanece (~1.8 s); error persistente con «Reintentar», nunca éxito falso.
- [ ] Formato en vivo inmediato (`# Viaje`, `! Reservar`, `#viaje`); comando = un paso de undo; selección, cursor y round-trip preservados.
- [ ] Tecleo sin escaneos O(n) por pulsación; bloques posteriores no se re-renderizan si su Markdown no cambia; `WritingBar` con debounce, cancelación y anuncio de resultados.
- [ ] Medios y bocetos en el flujo con orden/dimensiones persistentes, alt editable y visor con rol diálogo; doble toque no es única vía.
- [ ] Margen: anclas estables, cuerpo intacto, sin anclar conservado; «Desprender» con toast + Undo.

**Boceto**
- [ ] Primera marca inmediata al tocar/dibujar sin entrar en modo; herramienta activa visible; trazo con dedo y lápiz (presión normalizada 0–1); palm rejection/cancelación sin confirmar el trazo.
- [ ] Pan/zoom con `transform` Reanimated; tinta viva aislada por rAF; borrador/caché de paths sin reconstrucción total; persistencia con debounce 300–500 ms y flush al salir.
- [ ] Paneles de precisión con `maxWidth` de columna, campos etiquetados («Posición X/Y», longitud, ángulo) y errores en texto; lista de Elementos operativa sin dibujar.
- [ ] Barra compacta con 6 instrumentos + ajustar; secundarias plegadas; objetivos 44/48; exportación con anuncio y sin vista oculta en el árbol accesible.

**Hojas y diálogos**
- [ ] Un solo modal a la vez; en compact no hay popovers; foco inicial, fondo inerte, Escape/back/gesto cierran y devuelven foco; `dismissible:false` durante operaciones.
- [ ] iOS: Cancel izquierda / Done derecha, swipe-down, confirmación con action sheet si hay cambios; Android: hoja ≤50 % inicial, diálogo 280–560/24/2 acciones, destructivo no cierra por fuera.
- [ ] Filas ≥48 dp, ripple/state layer, sin `opacity: 0.45`, sin truncar a 200 %; radio/espaciado desde tokens; una sola anatomía compartida.
- [ ] Toast visible dentro de la hoja o esperando `onHidden`; con acción dura ≥10 s o persiste; Reduce Motion aplicado.

**Estados vacíos**
- [ ] Lienzo vacío = hoja en blanco con «Toca para escribir» discreto, búsqueda y menú; sin barra de navegación ni adornos; acción primaria clara y anunciada.
- [ ] Listas/búsqueda vacías explican y ofrecen acción; sugerencias vacías no muestran barra de lentes; sin animaciones de entrada ni robo de foco.

**Estados de error**
- [ ] Mensaje en texto junto al campo o banda persistente, con sugerencia y reintento; foco al primer inválido; se conserva lo escrito.
- [ ] Fallo de guardado revierte/avisa sin pérdida; salir con cambios sin guardar pide confirmación; borrado destructivo con etiquetas de resultado; nada se autodescarta.
- [ ] Errores anunciados en iOS y Android (`role=alert`/live + `useAnnounce`), sin spam; carga con `progressbar` y anuncio de fin.

**Modo oscuro**
- [ ] Todos los tokens AA en oscuro (`canvas #101010`, `note #1A1A1A`, `accent #80BFFF`); sin hex fijos salvo exportación PNG; contraste de conectores, bordes y scrims verificado.
- [ ] Hojas/diálogos con separación visible sobre scrim (elevación discreta o `controlBorder`); barra de estado con iconos legibles sobre scrim; capturas claro/oscuro antes/después.

**Dynamic Type 200 % / 320 dp**
- [ ] Todo texto escala (excepto glifos); sin `allowFontScaling={false}` en contenido; `numberOfLines={1}` eliminado en títulos/estado/acciones; layouts apilan en <360 dp o ≥1.5×.
- [ ] `EditorHeader`, `WritingBar`, `RelationPopover`, `CanvasOverlaysHost`, hojas, precisión del boceto y exportación sin recortes ni solapes; `lineHeight` escala; reflow a 320 dp en hojas/formularios.

**Paisaje / tablet**
- [ ] Insets izquierda/derecha con notch en todas las tarjetas y barras; `Modal` con `supportedOrientations`; rotación con hoja abierta no bloquea.
- [ ] iPad: herramientas flotantes no tapan nota activa; columnas de lectura 720 y hojas 520 centradas; teclado flotante/partido no descoloca `WritingBar`.
- [ ] Android grande: sin bloqueo de orientación; dos paneles solo con ancho y alto suficientes; estado conservado al plegar/rotar; en `sw≥600dp` verificar `resizeableActivity`/tamaño libre.

## 6. Anti-patrones prohibidos en Margen

- **Mover o reordenar notas automáticamente** («organizar todo», reflow al cambiar zoom); el espacio es memoria y solo se mueve por acción explícita con Undo.
- **Rehacer el grafo, rutas o el documento por frame**: `setState` en `onUpdate`, `scheduleOnRN` por movimiento/tecla, leer `sharedValue` en render, `setConnectDrag` por frame.
- **Animar layout** (`width/height/top/left/margin/elevation`) o reconstruir todos los `<Path>`/`d` por movimiento; `non-scaling-stroke` masivo con zoom animado; SVG sin acotar.
- **Gesto oculto como única vía**: zoom, mover, conectar, deshacer o desprender solo por pinch/arrastre/long-press; doble toque como única puerta.
- **Popover en compact**, dos `Modal` nativos apilados, dos alertas a la vez, alerta para acciones reversibles o al arrancar, «OK» en confirmaciones destructivas.
- **Hápticas continuas o por frame** (pan, zoom, tinta, tecleo, scroll), háptica en borrados o como única confirmación, `Vibrator` directo en Android.
- **Animación decorativa** (parallax, rebotes nerviosos, auto-animaciones, morph que retrasa el primer carácter, blur animado) y cualquier movimiento sin variante Reduce Motion.
- **Hojas que reinventan controles**: radios 10/16/22 ad hoc, `fontSize` fuera de tokens, checkbox/radio/chip distintos por hoja, 11 herramientas en scroll horizontal con indicador.
- **`opacity: 0.45` en texto deshabilitado**; color como único indicador de selección, tipo de relación o error; `divider`/`noteHairline` como límite único de tarjetas o conectores.
- **`maxFontSizeMultiplier` <1.5, `allowFontScaling={false}` en contenido, `numberOfLines={1}` en títulos/estado/acciones**, alturas fijas de contenedores de texto, `fontScale` multiplicando layout.
- **Anuncios spam**: «Guardando…» por tecla, posición por frame de arrastre, `assertive` en progreso normal, foco movido por un toast, truncar o caducar «Deshacer» antes de 10 s o sin alternativa permanente.
- **Ocultar acciones esenciales** (abrir, guardar, deshacer, eliminar, exportar, desprender) solo en menús contextuales o gestos; ocultar el foco tras toolbars/teclado; `focusRingStyle` solo web.
- **Editor que reescanea todo por pulsación**, `WritingBar` con `query` en la `key` y escaneo de todos los cuerpos, `ScrollView` con listas ilimitadas o `OFFSET` en SQL.
- **IA como chat principal**, sugerencias proactivas sin opt-in, con porcentajes o jerga, auto-aplicadas, sin fuentes, con etiqueta «IA» cuando el motor es heurístico; badges, rachas y notificaciones.
- **Modales propios sin semántica** (sin `accessibilityViewIsModal`, fondo enfocable, sin foco inicial/retorno), `SketchStage` como imagen muda sin lista de elementos, `NoteNode` con hijos interactivos anidados.
- **Transclusión/edición compartida sin señales** (halo, «También en N notas», aviso al borrar); si no hay contrato visible, usar solo referencia con preview.
- **Constelaciones como carpetas**, tags como organizador principal o tercer nivel antes de ~100 tarjetas: regiones sin contenedor, pertenencia múltiple y salida al mover.
- **Medir en dev/Expo Go** o declarar 60 fps/1M de notas sin evidencia de release y dispositivo gama media.

## Fuentes clave

- Apple HIG (gestos, menús contextuales, sheets, popovers, alerts, hápticas, accesibilidad, tipografía, motion): https://developer.apple.com/design/human-interface-guidelines/ · https://developer.apple.com/videos/play/wwdc2018/803/
- Material 3 motion (specs, muelles, easing/duración): https://m3.material.io/styles/motion/overview/specs · https://raw.githubusercontent.com/material-components/material-web/main/tokens/versions/latest/sass/_md-sys-motion.scss
- Android: edge-to-edge, predictive back, haptics, estilografía, adaptive: https://developer.android.com/develop/ui/views/layout/edge-to-edge · https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture · https://developer.android.com/develop/ui/views/haptics/haptic-feedback
- WCAG 2.2 Understanding (contraste, no-texto, foco, objetivos, arrastre, cancelación, mensajes): https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html · https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html · https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html · https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html · https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html · https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
- WAI-ARIA APG (diálogo modal, grid): https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ · https://www.w3.org/WAI/ARIA/apg/patterns/grid/
- Reanimated 4 (performance, worklets, accesibilidad, withSpring): https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/ · https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility/ · https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring/
- RNGH 3 (hooks, composición): https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3/ · https://docs.swmansion.com/react-native-gesture-handler/docs/composition/overview/
- React Native (performance, profiling, accesibilidad, FlatList): https://reactnative.dev/docs/performance · https://reactnative.dev/docs/profiling · https://reactnative.dev/docs/accessibility · https://reactnative.dev/docs/optimizing-flatlist-configuration
- Expo (SDK 58, SQLite, keyboard, React Compiler, image): https://expo.dev/changelog/sdk-58 · https://docs.expo.dev/versions/latest/sdk/sqlite/ · https://docs.expo.dev/guides/keyboard-handling/
- FlashList v2 y SQLite FTS5: https://shopify.github.io/flash-list/docs/v2-changes/ · https://www.sqlite.org/fts5.html
- UX espacial e IA silenciosa: https://learn.microsoft.com/en-us/previous-versions/windows/jj883708(v=win.10) · https://allume.com/memos/2020-12-infinite-canvas/ · https://help.figma.com/hc/en-us/articles/16822138920343-Use-AI-tools-in-FigJam · https://www.microsoft.com/en-us/haxtoolkit/library/ · https://calmtech.com/
