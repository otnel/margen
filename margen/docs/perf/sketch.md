# Rendimiento del editor de boceto (Sketch)

Auditoría de solo lectura sobre el código actual (2026-12-16). Presupuesto: 16,67 ms/frame a 60 Hz (8,3 ms a 120 Hz) para JS + UI + render (`RESEARCH_GUIDELINES` §4 · R19). `npx tsc --noEmit` limpio; 91 tests de boceto en verde (`bun test tests/unit/geometry-sketch.test.ts extra-refactor-sketch-pure.test.ts sketch-revision.test.ts extra-refactor-sketch-export-viewport.test.ts sketch-presentation.test.ts instrument-gestures.test.ts`).

Las cifras son micro-benchmarks **en escritorio con Bun 1.4.4**, documentos sintéticos (trazos de 100 puntos con 2 decimales). No certifican dispositivo: Hermes sin JIT y SQLite/fsync reales suelen ser varias veces más lentos; verificar en release Android/iOS.

## Mediciones (Bun 1.4.4, escritorio)

| Escenario | Medido (p50) |
|---|---|
| `eraseAt` sin impacto (barrido vacío), 500×100 (50k pts) / 2000×100 (200k) | 1,64 ms / 6,18 ms por punto |
| `flushEraserQueue` con 8 puntos/frame sin impacto (mismos docs) | 9,65 ms / 51,78 ms por frame |
| `cloneSketch` 50k / 200k puntos | 2,30 ms / 5,70 ms por commit |
| `committedInk` recálculo caliente +1 trazo 500×100 / 2000×100 | 0,43 ms / 1,32 ms (solo `strokeRenderWidth` 0,11 / 0,46 ms) |
| `snapDrawingPoint` con cuadrícula, 1350 / 5750 objetivos | 0,04 ms / 0,14 ms por movimiento |
| `sketchSourceJson` 50×80 (4k pts): bonito / compacto | 335 KB / 122 KB |
| `sketchSourceJson` 200×100 (20k pts): bonito / compacto | 1669 KB / 605 KB |
| `sha256Hex` 605 KB compacto / 1,67 MB bonito | 10,4 ms / 24,7 ms por pasada |
| `utf8Encode` 605 KB / `TextEncoder` 605 KB | 6,19 ms / 0,09 ms |
| `JSON.parse` + `validateSketchDocument` 20k pts compacto | 2,21 + 2,71 ms |
| `JSON.parse` + `validateSketchDocument` 200k pts compacto | 26,44 + 21,21 ms (sha 115,57 ms) |
| `LiveInkStore` 600 pts: ruta final / chars acumulados enviados | 16 KB por frame / ~4,6 MB por trazo (append total 2,2 ms) |

## P0 — bloquea el frame o el hilo JS

**1. Borrador O(trazos × puntos) por punto y por frame**
- **Dónde:** `useSketchGestures.ts:224-265` (cola y `flushEraserQueue`), `domain/sketch.ts:284-316` (`hitTestStroke`, `eraseAt`).
- **Coste:** `eraseAt` recorre todos los elementos/trazos desde el final por cada punto; `hitTestStroke` recalcula `strokeRenderWidth` (suma la presión de **todos** los puntos del trazo) y prueba cada segmento con `Math.hypot`. Un barrido por zona vacía a 200k pts cuesta 6,2 ms/punto y 51,8 ms/frame con 8 puntos (9,7 ms a 50k). Un impacto cercano al final del documento es barato, pero dibujar/borrar cerca de trazos antiguos paga el peor caso. En dispositivo será peor.
- **Arreglo:** en `domain/sketch.ts`, cachear por objeto trazo en un `WeakMap` su ancho renderizado y su bbox; en `hitTestStroke`/`eraseAt` descartar primero por bbox expandido por tolerancia, usar distancia al cuadrado (evitar `hypot` por segmento) y no recalcular la media de presión. En `flushEraserQueue`, resolver todos los puntos del frame sobre copias mutables de arrays y construir un único documento (manteniendo el orden por punto: primero geometría, luego trazo más reciente).
- **Impacto esperado:** barrido vacío pasa a ~4 comparaciones por trazo (≈50× en el caso medido); impacto real más barato. **Riesgo:** bajo (caché invisible; conservar exactamente qué se elimina por punto).

**2. Guardado: JSON con sangría, codificación UTF-8 cara y 3–4 SHA-256 por escritura**
- **Dónde:** `application/attachments.ts:182-184` (`sketchSourceJson` con `null, 2`), `203, 227, 274`; `domain/sha256.ts:14-31` (`utf8Encode` con `number[]` → `Uint8Array.from`), `85-87`; `infrastructure/files/fileStore.ts:118` (hash en `writeBytes`); `domain/sketchRevision.ts:25-29` (re-hashea `bytes` y el archivo leído).
- **Coste:** el sangrado infla el archivo 2,3–2,8× (122 KB → 335 KB a 4k pts; 605 KB → 1,67 MB a 20k). `persistSketch` ejecuta `JSON.stringify` bonito + `utf8Encode` + **3 SHA** (writeBytes, verificación de bytes, verificación del archivo releído); `createSketchForNote` suma un cuarto. Estimado en escritorio: ~16 ms de JS por guardado a 4k pts y ~95 ms a 20k (74 ms son solo los 3 SHA bonitos), más escritura/lectura de archivo y SQL. Con `PERSIST_DEBOUNCE_MS=350` (`useSketchDocument.ts:55`) el guardado cae en pausas entre trazos y bloquea el JS justo mientras se sigue dibujando; con dibujo continuo se repite entre trazos.
- **Arreglo:** serializar compacto (`JSON.stringify(payload)` sin `null, 2`); sustituir `utf8Encode` por `TextEncoder` si Hermes lo expone (ya se usa `TextDecoder`) o preasignar `Uint8Array` con estimación (sin `number[]`); calcular el hash de `bytes` una vez y reutilizarlo en `writeBytes`/`commitSketchRevision` (p. ej. pasar el hash esperado o devolverlo desde la escritura), dejando solo 1 verificación extra del archivo leído; en creación reutilizar `info.sha256` de `commitSketchRevision` en vez de `sha256Hex(bytes)` previo.
- **Impacto esperado:** archivo −57%; guardado ~3–5× más rápido (est. 4k pts ~16→3 ms; 20k pts ~95→25 ms) y arranque más rápido. **Riesgo:** bajo-medio (sigue siendo JSON válido; cambia la legibilidad del archivo; ajustar dobles de `sketchRevision` y conservar la detección de archivo corrupto; verificar `TextEncoder` en Hermes).

**3. Pan/pinza y guías: setState sin rAF + reconstrucción completa del árbol SVG**
- **Dónde:** `useSketchGestures.ts:336-349` (pinza), `479-541, 566-585` (regla, compás, medida, transportador), `494-495` (mano); `useSketchViewport.ts:50-61`; `SketchStage.tsx:288-333`; `SketchEditorScreen.tsx:402-541`.
- **Coste:** cada movimiento de pan/pinza o guía llama `setState` en la pantalla → re-render de `SketchHeader`, `SketchToolsBar` (6 botones + iconos) y panel, y de `SketchStage`, que en cada render hace `committedInk.map(...)` y `committedGeometry.map(...)` creando N elementos `<SvgPath>` nuevos aunque su `d` no cambie; el `<G transform>` cambia y React reconcilia todos los hijos. No hay coalescing a rAF: con muestreo táctil Android 120–240 Hz pueden llegar varios eventos por frame. En bocetos de cientos/miles de trazos esto supera presupuesto y en UI nativa obliga a reserializar/diferenciar todo el SVG.
- **Arreglo:** (a) extraer `CommittedInkLayer`, `CommittedGeometryLayer` y `GridLayer` como componentes `React.memo` estables para que pan/zoom solo actualice `<G transform>` y las guías; (b) coalescer a un rAF `applyView`, `updateRulerGuide`, `updateCompassGuide`, `setMeasurePreview` y `setProtractor` usando refs (mismo patrón que borrador/arrastre en el mismo hook) y memoizar `SketchHeader`, `SketchToolsBar` y paneles con callbacks estables; (c) a medio plazo, mover transform a SharedValue + `animatedProps` y confirmar `view` en estado al soltar.
- **Impacto esperado:** pan/pinza deja de recrear N paths por frame; como máximo un render por frame en guías; elimina la mayor fuente de jank de pan/zoom (verificar FPS en dispositivo denso). **Riesgo:** bajo para (a)+(b); medio para Reanimated (grosor `1/view.scale` de guías/borde y porcentaje de zoom deben mantenerse visualmente).

## P1 — latencia de interacción y guardado

**4. Historial: clon profundo de todo el documento por trazo, undo y redo**
- **Dónde:** `useSketchDocument.ts:280-283, 324, 335`; `domain/sketch.ts:59-67`.
- **Coste:** 2,3 ms (50k pts) y 5,7 ms (200k) en escritorio por trazo confirmado, más 200k objetos de puntos nuevos por instantánea; 40 entradas retienen hasta ~8M objetos (memoria y pausas de GC). `undo`/`redo` vuelven a clonar el documento actual.
- **Arreglo:** las operaciones de boceto son inmutables (crean arrays/objetos nuevos; nada muta puntos de un trazo confirmado). Guardar la referencia `snapshot`/`docRef.current` directamente en las pilas; si se quiere aislar, copia superficial `{...doc, strokes: [...], elements: [...]}` compartiendo puntos.
- **Impacto esperado:** elimina O(puntos) por trazo y reduce memoria del historial. **Riesgo:** bajo-medio (depende de la inmutabilidad; `cloneSketch` sigue disponible para exportación).

**5. Arrastre de elemento y lista de Elementos sin virtualizar**
- **Dónde:** `useSketchGestures.ts:276-294, 542-565`; `SketchStage.tsx:148-151, 321-333`; `SketchElementPanel.tsx:53-94, 187-205`; `SketchEditorScreen.tsx:433-450`.
- **Coste:** cada rAF de arrastre crea un `doc.elements` nuevo → re-render de pantalla y Stage, `committedGeometry` recalcula `elementPath` de todos los elementos y se reconcilian todas las `<SvgPath>`. Con herramienta Seleccionar activa, el panel re-renderiza todos los `ElementRow` (sin memo) y están **todos montados** en un `ScrollView` de 148 px: hasta 5000 filas (`MAX_ELEMENTS`), lo que dispara el tiempo de apertura, memoria y cada frame de arrastre.
- **Arreglo:** `WeakMap<GeometryElement, string>` para `elementPath` y componente memo por elemento (solo cambia el movido); en `SketchElementPanel`, `FlatList` con `keyExtractor`/`getItemLayout` (alto 48/44 + gap) y `ElementRow` con `React.memo`, conservando `testID` y accesibilidad; opcionalmente renderizar el arrastre con transform animado y confirmar al soltar.
- **Impacto esperado:** arrastre O(E)→O(1) props; abrir Seleccionar deja de montar miles de filas. **Riesgo:** bajo en la lista / medio en la animación.

**6. Trazo confirmado o borrado: sin caché por objeto de trazo**
- **Dónde:** `SketchStage.tsx:130-147, 309-319`; `domain/sketch.ts:191-202`.
- **Coste:** cada cambio de `doc.strokes` (cada borrado en rAF, cada trazo nuevo) recorre todos los trazos, suma presiones de todos los puntos (`strokeRenderWidth`), construye clave string, crea array nuevo y JSX nuevo para todos los paths; el `Map` FIFO de 5000 no se libera al cambiar de documento.
- **Arreglo:** `WeakMap<Stroke, { path: string; width: number }>` (solo se calcula para trazos nuevos) y `<StrokePath>` memoizado con props primitivas (`id`, `d`, `width`, color efectivo); memoizar el array de hijos por `[doc.strokes, colorTinta]` y precomputar `displayInkColor` por tema.
- **Impacto esperado:** recálculo caliente 1,32 ms→~0 en JS; al añadir/borrar solo cambia un path nativo. **Riesgo:** bajo.

**7. SQL de geometría se reescribe completo en cada guardado**
- **Dónde:** `infrastructure/db/repositories/sketches.ts:110-143`; `application/attachments.ts:286-288`.
- **Coste:** `saveSketchElements` hace SELECT + DELETE + un INSERT con `await` secuencial por elemento dentro de la transacción en **cada** guardado, aunque solo cambien trazos (`doc.elements` conserva la misma referencia en operaciones de tinta). Con cientos/miles de elementos ocupa la cola serializada de escritura y suma turnos nativos por fila.
- **Arreglo:** si el array `elements` ya se persistió (p. ej. `WeakSet<GeometryElement[]>` o bandera `elementsChanged` desde `persistSketch`), omitir la reescritura y actualizar solo `sketches` y `attachments`; cuando cambie, hacer diff por id (upsert/delete) e insertar en lote multi-fila manteniendo `revision`, `z` y `created_at`.
- **Impacto esperado:** guardados de tinta O(1) SQL y sin bloquear escrituras siguientes. **Riesgo:** medio (semántica de revisión/orden; cubrir con tests DB).

**8. Apertura: hash + parse + validación síncronos sobre JSON inflado**
- **Dónde:** `application/attachments.ts:251-270`; `domain/sketch.ts:92-114, 125-157, 412-420`.
- **Coste:** al abrir se lee el archivo completo, `sha256Hex` (24,7 ms bonito / 10,4 compacto a 20k pts; 115 ms a 200k), `JSON.parse` (2–26 ms) y `validateSketchDocument` clona todos los puntos en `sanitizeStroke` en dos pasadas (2,7–21 ms). Total ~30–160 ms de JS en escritorio antes de pintar, más IO y montaje SVG.
- **Arreglo:** archivos compactos (punto 2) y `sanitizeStroke` en una sola pasada reutilizando los puntos parseados cuando ya son válidos (mismo contrato de rechazo); mantener la verificación de integridad. Cachear bounds/validación si se reabre.
- **Impacto esperado:** apertura 2–4× más rápida y menor pico de memoria. **Riesgo:** bajo (tests de validación deben seguir pasando).

## P2 — pulido

**9. Tinta viva reenvía la ruta `d` completa en cada rAF** — `liveInk.ts:84-104`, `SketchStage.tsx:34-66`. El coste JS de `append` es bajo (2,2 ms por 2000 pts en total), pero la ruta crece O(n): 16 KB/frame con 600 pts (~4,6 MB enviados por el trazo) y 56 KB con 2000 pts; el SVG nativo re-parsea la ruta creciente cada frame. Verificar en dispositivo; si hay jank en trazos largos, dividir en path de prefijo estable + cola corta o remuestrear la previsualización viva (conservando todos los puntos para el commit). **Riesgo:** medio (paridad visual; los tests fijan el snapshot exacto de `LiveInkStore`).

**10. Cabecera, barra de herramientas y paneles sin memo** — `SketchHeader.tsx:33`, `SketchToolsBar.tsx:250, 285-299`, `SketchEditorScreen.tsx:402-477` (callbacks inline en 427 y 470-475), `SketchPrecisionPanel.tsx:156, 235, 322, 374`. Cada frame vivo (borrado, arrastre, guía) re-renderiza 6 `ToolButton` + iconos + panel. Añadir `React.memo`, `useCallback`/`useMemo` de callbacks y filas; separar la etiqueta de zoom del resto de la barra. **Impacto:** menos reconciliación JS por frame; **riesgo:** bajo.

**11. Cuadrícula como cientos de nodos `<Line>`** — `SketchStage.tsx:299-308`, `sketchTools.ts:171-192`. Hoja 10k con paso 50 genera 402 líneas (hasta ~800 con ambos ejes), recreadas en cada render del Stage (sobre todo pinch). Un único `<Path d="M…H…M…V…">` memoizado por `[doc.width, doc.height, gridSize, gridEnabled]` y `strokeWidth={0.6/view.scale}`. **Impacto:** ~400–800 nodos → 1; **riesgo:** bajo.

**12. Sin culling por viewport** — `SketchStage.tsx:309-333`. Todos los trazos/elementos se emiten al SVG aunque estén fuera de pantalla (hoja grande, zoom alto). Caches de bbox por trazo + filtro por rectángulo visible (`view`, `canvasSize`, margen por grosor) antes de mapear, manteniendo recuento accesible. **Impacto:** nodos nativos proporcionales a lo visible; **riesgo:** medio (márgenes y trazos que cruzan el viewport).

**13. Snap con cuadrícula recorre todos los objetivos por movimiento** — `useSketchGestures.ts:195-206, 497`, `sketchTools.ts:212-226`, `geometry.ts:439-455`. Con cuadrícula activa, cada movimiento de lápiz/regla/compás hace `findSnapTarget` lineal (1350–5750 objetivos; 0,04–0,14 ms escritorio, más en Hermes). Índice espacial por celdas o encajar a cuadrícula con objetivos solo al inicio/fin. **Impacto:** menos ms por evento denso; **riesgo:** bajo.

**14. Allocations y búsquedas lineales menores** — `useSketchGestures.ts:103-127, 479-492` (`extractTouches` crea array y objetos por evento; camino inline para un toque), `SketchPreview.tsx:74-84` (miniaturas/export sin caché de `d`), `SketchStage.tsx:313` (`displayInkColor` con regex por trazo y render), `SketchPrecisionPanel.tsx:32-46` (timers de `useSettledText` se reinician por movimiento), `useSketchInstruments.ts:232-235`, `SketchStage.tsx:115-116`, `SketchElementPanel.tsx:115` (`findIndex` O(E) por render). **Impacto:** pequeño y acumulativo; **riesgo:** bajo.

## Victorias rápidas (micro-tareas de un archivo)

1. `application/attachments.ts`: `sketchSourceJson` compacto (`JSON.stringify` sin `null, 2`) → −57% archivo, guardado/apertura más rápidos. Riesgo bajo.
2. `domain/sha256.ts`: `utf8Encode` con `TextEncoder` (o `Uint8Array` preasignado) → 6,19→0,09 ms por 605 KB. Riesgo bajo.
3. `features/sketch/screen/useSketchDocument.ts`: pilas de historial por referencia inmutable en vez de `cloneSketch` → −2,3/−5,7 ms por trazo y −memoria. Riesgo bajo-medio.
4. `domain/sketch.ts`: `WeakMap` de ancho/bbox de trazo + prefiltro bbox y distancia² en `hitTestStroke`/`eraseAt` → barrido del borrador ~50× más rápido. Riesgo bajo.
5. `features/sketch/screen/SketchStage.tsx`: capas hijas memoizadas (`CommittedInkLayer`, `CommittedGeometryLayer`, `GridLayer`) + `WeakMap` por trazo de `{path,width}` → pan/zoom y trazo/borrado dejan de recrear N paths. Riesgo bajo.
6. `features/sketch/screen/useSketchGestures.ts`: rAF-coalescer `applyView` (pan/pinza) y guías/medida/transportador; cancelar rAF al desmontar. Riesgo bajo.
7. `infrastructure/db/repositories/sketches.ts`: `WeakSet` de arrays `elements` ya persistidos para omitir DELETE/INSERT cuando solo cambian trazos. Riesgo medio.
8. `features/sketch/screen/SketchElementPanel.tsx`: `FlatList` + `React.memo` de `ElementRow` conservando `testID` y accesibilidad. Riesgo bajo-medio.
9. `features/sketch/screen/SketchToolsBar.tsx` (y `SketchHeader.tsx`): `React.memo` + callbacks internos estables. Riesgo bajo.

## Ya resuelto (no repetir)

Debounce de persistencia 350 ms con cola serializada y flush al salir (`useSketchDocument.ts:54-55, 180-273, 350-367`), borrador y arrastre de elemento coalescidos por rAF (`useSketchGestures.ts:252-265, 276-294`), tinta viva aislada en `SketchLiveInkLayer` por rAF (`SketchStage.tsx:34-66`), caché de paths por firma (`SketchStage.tsx:130-147`), lectura de bocetos en conexión de solo lectura (`repositories/sketches.ts:71-104`), y `SketchStage` envuelto en `memo`.

## Pendiente de medir en dispositivo

Frame time de pan/pinch/borrador/arrastre con 500–2000 trazos en Android gama media; guardado p95 real (JSON + SHA + IO + SQLite/fsync) tras debounce; apertura p95; tiempo de montaje de `SketchStage` y del panel de elementos; consumo de memoria del historial antes/después del punto 4; reparseo SVG de la tinta viva en trazos de 600–2000 puntos.
