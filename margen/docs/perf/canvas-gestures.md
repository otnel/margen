# Rendimiento de gestos y cámara — lienzo espacial

Auditoría de solo lectura de `src/` (2026-12-16), sin editar código ni pruebas; solo se escribe este documento. Líneas leídas en el árbol actual. Tests objetivo en verde: `bun test tests/unit/canvas-layout.test.ts tests/unit/canvas-performance.test.ts tests/unit/spatial-canvas.test.ts tests/unit/port-allocation.test.ts tests/unit/lens-presentation.test.ts tests/unit/connector-visual.test.ts` → 69 pass / 897 expectativas.

**Ya resuelto en el árbol actual (no volver a reportar):** vista previa de conexión en SharedValues `previewX/Y` (`useCanvasConnections.ts:59-60,160-173`, `CanvasStage.tsx:113-115,193-194`, `EdgesLayer.tsx:509-511,696-703`); el destino de conexión solo actualiza estado al cambiar (`useCanvasConnections.ts:169-175`) y `priorityEdgeIds` ya no depende de `connectDrag` x/y (`useCanvasScene.ts:68,116`); alturas agrupadas por rAF (`useCanvasGestures.ts:71-103`); `hitContextRef` con `useLayoutEffect` (`useCanvasScene.ts:163-164`); rechazo X previo en `findFreeSpot` (`layout.ts:110-119`); presupuestos/caché de rutas y cachés `WeakMap` de composición; hojas ocultas salen con `if (!visible) return null`; rutas SVG agrupadas por color/grosor y marcadores por bucket de zoom.

## Medición

Escritorio, Bun 1.4.4, microbenchmarks de solo dominio en memoria (sin render RN ni SQLite). La máquina estuvo cargada por agentes concurrentes: los absolutos varían entre corridas; usar las comparaciones relativas. `buildCanvasRoutes` dense-300 (300 notas/900 aristas) con `RouteCache` caliente: **3,84/20,47 ms p50/p95** con presupuesto de obstáculos 180 vs **0,94/5,05 ms** con `fullRouteBudget: 0`. El benchmark oficial en esta corrida dio dense-300 cacheWarm 14,9/18,5 ms.

| Operación (llamada actual) | Escala | p50 / p95 |
|---|---|---:|
| `routeCacheKey` (300 aristas, ~19 obstáculos c/u) | 300 rutas | 7,18 / 22,20 ms |
| `routeCacheKey` sin lista de obstáculos | 300 rutas | 1,21 ms |
| `allocateConnectorPorts` | 300 notas / 600 aristas | 4,24 ms |
| `allocateConnectorPorts` | 1k/2k · 5k/10k · 10k/20k | 6,32 · 49,35 · 99,28 ms |
| `allocateConnectorPorts` con comparador `<` en vez de `localeCompare` | 10k/20k | 104,19 vs 123,86 ms (−16 %) |
| `indexNotes` caliente | 1k · 10k · 100k | 1,07 · 6,06 · 121,78 ms (cold 78 · 354 · 3298 ms) |
| `canvasEdges` con objetos nuevos | 10k notas / 20k aristas | 14,09 / 35,33 ms |
| `connectionCounts` | 20k aristas | 3,20 ms |
| `evaluateLens` por lente | 10k/20k | explorar 18,9 · preguntar 53,2 · relacionar 41,5 · recordar 28,6 · enfocar 11,4 ms |
| `routeRevision` (hash de todos los rects) | 10k notas | 1,08 ms |
| `findFreeSpot` sin índice vs con `spatialIndex` | 10k notas | 0,93 vs 2,17 ms |
| `hitCanvasRoutes` sobre 300 rutas (≈591 muestras) | 300 rutas | 0,04 ms |

## Hallazgos P0 (bloqueo o coste por frame/bucket)

### P0 · Rutas reconstruidas en cada bucket de pan y `routeCacheKey` ordena cadenas de obstáculos
- **Dónde:** `useCanvasCamera.ts:56-66` (cuantiza la cámara a 128 u y actualiza `renderCamera`), `useCanvasScene.ts:57-58,152-162` (`routes` depende de `screenRect`), `spatial.ts:443-466,625-642`.
- **Por qué:** cada cruce de 128 px de pan recrea `screenRect/viewRect`, `visibleNotes/visibleEdges` y ejecuta `buildCanvasRoutes` completo (Map de rects, `buildRectGrid`, candidatos, `selectRoutes`, claves). Aunque `RouteCache` acierte y reutilice la geometría, quedan ~3,8 ms p50 y ~20 ms p95 en dense-300; la diferencia frente a `fullRouteBudget: 0` (0,94/5,05 ms) es sobre todo consultar obstáculos y serializar sus claves: `obstacles.map(rect).sort().join(';')` cuesta ~7,2 ms p50 por 300 claves con ~19 obstáculos. Un swipe de 800 px dispara ~6 reconstrucciones contra un presupuesto de 16,67 ms.
- **Arreglo:** (a) en `routeCacheKey`, sustituir la lista ordenada de cadenas por un hash numérico independiente del orden (recuento + dos acumuladores de enteros redondeados a 0,1) y reutilizar los strings de extremos; (b) no recalcular rutas por pan: memoizar por `(visibleNotes, visibleEdges, renderLevel, portOffsets, routeRevision)` sin `screenRect` y aplicar el culling de viewport después, o recalcular al soltar pan / cada 256 u con overscan ≥ 448; (c) pasar `spatialIndex.rects` a `buildCanvasRoutes` para no reconstruir rects y grid.
- **Impacto:** el hash ahorra ~3 ms p50 y ~15 ms p95 por bucket en dense-300; opcionalmente ~50 % menos reconstrucciones. **Riesgo:** bajo el hash (usar 64 bits o dos acumuladores para evitar colisión); medio el culling diferido (aristas pueden entrar tarde si no se amplía el overscan).

### P0 · `allocateConnectorPorts` recorre y ordena todo el grafo en cada cambio de notas
- **Dónde:** `spatial.ts:284-329`; `useCanvasScene.ts:111`.
- **Por qué:** `portOffsets` se recalcula cuando cambia `spatialIndex` o `drawnEdges`. La función llama `naturalGeometry` por arista (objeto nuevo), crea dos `Endpoint` por arista y ordena cada cara con `a.tie.localeCompare(b.tie)` (`:313`). Medido: 4,24 ms a 300/600; 49,35 ms a 5k/10k; 99,28 ms a 10k/20k. Bloquea el JS al soltar arrastre, medir alturas o mover con el pad.
- **Arreglo:** incremental por nota: conservar buckets por cara y recalcular solo las caras de la nota afectada y las de sus vecinas (su `preferred` depende del centro movido). Si se pospone: comparar `a.tie < b.tie ? -1 : a.tie > b.tie ? 1 : 0` en vez de `localeCompare` (−16 % medido a 10k/20k) y calcular la cara sin materializar `naturalGeometry`.
- **Impacto:** el incremental elimina ~95 ms por gesto a 10k/20k y ~4 ms a 300/600; el micro-arreglo ahorra ~20 ms a 10k/20k (~0,7 ms a 300/600). **Riesgo:** medio (determinismo de puertos; cubrir `port-allocation` y `spatial-canvas`).

### P0 · `evaluateLens` corre siempre (incluso en «explorar») y re-deriva `canvasEdges`
- **Dónde:** `useCanvasScene.ts:59-65`; `features/lenses/lensPresentation.ts:144-160,166-220`.
- **Por qué:** `lensResult` depende de `selectedIds` y de `notes`/`drawnEdges`; en `explorar` aún construye `Set` de todos los ids de notas y aristas. Además `useCanvasScene` le pasa `drawnEdges` (que ya contiene referencias `nota://`), y `evaluateLens` llama `canvasEdges(notes, edges)` otra vez (`lensPresentation.ts:147-151`). Medido a 10k/20k: explorar 18,9 ms; preguntar 53,2; relacionar 41,5; recordar 28,6; enfocar 11,4. Seleccionar una nota cuesta ~19 ms con la lente por defecto.
- **Arreglo:** en `useCanvasScene`, si `lens === 'explorar'` devolver una constante (`highlightedNoteIds/EdgeIds` vacíos, `highlightedCount = totalCount = notes.length`, `hint: null`) sin invocar `evaluateLens`; con lente activa pasar las `edges` manuales (no `drawnEdges`) o añadir opción `preDrawnEdges`; memoizar sin `selectedIds` salvo en `enfocar`.
- **Impacto:** elimina ~19 ms por cambio de selección/notas a 10k en el caso por defecto y una pasada completa en lentes activas; el ahorro crece con el espacio. **Riesgo:** bajo (conservar `highlightedCount = totalCount` para la píldora de lente).

### P0 · Cualquier cambio de `notes` dispara toda la cadena de derivados; `hydrateNotes` rompe la identidad
- **Dónde:** `useCanvasGestures.ts:58-88,139-180`; `useCanvasActions.ts:388-400`; `useCanvasScene.ts:54,59,62,111,131-150`; `useCanvasSession.ts:35-51,167-192,245-248`.
- **Por qué:** `handleDragEnd`, `moveNoteBy` y `flushPendingHeights` llaman `setNotes` con array nuevo → `indexNotes` (6,06 ms p50 a 10k; 121,8 ms a 100k caliente) + `canvasEdges` (14,1/35,3 ms a 10k con objetos nuevos) + `allocateConnectorPorts` (99 ms a 10k/20k) + `evaluateLens` + `connectionCounts` (3,2 ms) + `routeRevision` (1,1 ms) + rutas. A 10k, soltar un arrastre o pulsar el pad cuesta ~130–150 ms. `persistHeight` hace `notesRef.find` O(N) por nota y un `updatePlacement` por nota. `hydrateNotes` clona siempre cada nota (`{...n, placement:{...}}`) y `refreshGraph` se ejecuta en cada foco sustituyendo todos los objetos y enfriando cachés.
- **Arreglo:** (1) en `hydrateNotes`, devolver `n` si `imageUri` ya es absoluto y `height > 20`; en `refreshGraph`, reutilizar el objeto local si body/revisión/placement/adjuntos no cambiaron y no hacer `setNotes/setEdges` si todo coincide. (2) índice, aristas y puertos incrementales por nota afectada. (3) agrupar las escrituras de altura en un lote y usar un `Map` id→nota en lugar de `.find`.
- **Impacto:** (1) evita recomposición fría y reescrituras en cada retorno del editor; (2) baja drop/alturas de ~130 ms a pocos ms a 10k. **Riesgo:** bajo (1) / medio (2); validar tests de rendimiento espacial y port allocation.

### P1 · `originX/originY` dependen de `viewRect`: todos los `NoteNode` se re-renderizan por bucket de pan
- **Dónde:** `useCanvasScene.ts:175-187`; `CanvasStage.tsx:118-121,152-179`.
- **Por qué:** `worldBounds` une los bounds de `visibleNotes` con `viewRect`; al cambiar `viewRect` cada 128 u cambian `originX/Y` y `width/height` del `Animated.View`, y `left/top` de hasta 140 `NoteNode` (memo) cambian de props: reconciliación y actualización de layout nativo de todos los nodos por bucket, aunque la cámara ya se mueva en UI thread.
- **Arreglo:** cuantizar el origen a múltiplos de 512 u (`originX = Math.floor(x/512)*512`, `originY` igual, máximo con `ceil`) y calcular `worldBounds` desde ese origen; `worldStyle` ya lo compensa con `camX + originX * camZ`.
- **Impacto:** los nodos dejan de re-renderizarse durante el pan; solo cambian con el conjunto visible real. **Riesgo:** bajo (el mundo crece ≤511 u; no se mueven posiciones).

## Hallazgos P1 (latencia de interacción)

### P1 · Cámara: escritura SQLite por gesto y reacción con asignaciones por frame
- **Dónde:** `useCanvasCamera.ts:56-66,68-97`.
- **Por qué:** `persistCameraFromShared`/`applyCamera` guardan cámara en SQLite al final de cada pan, pinza y zoom; y `useAnimatedReaction` corre en UI thread cada frame creando `{x,y,z}`, calculando `Math.log` dos veces y un array literal `[0.30,0.38,0.60,0.70].some(...)` con closure.
- **Arreglo:** debounce de `saveCamera` 300 ms con flush en `blur`/desmontaje; en la reacción guardar el último bucket en shared values y comparar con `if` escalares (sin array ni closure), p. ej. `(z < 0.30) !== (prevZ < 0.30)`.
- **Impacto:** una escritura por ráfaga en vez de por gesto y menos basura en UI thread; ahorro de fracciones de ms por frame en Hermes. **Riesgo:** bajo (pérdida máxima de cámara ≤300 ms ante cierre abrupto).

### P1 · `CanvasScreen` re-renderiza overlays, barra y hojas en cada snapshot de cámara
- **Dónde:** `CanvasScreen.tsx:215-388`; `CanvasOverlaysHost.tsx:68-76`; `CanvasTopBar.tsx`; `CanvasSheets.tsx:47-146`.
- **Por qué:** `renderCamera` vive en `CanvasScreen` y cambia cada 128 u; `CanvasStage`, `CanvasOverlaysHost`, `CanvasTopBar` y `CanvasSheets` no están memoizados y reciben callbacks inline (`:243-246,263-283,337-354`). Las hojas ocultas salen pronto, pero `CanvasOverlaysHost` ejecuta `useWindowDimensions`, dos `useFocusRing` y cuatro `useAnnounceChange` por render.
- **Arreglo:** `React.memo` en `CanvasOverlaysHost`, `CanvasTopBar` y `CanvasSheets`; estabilizar callbacks con `useCallback` y pasar primitivos en lugar de `renderCamera` donde solo se use `z`/nivel.
- **Impacto:** recorta reconciliaciones de ~20–30 elementos por bucket de pan; no reduce el trabajo de rutas. **Riesgo:** bajo (revisar igualdad de props).

### P1 · Arrastre de conexión: se cruza a JS cada rAF y el estado incluye x/y
- **Dónde:** `useCanvasConnections.ts:150-175`; `CanvasOverlays.tsx:214-221`; `useCanvasScene.ts:233-253,291-295`; `EdgesLayer.tsx:464-473`.
- **Por qué:** la línea ya es UI-thread (`previewX/Y`), pero `queueMove` llama `runOnJS` por rAF y `findNoteAtWorld` construye un `Map` en `queryNotes` y recorre candidatos; medido ~0,02–0,05 ms con índice de 10k, así que el coste real es el puente y el render al cambiar destino (`setConnectDrag` guarda `{x,y}`). La reacción de `markerZoom` en `EdgesLayer` evalúa cada frame de zoom aunque solo cambie el bucket.
- **Arreglo:** salir en `handleConnectDragMove` si el destino no cambió (ya se hace) y guardar en estado solo `{sourceId, targetId}` (la posición ya está en SharedValues), reduciendo payload y props; muestrear el hit test cada 2 rAF si se nota en dispositivo.
- **Impacto:** menos renders/props al cruzar notas y ~la mitad de puentes JS durante el arrastre. **Riesgo:** bajo (retardo ≤16 ms en el resaltado de destino).

### P1 · `findFreeSpot` con índice espacial sigue siendo O(N) y más lento que el escaneo
- **Dónde:** `layout.ts:63-132`; usos `useCanvasGestures.ts:225-232` (pasa `spatialIndex`), `useCanvasActions.ts:145,154,166,460,501,557` (sin índice).
- **Por qué:** la rama `all` (`:80-89`) recorre todas las notas; la rama `rectMap` (`:90-108`) construye un `Map` por id y recorre todos los rects. Medido a 10k: 0,93 ms sin índice vs 2,17 ms con índice; escala ~9 ms a 100k.
- **Arreglo:** consultar la rejilla con una franja X `[x - MAX_NOTE_COMPOSITE_WIDTH - gap, x + width + gap]` y filtrar por solapamiento Y; o retirar el parámetro `spatial` mientras no consulte la rejilla.
- **Impacto:** ~0,9 ms por tap libre a 10k (~9 ms a 100k) y elimina la regresión de pasar `spatialIndex`. **Riesgo:** bajo (mismo resultado; tests `canvas-layout`).

## Hallazgos P2 (pulido)

- **`NoteNode` recrea gestos al mover/medir:** `NoteNode.tsx:73-78,113-186,191-202`. El `useMemo` del gesto depende de `note.placement.x/y`, `selectionMode` y callbacks; cada nota reconstruye Pan/LongPress/Tap al confirmar posición (y al cambiar de modo). Arreglo: leer la posición vigente desde `localDragX/Y` o una ref en `onStart`, y leer `selectionMode`/callbacks desde refs. **Riesgo:** bajo-medio (conservar umbral y semántica de inicio).
- **`routeRevision` y `worldBounds`:** `useCanvasScene.ts:131-150,175-185`. `routeRevision` hashea todos los rects (1,08 ms a 10k, ~11 ms a 100k) tras cada `indexNotes` que ya recorrió todo; `edgeBounds` recalcula rects de visibles por bucket. Arreglo: devolver una revisión/versión desde `indexNotes` o acumular solo cambios; `routeCache.retain(keys)` tras cada build para soltar rutas lejanas (hoy solo eviction LRU).
- **Vista resumen:** `useCanvasScene.ts:166-167,197-231`. Entrar o cambiar notas ejecuta `groupNotes` + `groupConnections` sobre todo el corpus (medido 100k/200k: 51,6 + 174,8 ms p50); `overviewRoutes` recorre todas las `overviewEdges` en cada bucket de zoom. Arreglo: reutilizar agrupaciones entre entradas/salidas y filtrar aristas por marcadores visibles antes de rutear.
- **`hitCanvasRoutes` y `nearestEdge`:** `layout.ts:352-372,773-782`; `spatial.ts:663-673`. Rutas rectas materializan 25 muestras al primer hit-test (lazy getter); medido 0,04 ms para 300 rutas, sin urgencia. `routeCacheKey` y `samples` son el punto real de asignaciones.
- **Hápticas y anuncios:** `design/haptics.ts:38-57` hace `require('react-native')` y `require('expo-haptics')` por evento; cachear el módulo tras la primera carga. `CanvasOverlaysHost.tsx:109-138` anuncia cada cambio de `moveMessage` sin debounce de 400–600 ms (R14); el pad emite un anuncio por toque.
- **Arranque y foco:** `useCanvasSession.ts:126-140,221-248`. `listWorkspaces` → `getSetting` → `loadWorkspaceGraph` son secuenciales; `loadWorkspace` espera `await setSetting` antes de quitar `loading`; `refreshGraph` al recuperar foco recarga y sustituye todo. Arreglo: paralelizar `getSetting` con `listWorkspaces`, no bloquear `loading` por `setSetting`, y reutilizar objetos sin cambios (ver P0 anterior). **Riesgo:** bajo.

## 8 micro-tareas rápidas (un solo archivo)

1. `spatial.ts` — hash numérico de obstáculos en `routeCacheKey` (sin `map/sort/join`): −~3 ms p50 / −~15 ms p95 por bucket dense-300 (medido 3,84/20,47 vs 0,94/5,05 con `fullRouteBudget: 0`).
2. `useCanvasScene.ts` — cortocircuito constante para `lens === 'explorar'`; pasar `edges` manuales a `evaluateLens` y quitar `selectedIds` de deps salvo `enfocar`: −18,9 ms por cambio de selección a 10k.
3. `useCanvasScene.ts` — cuantizar `originX/originY` a 512 u: deja de re-renderizar hasta 140 `NoteNode` por bucket de pan.
4. `useCanvasSession.ts` — `hydrateNotes` conserva identidad si `imageUri` ya es absoluto y `height > 20`; `refreshGraph` reutiliza notas iguales y evita `setNotes/setEdges` redundantes: evita índice/composición fríos al volver del editor.
5. `spatial.ts` — comparador `<`/`>` en `allocateConnectorPorts` y cálculo de cara sin `naturalGeometry`: −16 % medido (123,86 → 104,19 ms a 10k/20k; ~0,7 ms a 300/600).
6. `useCanvasCamera.ts` — reacción sin `Math.log` doble ni array/closure por frame; debounce de `saveCamera` 300 ms con flush: una escritura por ráfaga en vez de por gesto.
7. `useCanvasGestures.ts` — `persistHeight` con `Map` id→nota y alturas agrupadas en un lote (`Promise.all`): quita O(N) `.find` por nota y ~140 escrituras sueltas tras montar 140 nodos.
8. `layout.ts` — `findFreeSpot` usando rejilla por franja X (o eliminar la rama `rectMap` que construye un `Map` completo): 2,17 → ~0,9 ms a 10k.

## Pendiente de perfilado en dispositivo

Frame time real en release/Perf Monitor con 140 nodos y ~900 aristas durante pan/pinza/arrastre/conexión; coste de `saveCamera` y de las escrituras de altura en SQLite; tiempo de render React de 140 `NoteNode` por bucket; coste de `runOnJS` en arrastre de conexión a 60/120 Hz; y memoria de `RouteCache` durante navegación prolongada.
