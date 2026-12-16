# Suavidad y rendimiento en React Native / Expo — Margen

Research verificado contra documentación oficial (diciembre 2026). Stack observado en `package.json`: Expo `~58.1.3` (Expo SDK 58), RN `0.88.2`, React `19.3.0`, Reanimated `4.7.1`, Worklets `0.13.0`, RNGH `~3.3.0`, `react-native-screens ~4.31.0`, `react-native-svg 15.16.0`, `expo-sqlite ~58.0.19`, `expo-image ~58.0.19`, `expo-file-system ~58.0.18`, `expo-router ~58.1.0`, tests con `bun test`.

Marco mental: cada frame a 60 Hz son **16,67 ms** para todo el trabajo (JS + UI + render); a 120 Hz son **~8,3 ms**. Si el hilo JS se bloquea, el frame se pierde aunque el scroll nativo siga (el `ScrollView` nativo y las transiciones native-stack corren en el hilo de UI). Medir siempre en **release** (dev añade comprobaciones y es mucho más lento) ([RN Performance](https://reactnative.dev/docs/performance), [RN Profiling](https://reactnative.dev/docs/profiling)).

## 1. Presupuesto de frame y jank

### Reglas de hilo de UI y worklets (Reanimated 4)
- Un worklet (`'worklet'`) se serializa y corre en el runtime de UI. Los callbacks de `useAnimatedStyle`, `useAnimatedProps`, `useAnimatedScrollHandler`, `useAnimatedReaction` y los gestos de RNGH se workletizan solos ([Worklets](https://docs.swmansion.com/react-native-reanimated/docs/guides/worklets/)).
- **No leer `sharedValue.value` desde el hilo JS** (render, `useEffect`, handlers JS): bloquea el JS hasta que el hilo UI responde. Leer dentro de `useAnimatedStyle`/`useDerivedValue` sí es correcto ([Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/)).
- `useAnimatedStyle` se ejecuta primero en JS y luego en UI; nunca mutar shared values dentro de él.
- Capturar solo lo necesario: `theme.color` dentro de un worklet captura **todo `theme`**. Extraer `const c = theme.color` antes del worklet.
- `scheduleOnRN` (sucesor de `runOnJS`) cruza el puente y es caro por frame: Úsalo solo al **terminar** un gesto (persistir posición, abrir nota, cerrar menú), nunca en `onUpdate`/`onChange` para `setState` por movimiento. La función pasada debe definirse en scope JS (cuerpo del componente/global), no crearse dentro del worklet ([Worklets](https://docs.swmansion.com/react-native-reanimated/docs/guides/worklets/)).
- `scheduleOnUI` para lanzar trabajo puntual al runtime UI sin re-render.

```tsx
// SÍ — pan/pinch/arrastre 100% en UI; JS solo al soltar
const camX = useSharedValue(0);
const pan = usePanGesture({
  onUpdate: (e) => { 'worklet'; camX.value += e.changeX; },
  onDeactivate: () => { 'worklet'; scheduleOnRN(persistCamera, camX.value); },
});

// NO — setState por evento de gesto (re-render JS + reconciliación por frame)
onUpdate: (e) => { 'worklet'; scheduleOnRN(setCamera, e.translationX); }
```

- No crear estado JS derivado por frame: un `setState` por movimiento reconstruye escenas, rutas y listas (`useCanvasGestures`, `useCanvasConnections`, `useSketchGestures` hoy lo hacen con `setConnectDrag`/`applyView`/`applyLiveDoc`). Mover a SharedValues y resolver al soltar.
- Evitar puentes por frame: snapshot de cámara cuantizado (ya existe en `useCanvasCamera`), `previewX/Y` compartidos para el handle de conexión, `transform` Reanimated para pan/zoom de boceto.
- Límite práctico de animaciones simultáneas: **~100 componentes en Android gama baja, ~500 en iOS**; escenas más densas → un solo canvas (Skia/`react-native-svg` acotado) en lugar de N vistas ([Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/)).
- Flags de rendimiento Reanimated 4 en New Architecture (evaluar en release, no activar a ciegas): `DISABLE_COMMIT_PAUSING_MECHANISM` + flag RN `preventShadowTreeCommitExhaustion` si hay jitter con `useAnimatedScrollHandler`; `USE_COMMIT_HOOK_ONLY_FOR_REACT_COMMITS` con muchas animaciones al hacer scroll; `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`/`IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` con muchas animaciones simultáneas (cambian la detección táctil de vistas con transform animado: usar `Pressable` de RNGH). `enableCppPropsIteratorSetter` requiere compilar RN desde fuente ([Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/)).

### Re-renders del editor y React Compiler
- En `InlineMarkdownEditor`, cada tecla hoy dispara varios O(n) y re-renderiza todos los bloques posteriores. Regla: el valor de `TextInput` vive controlado, pero el trabajo derivado debe ser **incremental/local** (delta de selección, memoizar bloques por contenido markdown no por offsets absolutos, `@`/`#` con debounce 150–200 ms y `LIMIT` SQL).
- Memoizar `FlowTextBlock` con comparador que ignore `start/end` (ref con rango vigente) y `React.memo` en filas de listas.
- React Compiler es opt-in en Expo SDK 58: `app.config` → `experiments.reactCompiler: true`; desde SDK 54 Babel se configura solo; `eslint-config-expo` (SDK 55+) trae las reglas; permite retirar `useMemo/useCallback/React.memo` y `'use no memo'` excluye un archivo. Solo compila código de app (no `node_modules`) y no clases ([Expo React Compiler](https://docs.expo.dev/guides/react-compiler/)). Hasta activarlo, memoizar a mano (`memo`, `useCallback` estables, `useMemo` de objetos pasados a `GestureDetector`/`FlashList`).
- `console.log` es un cuello de botella real del hilo JS en bundling: eliminar con la transformación de Babel o no dejar logs en rutas calientes ([RN Performance](https://reactnative.dev/docs/performance)).
- `InteractionManager` fue **eliminado** en SDK 58: usar `requestIdleCallback`/`setTimeout` para diferir trabajo no urgente ([Expo SDK 58](https://expo.dev/changelog/sdk-58)).

## 2. Gestos (RNGH 3)

- RNGH 3 trae API de hooks: `usePanGesture`, `usePinchGesture`, `useTapGesture`, `useLongPressGesture`, `useRotationGesture`, `useNativeGesture`, `useManualGesture`; callbacks `onBegin/onActivate/onUpdate/onDeactivate/onFinalize`, `onTouchesCancel`, evento con `canceled` (invertido respecto a `success`). Todos los parámetros aceptan `number | SharedValue<number>` y se actualizan sin re-render ([Upgrading to 3](https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3/)).
- Margen aún usa la API legacy `Gesture.Pan()`/`Gesture.Tap()` en `useCanvasGestures.ts` y `useSketchGestures.ts`. Funciona, pero **no se pueden establecer relaciones entre API hook y API legacy**; migrar por pantalla completa, no mezclar. `Touchable` es el reemplazo recomendado de `TouchableOpacity`/`BaseButton` (deprecados).
- Composición en el mismo componente: `useCompetingGestures` (solo uno activo; equivale a `Race`), `useSimultaneousGestures` (pan+pinch+rotación), `useExclusiveGestures` (prioridad por orden: doble tap antes que tap simple). Relaciones entre componentes: `simultaneousWith`, `requireToFail`, `block`; en componentes envueltos (`ScrollView`) se pasan objetos gesto directamente, sin `withRef` ([Composition](https://docs.swmansion.com/react-native-gesture-handler/docs/composition/overview/)).
- `GestureDetector` ahora es una host view: puede romper la jerarquía de SVG y cancelar gestos si se desmonta/reordena. Para SVG o vistas reordenadas usar `InterceptingGestureDetector` + `VirtualGestureDetector` (descendiente de aquel) ([Upgrading to 3](https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3/)). Relevante para el boceto y handles de conexión.
- Tuning de pan: `minDistance` para arrastres (p. ej. 8–12 pt en nodos, 20+ en gestos que conviven con tap), `activeOffsetX/Y` + `failOffsetX/Y` para separar pan horizontal/vertical sin bloquear scroll; `averageTouches` (Android) suaviza temblor; `minVelocity`/`minVelocityX/Y` para fling; `activateAfterLongPress` para reordenar. `translationX/Y` se reinician en cada gesto: guardar offset en `onBegin` o usar `changeX/changeY` ([usePanGesture](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture/)).
- Pinch: `scale` arranca en 1, `scaleChange` es delta multiplicativo, `focalX/focalY` **solo** en `onActivate`/`onUpdate` (no en `onBegin`); combinar con pan vía `useSimultaneousGestures` ([usePinchGesture](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pinch-gesture/)).
- Tap/long-press: `useTapGesture({ maxDuration: 500, maxDelay: 200, numberOfTaps, maxDistance })`; `useLongPressGesture({ minDuration: 500, maxDistance: 10 })` y `event.duration` al desactivar. Para menú contextual del lienzo mantener 400–500 ms y `maxDistance` ~10 para no competir con pan ([useTapGesture](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-tap-gesture/), [useLongPressGesture](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-long-press-gesture/)).
- Gesto con `ScrollView`: el pan del lienzo y el scroll de hojas/editor no deben compartir detector; dentro de hojas, `keyboardShouldPersistTaps="handled"` (el default `'never'` **se come el primer tap** sobre un hijo cuando el teclado está abierto) y `keyboardDismissMode="on-drag"`/`"interactive"` (iOS). RNGH 3 `Pressable`/`NativeDetector` ya participan del responder para `handled` ([ScrollView](https://reactnative.dev/docs/scrollview)).
- Cuidado con `pointerEvents="none"` en capas decorativas de SVG/overlays y con `hitSlop` en nodos pequeños: el hit-testing de paths SVG es costoso; desactivar props táctiles en SVG no interactivo.
- Crear objetos gesto con `useMemo`/config estable (o dejar que React Compiler lo haga): recrearlos en cada render reengancha detectores, crítico en celdas de lista. En `NoteNode` el gesto se recrea cuando cambian callbacks (`connectMode`): pasar por ref/SharedValue y mantener config estable.

## 3. Listas y datos grandes

- **FlashList v2** está soportado en Expo (`npx expo install @shopify/flash-list`), solo New Architecture (Margen ya la usa). En v2: `estimatedItemSize`/`estimatedListSize` ya **no se usan**; el reciclaje está siempre activo (`maxItemsInRecyclePool` opcional); `maintainVisibleContentPosition` está por defecto; usar `getItemType` para pools separados y `keyExtractor` siempre. **No poner `key` dentro de items anidados** (rompe el reciclaje; usar `useMappingHelper` si se mapea un array). v2 espera props memoizadas; perfilar solo en release ([FlashList v2](https://shopify.github.io/flash-list/docs/v2-changes/), [Performance](https://shopify.github.io/flash-list/docs/fundamentals/performance/)).
- **FlatList** si se prefiere lo nativo/cero dependencias: `getItemLayout` con altura fija (outline/búsqueda con filas de altura constante), `keyExtractor` estable, `renderItem` con `useCallback`, filas `memo`, `initialNumToRender` = viewport, `windowSize` 21 por defecto, `maxToRenderPerBatch` 10, `updateCellsBatchingPeriod` 50 ms, `removeClippedSubviews` (default true en Android, ojo con contenido faltante si hay transforms/absolute) ([Optimizing FlatList](https://reactnative.dev/docs/optimizing-flatlist-configuration)).
- Nada de `ScrollView` con listas ilimitadas: `OutlineSheet`, `SearchSheet` y el listado de notas/aristas acumulan filas sin paginar; pasar a FlashList/FlatList o paginar por cursor. No anidar listas virtualizadas del mismo eje.
- **SQLite paginación keyset**: `WHERE (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?` en lugar de `OFFSET` (que recorre y descarta filas). Cargar «Mostrar más» con el cursor devuelto.
- Búsqueda/paginación inicial ligera: para `@` títulos con consulta ligera o índice en memoria; para `#` usar `note_tags` indexado con `LIMIT`; debounce + cancelación por id de petición; no escanear todos los cuerpos por letra (`WritingBar`).
- FTS5 (verificado en SQLite): usar `ORDER BY rank` (ruta optimizada con `LIMIT`) en vez de `ORDER BY bm25(ft)`; `prefix='2 3'` si se consultan prefijos `abc*`; tablas external-content con `content_rowid` = INTEGER PRIMARY KEY y triggers/`rebuild`; `optimize` o `merge` incremental si se acumulan muchos b-trees; `automerge` bajo acelera lecturas y frena escrituras; `detail=column/none` reduce tamaño pero quita frases/NEAR ([SQLite FTS5](https://www.sqlite.org/fts5.html)). Para español, `unicode61 remove_diacritics 2` (o 0 si se quiere distinguir tildes); trigram solo si se necesita substring <3 caracteres.
- Batching: insertar/actualizar FTS y etiquetas en una sola transacción/lote en `saveNote`; evitar `ROW_NUMBER()` sobre `attachments` de todo el workspace en cada consulta.

## 4. SVG y Skia en RN

- `react-native-svg` crea una vista nativa por elemento: cientos de `<Path>`/`<Circle>`/`<Line>` son caros de montar y re-renderizar. Acotar el `<Svg>` al viewport y **transformar el contenido** (o envolver en una vista Reanimated con `transform`), no agrandar el SVG al tamaño del mundo ([issue #1319](https://github.com/react-native-svg/react-native-svg/issues/1319)).
- Unir paths: N puntos → un `<Path d="...">`; N líneas → un solo path. Preferir `<Path>`/`<Polyline>` a muchos `<Line>`/`<Circle>`.
- `vectorEffect="non-scaling-stroke"` en muchas rutas es caro: en Android asigna `new Path()` y transforma por cada dibujo de cada elemento; con zoom animado se multiplica. Si la escala es conocida/estática, usar `strokeWidth={base / scale}`; en el boceto, si la cámara se anima con Reanimated, pasar el ancho de trazo escalado (o pre-escalar datos) en vez de abusar de `non-scaling-stroke` ([issue #885](https://github.com/software-mansion/react-native-svg/issues/885), [RenderableView.java](https://github.com/react-native-community/react-native-svg/blob/master/android/src/main/java/com/horcrux/svg/RenderableView.java)).
- Evitar animar `ClipPath`/máscaras/filtros para scroll o zoom: fuerzan capas offscreen. No usar porcentajes en `LinearGradient` (los docs recomiendan números exactos por rendimiento) ([USAGE.md](https://github.com/software-mansion/react-native-svg/blob/main/USAGE.md)).
- No reconstruir strings `d` por frame ni por cambio no relacionado: cachear ruta por `id` + `points.length` + `width` + `color` (ya existe `STROKE_PATH_CACHE_LIMIT` en `SketchStage`) y no reconstruir todos los trazos en cada movimiento del borrador; borrador en rAF/lote.
- `<Path>` viva: mantener una sola capa `SketchLiveInkLayer` que se re-renderiza por rAF (patrón actual correcto); el resto del SVG debe estar memoizado y no re-renderizarse durante la tinta.
- **¿Cuándo Skia?** Cuando la escena es densa/animada y el coste dominante son vistas o paths recomputados por frame: canvas/pizarra con miles de trazos, partículas, gráficos animados. En Skia: modo retenido por defecto (Reanimated anima propiedades sin FFI por frame), un `<Canvas>` por superficie, `<Picture>` grabado en `useDerivedValue` si cambia la lista de comandos, no asignar `Paint/Path/Color` por frame (hoist), parar el frame loop cuando nada se mueve, y evitar muchos canvas pequeños ([Skia Rendering Modes](https://wcandillon.github.io/react-native-skia/docs/canvas/rendering-modes/), [Pictures](https://wcandillon.github.io/react-native-skia/docs/shapes/pictures/)). Para Margen: SVG acotado + Reanimated transform es suficiente para boceto normal; Skia es la salida si el boceto denso o el grafo de aristas no alcanza 60 fps en Android gama media.

## 5. Animaciones (Reanimated 4)

- Animar solo propiedades no-layout: `transform` (`translateX/Y`, `scale`), `opacity`, `backgroundColor`; evitar `top/left/width/height/margin/padding` (relayout por frame). Estilos estáticos en `StyleSheet.create` y solo lo dinámico en `useAnimatedStyle` ([Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/)).
- `withSpring`/`withTiming` para microinteracciones (~120–220 ms; spring sin rebote excesivo para no transmitir nerviosismo). `withDecay` para inercia de cámara/lista con `clamp`.
- Layout/entering/exiting: usarlos para montaje/desmontaje de overlays y filas, pero no para gestos continuos. Un `layout` animation por cambio de estado de muchas filas a la vez provoca thrash; preferir opacidad/transform en hojas y popovers. En FlashList v2, `prepareForLayoutAnimationRender()` desactiva reciclaje un frame para permitir layout animations ([v2 changes](https://shopify.github.io/flash-list/docs/v2-changes/)).
- **Reduce motion**: `withSpring`/`withTiming` aceptan `reduceMotion` (`ReduceMotion.System` por defecto): con reduced motion devuelven `toValue` inmediatamente; `withDelay` arranca ya; `withRepeat` no inicia bucles. `useReducedMotion()` es síncrono pero es una foto del arranque (no re-renderiza si cambia el ajuste del sistema) ([withSpring](https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring/), [Accessibility](https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility/), [useReducedMotion](https://docs.swmansion.com/react-native-reanimated/docs/device/useReducedMotion/)). Marginal ya lo usa en `_layout.tsx` para `animation: 'none'`; extenderlo a transiciones de sheet/menús y a la cámara (animaciones de resorte → duración 1 ms o sin animación). Para CSS transitions de Reanimated 4 no hay `reduceMotion` automático: acortar a `1` ms (nunca `0`, que las descarta).
- Transiciones de pantalla: `expo-router`/native-stack corren en UI thread; `Stack` fade 180 ms está bien. Suspender pantallas inactivas: `enableFreeze(true)` de `react-native-screens` (no viene por defecto) congela re-renders de pantallas en blur preservando estado; verificar que cámara/boceto no hagan trabajo en segundo plano ([screens](https://github.com/software-mansion/react-native-screens)).
- `useFrameCallback` con callback memoizado; `useAnimatedReaction` ligera (el `dragId` en ≤140 `NoteNode` es aceptable pero vigilar).
- 120 fps en iOS: `CADisableMinimumFrameDurationOnPhone=true` en `Info.plist` (ya por defecto en plantilla RN 0.82+) ([Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/)).

## 6. Arranque, almacenamiento e imágenes

- **Splash**: `SplashScreen.preventAutoHideAsync()` en scope de módulo sin await (Marginal ya lo hace en `_layout.tsx`); ocultar solo cuando el contenido esté listo, no antes para evitar flash en blanco; probar en release ([expo-splash-screen](https://docs.expo.dev/versions/latest/sdk/splash-screen/)). El arranque actual hace `initDatabase` + `ensureAppDirs` + `ensureDefaultWorkspace` antes de mostrar UI: mantener `initDatabase` mínimo y diferir backfills/verificaciones FTS a después del primer frame (`requestIdleCallback`/tarea diferida), con marcador `user_version`.
- **SQLite (expo-sqlite)**: usar APIs async (`runAsync`, `getAllAsync`, `getEachAsync`); las sync bloquean el hilo JS. `PRAGMA journal_mode = WAL` (persistente): lectores y escritores no se bloquean, pero **solo un escritor a la vez** y los checkpoints pueden alargar un commit; `synchronous=NORMAL` reduce fsync pero pierde durabilidad ante corte de energía; vigilar crecimiento del WAL si hay lectores largos (`journal_size_limit`). `withTransactionAsync` **no es exclusiva** (otras queries se cuelan); `withExclusiveTransactionAsync` abre conexión nueva (pierde `PRAGMA foreign_keys`); `withTransactionSync` bloquea el JS. Preparar statements (`prepareAsync`) y finalizar en `finally`; `interruptSync()` (nuevo en SDK 58) para cancelar operaciones largas ([expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [SQLite WAL](https://www.sqlite.org/wal.html)). Lecturas de bocetos con conexión de lectura, no con la cola de escritura.
- **Escrituras en caliente**: guardar texto con debounce + cola serializada (ya existe worker en el editor); persistencia de boceto con debounce 300–500 ms y flush al salir (hoy cada trazo encola JSON + SHA-256 + transacción); alturas de nodo ya batcheadas por rAF. Serializar/hashear fuera del hilo JS si el coste crece.
- **File IO**: en SDK 58 `File.write()` pasa a ser **async** (usar `writeSync()` solo si se acepta el bloqueo); export/zip (`fflate` `zipSync`) y SHA-256 corren en JS: para espacios medianos/grandes usar streaming o worker; al menos progreso granular y no bloquear la transición de salida ([Expo SDK 58](https://expo.dev/changelog/sdk-58)).
- **expo-image**: `cachePolicy` default `'disk'`; usar `'memory-disk'` para miniaturas de bocetos/adjuntos; `recyclingKey` en celdas de FlashList; `transition={{ skipOnCacheHit: 'memory' }}` (nuevo SDK 58) para no repetir transiciones; `priority`, `prefetch`, y `maxWidth/maxHeight` en `useImage`/`loadAsync` para no decodificar originales enormes; `Image.configureCache({ maxDiskSize })` en iOS ([expo-image](https://docs.expo.dev/versions/latest/sdk/image/)).
- **Expo Router**: el core de navegación de SDK 58 es más determinista (difiere dispatch tras commit) y hay `PerformanceObserver` experimental; usar transiciones nativas y evitar trabajo pesado en el primer render de la pantalla destino (cargar datos tras montar o con loader nativo) ([Expo SDK 58](https://expo.dev/changelog/sdk-58)).

## 7. Plan de medición

1. **Release builds siempre**: Android `debugOptimized` (RN 0.82+) o release; iOS Release. R8 ya viene activo en Android release en SDK 58.
2. **Dev Menu → Show Perf Monitor**: vigilar JS FPS y UI FPS por separado. Si JS FPS cae y UI FPS se mantiene → trabajo JS/React; si ambos caen → UI/GPU.
3. **React Native DevTools**: panel Performance (trace JS + React Performance tracks + User Timings), React Profiler (render/commit), Memory (heap snapshots). RN 0.88 añade screenshots de rendimiento y WebSocket inspection; usar `performance.mark`/`measure`/`PerformanceObserver` para tramos propios ([RN DevTools](https://reactnative.dev/docs/react-native-devtools), [RN 0.88](https://reactnative.dev/blog/2026/10/19/react-native-0.88)).
4. **Android Perfetto**: capturar system trace (Android Studio Profiler → System Activities), abrir en Perfetto, activar VSync (16,67 ms), inspeccionar `mqt_js` (JS), UI thread (`Choreographer`/measure/layout/draw), RenderThread (`DrawFrame`). La guía de RN describe exactamente estos hilos ([RN Profiling](https://reactnative.dev/docs/profiling)).
5. **Instrumentación p95 propia sin contenido**: medidor ligero que registre solo duraciones y etiquetas (p. ej. `stroke_ms`, `pan_frame_ms`, `save_ms`, `open_canvas_ms`, `search_ms`) con `performance.now()`/`global.PerformanceObserver`; nunca loguear texto de notas ni rutas de archivo. Agregar p50/p95/p99 por sesión y por dispositivo, y comparar release tras release.
6. **Benchmarks puros en Bun**: mantener `bun test tests/unit` y `tests/benchmarks/*` (ya existe `spatial.ts`) para `indexNotes`, `buildCanvasRoutes`, `queryNotes`, `groupNotes`, `noteLinks`, `buildFlow`, `composeNote`; presupuestos en CI (p. ej. `buildCanvasRoutes` dense-300 < 8 ms p95 en escritorio) para detectar regresiones antes del dispositivo.
7. **Escenarios objetivo**: pan/pinch/arrastre con 140 nodos y ~900 aristas; tecleo en nota de 5k–50k chars; `@`/`#` con 1k–10k notas; apertura de lienzo/búsqueda/outline; tinta/borrador en boceto denso; guardado p95 (texto/boceto) con fsync; arranque frío y caliente.

## 8. Checklist accionable priorizada para Margen

**P0 — jank evidente en interacción**
- [ ] `useCanvasConnections`/`CanvasStage`: quitar `setConnectDrag` por movimiento; SharedValues `previewX/previewY` al handle y a `EdgesLayer`; resolver destino al soltar. No recalcular `routes` ni `priorityEdgeIds` por frame.
- [ ] `useSketchGestures`/`SketchStage`/`useSketchViewport`: pan/pinch/mano con `transform` Reanimated (sin `setState` por evento); borrador por rAF/lote; no reconstruir todos los paths por movimiento (caché por trazo, reconstruir solo afectados).
- [ ] `useCanvasGestures`/`useCanvasScene`: mover/medir altura no debe reindexar todo el corpus (`indexNotes`, `canvasEdges`, `allocateConnectorPorts`, `routeRevision`): índice incremental, aristas solo de la nota cambiada, `setNotes` batcheado por rAF.
- [ ] `WritingBar`/`commands.ts`: sacar `query` de la `key`; debounce 150–200 ms con cancelación; `#` por `note_tags` con `LIMIT`; `@` por títulos/índice ligero.
- [ ] Editor: eliminar escaneos O(n) por pulsación (delta de selección, anclas locales, set de medios incremental, trigger limitado a ventana previa); comparador de bloques que ignore offsets.

**P1 — coste de apertura y memoria**
- [ ] `OutlineSheet`/`SearchSheet`: virtualizar (FlashList/FlatList) o paginar por cursor SQL; no derivar resúmenes de todo el espacio al abrir.
- [ ] `findFreeSpot`: consultar índice espacial en ventana, no recorrer y componer todas las notas.
- [ ] `ExportSheet`/`packService`: contadores incrementales, SQL por IDs, mapas por id en import; no recalcular `estimateTokens` de todo en cada tap; evaluar worker/streaming.
- [ ] Arranque: diferir `verifyAndBackfillFts`/backfill de etiquetas con marcador `user_version`; lecturas de bocetos por conexión de lectura; insertar FTS/etiquetas en lote; revisar `ROW_NUMBER()` en `attachments`.
- [ ] `openConnect`: cargar nota + vecindad/títulos, no el grafo completo.

**P2 — pulido y deuda**
- [ ] Migrar gestos de lienzo y boceto de API legacy `Gesture.*` a hooks RNGH 3 por pantalla (sin mezclar); `usePanGesture({ minDistance })`, `useTapGesture`/`useLongPressGesture` con `maxDistance`, `useSimultaneousGestures(pan, pinch)`.
- [ ] Persistencia de boceto con debounce 300–500 ms + flush al salir; extraer SHA-256/zip fuera del hilo JS si crece el espacio.
- [ ] Revisar `non-scaling-stroke` en trazos y guías; pre-escalar `strokeWidth` o datos; unir paths decorativos.
- [ ] `enableFreeze(true)` de react-native-screens si no rompe cámara/boceto; comprobar trabajo en background al volver a una pantalla.
- [ ] Evaluar React Compiler (`experiments.reactCompiler`) en rama aparte con healthcheck y medir bundle/arranque; mientras tanto memoizar props de gestos/filas/FlashList.
- [ ] `expo-image` en adjuntos/miniaturas: `cachePolicy="memory-disk"`, `recyclingKey`, `skipOnCacheHit: 'memory'`, tamaños limitados.

## 9. Pitfalls frecuentes (evitar)

- **`runOnJS`/`scheduleOnRN` por frame o por tecla** → saltos entre runtimes; mover el estado a SharedValue y sincronizar al final.
- **Leer `sv.value` en render/`useEffect`** → bloquea el hilo JS esperando al UI.
- **`useAnimatedStyle` mutando shared values o capturando objetos grandes** (`theme`, `doc`, `notes`) → trabajo extra por frame; extraer primitivos.
- **Animar `width/height/top/left` o `Image` sin `transform`** → relayout/recrop por frame; usar `transform: [{ scale }]` ([RN Performance](https://reactnative.dev/docs/performance)).
- **`key` dentro de items de FlashList** → adiós reciclaje; y `estimatedItemSize` en v2 es ruido.
- **`ScrollView` con `keyboardShouldPersistTaps` por defecto** → primer tap perdido en hojas con buscador.
- **`withTransactionAsync` creyendo que es exclusiva** → queries concurrentes se mezclan; usar exclusiva o serializar en JS.
- **WAL + transacciones enormes + lectores largos** → WAL crece y baja el rendimiento; checkpoints/`synchronous=NORMAL` con criterio.
- **Muchos `<Path>` en SVG + `non-scaling-stroke` + zoom animado** → asignación/transformación por path y por frame; consolidar, cachear, pre-escalar.
- **Medir en dev / Expo Go** → conclusiones falsas; release + dispositivo gama media.
- **Migrar la mitad de los gestos a hooks RNGH 3** → relaciones hook/legacy incompatibles; migrar pantalla por pantalla.

## Fuentes oficiales

- React Native Performance: https://reactnative.dev/docs/performance
- React Native Profiling (Perfetto): https://reactnative.dev/docs/profiling
- React Native DevTools: https://reactnative.dev/docs/react-native-devtools
- RN 0.88 release: https://reactnative.dev/blog/2026/10/19/react-native-0.88
- FlatList optimization: https://reactnative.dev/docs/optimizing-flatlist-configuration
- ScrollView props: https://reactnative.dev/docs/scrollview
- Expo SDK 58 changelog: https://expo.dev/changelog/sdk-58
- Expo SDK reference v58: https://docs.expo.dev/versions/v58.0.0/
- Expo React Compiler: https://docs.expo.dev/guides/react-compiler/
- Expo SplashScreen: https://docs.expo.dev/versions/latest/sdk/splash-screen/
- Expo SQLite: https://docs.expo.dev/versions/latest/sdk/sqlite/
- Expo Image: https://docs.expo.dev/versions/latest/sdk/image/
- Reanimated Performance: https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/
- Reanimated Worklets: https://docs.swmansion.com/react-native-reanimated/docs/guides/worklets/
- Reanimated Accessibility: https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility/
- Reanimated withSpring: https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring/
- Reanimated useReducedMotion: https://docs.swmansion.com/react-native-reanimated/docs/device/useReducedMotion/
- RNGH 3 migration: https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3/
- RNGH 3 composition: https://docs.swmansion.com/react-native-gesture-handler/docs/composition/overview/
- RNGH 3 pan/pinch/tap/long press: https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture/ · https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pinch-gesture/ · https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-tap-gesture/ · https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-long-press-gesture/
- FlashList v2 changes: https://shopify.github.io/flash-list/docs/v2-changes/
- FlashList performance: https://shopify.github.io/flash-list/docs/fundamentals/performance/
- react-native-screens freeze: https://github.com/software-mansion/react-native-screens
- react-native-svg issues/rendering: https://github.com/react-native-svg/react-native-svg/issues/1319 · https://github.com/software-mansion/react-native-svg/issues/885 · https://github.com/software-mansion/react-native-svg/blob/main/USAGE.md
- React Native Skia rendering modes/pictures: https://wcandillon.github.io/react-native-skia/docs/canvas/rendering-modes/ · https://wcandillon.github.io/react-native-skia/docs/shapes/pictures/
- SQLite WAL: https://www.sqlite.org/wal.html
- SQLite FTS5: https://www.sqlite.org/fts5.html
