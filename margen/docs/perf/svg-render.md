# SVG y dibujo nativo — auditoría de rendimiento

**Fecha:** 2026-12-16 · **Alcance:** lectura de `EdgesLayer`, `SketchStage`, `SketchPreview`, `CanvasSketchPreview`, `cameraMatrix`, `domain/sketch`, `domain/geometry`, `CanvasStage` y sus llamadores en editor/boceto. Sin editar `src/` ni tests.
**Verificado:** `npx tsc --noEmit` limpio; `bun test tests/unit/geometry-sketch.test.ts tests/unit/extra-refactor-sketch-pure.test.ts` → 48 pass / 0 fail. Las cifras son Bun 1.4.4 en escritorio (V8/JSC), sin Hermes ni render nativo: **no certifican 60 Hz en dispositivo**; marcar `[verificar]`.

## Mediciones propias (ms por llamada, escritorio)

| Operación | Medido |
|---|---:|
| `buildStrokePath` 200 / 1000 / 3000 pts | 0,20 / 0,34 / 0,91 |
| `SketchPreview` sin caché, 200 trazos × 100 pts (solo `d`) | 5,85 |
| Render tipo `NativeMediaBlock` 200×100 (bounds + paths + anchos) | 11,48 |
| `sketchBounds` 200×100 / 1000×100 / 5000×100 | 0,65 / 1,08 / 8,56 |
| `strokeRenderWidth` de todos los trazos 1000×100 | 0,51 |
| `cloneSketch` 1000×100 / 5000×100 | 4,88 / 49,0 |
| `validateSketchDocument` 200×100 (578 KB) / 1000×100 (2,9 MB) | 5,46 / 24,2 |
| `sha256Hex` 2,9 MB | 42,5 |
| `eraseAt` fallo 1000×100 (recorre todo) / acierto en último trazo | 3,99 / 0,04 |
| `committedInk` 1000×100 / 2000×100 con caché de rutas | 0,41 / 0,65 |
| `LiveInkStore.append` 500 puntos (acumulado) | 2,10 |
| Concatenar 300 marcadores × 40 buckets de zoom | 0,32 (0,008/bucket) |

## Hallazgos

### P0-1 · `non-scaling-stroke` masivo sobre lotes SVG en movimiento
- **Dónde:** `src/features/canvas/EdgesLayer.tsx:646` (lotes de líneas), `:337` (lote de puntas/barras), `:106,150,183` (aristas animadas), `:737` (punta de sugerencia); `src/features/canvas/screen/CanvasStage.tsx:79-89` (una por ruta en resumen). La matriz de cámara se anima por frame en `cameraMatrix.ts:17-21`.
- **Por qué cuesta:** react-native-svg 15.16.0 ejecuta `vectorEffect="non-scaling-stroke"` en cada dibujo: Android (`android/.../RenderableView.java:514-527`) crea `new Path()`, hace `mPath.transform(mCTM)` sobre **toda** la ruta combinada y `computeBounds(exact)`; iOS (`apple/RNSVGRenderable.mm:522-525`) hace `CGPathCreateCopyByTransformingPath`. Con dense-300 el lote combina cientos de curvas y se clona/transforma/mide en cada frame de pan/pinch en el hilo UI `[verificar]`.
- **Arreglo mínimo:** quitar `vectorEffect` de lotes de líneas y de `AnimatedMarkerBatch`; usar `strokeWidth={ancho / max(0,15, camZ.value)}` (mundo) en un `useAnimatedProps` por lote (2–4 worklets; el propio `AnimatedConnectPreview:228-238` y la ruta de sugerencia `:721` ya usan `1.5/z`). En `AnimatedMarkerBatch`, devolver `strokeWidth: connectorMarkerStrokeWidth(base)/z` junto con `d`. Dejar `non-scaling-stroke` solo en rutas únicas pequeñas (punta de sugerencia).
- **Impacto/riesgo:** elimina clonado + bounds exactos por frame de los paths más pesados; esperado varios ms/frame en Android gama media `[verificar]`. Riesgo medio-bajo: conservar tamaño visual; validar pan/pinch y capturas.

### P0-2 · Teclear en una nota con boceto reconstruye todos los paths del SVG
- **Dónde:** `InlineMarkdownEditor.tsx:213-236,268-270,351` → `useNoteMedia.ts:464-480` → `NativeMediaBlock.tsx:32,161-178` → `SketchPreview.tsx:31,44-49,74-87`.
- **Por qué cuesta:** `renderFlow` se re-ejecuta por bloque activo/tecleo y recrea `NativeMediaBlock` (no memoizado); `paddedSketchBounds` (O(puntos)) corre en cada render y `SketchPreview` (no memoizado, sin caché de `d`) llama `buildStrokePath` y `strokeRenderWidth` por cada trazo. Medido: **11,48 ms escritorio por render** para 200 trazos×100 pts (≈30 ms a 1000×100); en Hermes/dispositivo se multiplica `[verificar]`.
- **Arreglo mínimo:** `memo(SketchPreview)` + caché `WeakMap<Stroke, {d,width}>` por objeto (con reserva por firma para clones de undo) y `useMemo` de `viewBox`/lista; en `NativeMediaBlock`, `useMemo(() => paddedSketchBounds(sketchDoc,0.06), [sketchDoc])` y `memo` con comparador por `attachment.id`, `sketchDoc`, `widthScale`, `mediaWidth`, `theme`, `selected`, `readOnly`.
- **Impacto/riesgo:** de ~11,5 ms a ~0,2 ms por pulsación en 200×100; riesgo bajo (claves de caché por objeto; incluir `foreground` en color mostrado, no en `d`).

### P0-3 · Tinta viva invalida todo el SVG y re-parsea una `d` creciente por frame
- **Dónde:** `SketchStage.tsx:34-66` (`SketchLiveInkLayer`), `:320` (hijo del `<Svg>` principal); `liveInk.ts:84-104`; `useSketchGestures.ts:496-500`.
- **Por qué cuesta:** cada rAF cambia `d`; Android `PathView.setD` (`android/.../PathView.java:30-45`) hace `PathParser.parse(d)` del trazo completo y `invalidate()` sube al `<Svg>` raíz, que redibuja tinta confirmada, geometría y rejilla cada frame. La `d` crece O(n) por frame (O(n²) en el trazo) y `pushPoint` arma `prefix`+`path` en cada evento de puntero, aunque rAF los coalesca (medido 2,1 ms acumulados/500 pts).
- **Arreglo mínimo:** mover la tinta viva a un `<Svg>` superpuesto (`position:absolute`, `pointerEvents="none"`, misma transformación) para que solo se invalide la capa viva; subir la distancia mínima a ~1,5–2 px de pantalla (`Math.max(0.8, 1.5 / v.scale)`) y separar prefijo estable + cola corta si se mantiene un solo SVG.
- **Impacto/riesgo:** trazo denso deja de redibujar todo el documento a 60 Hz; riesgo medio (alineación exacta de transformación y recorte; conservar accesibilidad del contenedor).

### P1-1 · Borrador: escaneo lineal por punto y reconciliación de todos los trazos
- **Dónde:** `domain/sketch.ts:284-316` (`hitTestStroke`/`eraseAt`), `useSketchGestures.ts:224-250` (`flushEraserQueue`), `SketchStage.tsx:130-147`.
- **Por qué cuesta:** si el borrador no toca nada recorre todos los segmentos: medido **3,99 ms escritorio por punto** en 1000×100; la cola de un frame llama `eraseAt` secuencialmente y filtra el array por cada impacto; después `applyLiveDoc` reconstruye `committedInk` (firmas `strokePathSignature` + Map por todos los trazos) y React recrea un `<SvgPath>` por trazo (hasta 5000 nodos nativos).
- **Arreglo mínimo:** caché `WeakMap<Stroke, bbox>` (incluir mitad del ancho) y rechazo por caja en `hitTestStroke`; en `flushEraserQueue` recolectar ids alcanzados en una sola pasada y filtrar una vez; en `SketchStage` caché de entrada renderizada por objeto (`WeakMap`) con firma como respaldo para undo/redo, y lotear tinta en pocos `<Path>` por color/grosor (como `EdgesLayer`).
- **Impacto/riesgo:** fallo de borrado de ~4 ms a ~0,05 ms en 1000×100; menos nodos nativos. Riesgo medio-bajo (caja debe cubrir trazos; lotes por color alteran orden si trazos de distinto color se solapan).

### P1-2 · Pan/pinch y guías re-renderizan todo el escenario del boceto
- **Dónde:** `SketchStage.tsx:288-289` (`<G transform>` calculado en JS), `:299-333` (mapas de rejilla/tinta/geometría en JSX), `useSketchViewport.ts:50-61` (`setView` por evento), `useSketchGestures.ts:336-349,494-495`, `useSketchInstruments.ts:89-98` (guías por `setState`).
- **Por qué cuesta:** cada movimiento de mano/pinza/regla/compás re-renderiza `SketchEditorScreen` y `SketchStage`; aunque los `useMemo` conservan arrays, JSX recorre y recrea elementos de todos los trazos/elementos y el `<Svg>` se invalida; `committedGeometry` (`:148-151`) recalcula `elementPath` de todos los elementos al arrastrar uno (`applyLiveDoc` cada rAF).
- **Arreglo mínimo:** extraer hijos `memo` (`CommittedInkLayer`, `CommittedGeometryLayer`, `GridLayer`) con props estables para que solo cambien `G` y guías; cachear `elementPath` por objeto (`WeakMap`); coalescer `applyView` y guías en rAF; después, animar `transform`/`matrix` del `G` en UI thread y limitar el `setState` de la vista a fin de gesto o barra de zoom.
- **Impacto/riesgo:** reduce latencia de pan/zoom/guías en documentos densos (P1). Riesgo medio si se mueve la transformación a UI thread (anchos de guía `1/view.scale` deberían seguir el zoom).

### P1-3 · `CanvasSketchPreview` recarga y valida el boceto en cada montaje
- **Dónde:** `CanvasSketchPreview.tsx:16-22,24-37`; `application/attachments.ts:251-269`.
- **Por qué cuesta:** cada montaje ejecuta `loadSketchForEdit`: 2 consultas SQL (ya en conexión de lectura, correcto), lectura de archivo, `sha256Hex` (medido **42,5 ms** para 2,9 MB, síncrono en hilo JS), `JSON.parse`, `validateSketchDocument` (medido **24,2 ms** 1000×100; **5,5 ms** 200×100) y copia/normalización de puntos. El límite de densidad (`>240` elementos/`>24000` puntos, `:28`) se comprueba **después** de decodificar. Al salir y volver a la ventana de visibilidad+320 u los nodos se desmontan y repiten todo, mostrando «Boceto…».
- **Arreglo mínimo:** caché LRU de módulo (32–64 entradas) de promesas/docs por `attachmentId:version` con deduplicación de cargas en curso; opcionalmente lectura ligera de vista previa sin hash/validación completa (manteniendo hash+validación en edición/exportación) o conteos persistidos para descartar bocetos densos antes de leer.
- **Impacto/riesgo:** evita decenas–cientos de ms por remontaje y el parpadeo; riesgo bajo (invalidar por `version`, memoria acotada); saltar el hash cambia la garantía de integridad solo para vista previa.

### P1-4 · Historial del boceto clona todo el documento en cada confirmación/undo
- **Dónde:** `useSketchDocument.ts:280-283,321-341`; `domain/sketch.ts:59-67`.
- **Por qué cuesta:** `cloneSketch` copia cada punto; medido **4,9 ms** (1000×100) y **49 ms** (5000×100) por trazo confirmado y por undo/redo en escritorio. El contrato actual es inmutable (no hay mutaciones in-place de `doc.strokes`/`points`; solo `LiveInkStore` es mutable).
- **Arreglo mínimo:** apilar referencias (`undoStackRef.current.push(snapshot)`; redo `push(docRef.current)`) y reservar `cloneSketch` para exportación/`packService`; opcional `Object.freeze` en desarrollo/tests.
- **Impacto/riesgo:** elimina picos de decenas de ms al levantar el lápiz/deshacer; riesgo bajo-medio (verificar que ningún flujo futuro mute el documento).

### P2 · Menores y verificaciones
- **P2 · `EdgeLabel` anima `left`/`top` por frame** (`EdgesLayer.tsx:365-377,754-790`): usar `transform: translateX/Y` con base estable; solo afecta a etiqueta de foco/sugerencia.
- **P2 · Lote de marcadores reconstruye `d` en cada bucket de zoom** (`EdgesLayer.tsx:299,318-330,460-473`; 40 pasos): medido 0,32 ms por los 40 buckets con 300 marcadores en escritorio; el coste real es `PathParser.parse` nativo en cada bucket `[verificar]`. Opcional: 24 buckets o reducir a `strokeWidth` animado (P0-1).
- **P2 · Resumen (`overview`) dibuja un `<SvgPath>` con `vectorEffect` por ruta** (`CanvasStage.tsx:76-92`): agrupar por ancho redondeado en pocos paths; en `SketchStage.tsx:299-308` unir la rejilla (≈42 `<Line>`) en un `<Path>`.
- **P2 · Anchos y bounds repetidos:** `strokeRenderWidth` recorre todos los puntos para la presión media y se llama en `SketchStage` (cada cambio de doc), `SketchPreview`, `CanvasSketchPreview` (dos veces: bounds y render) y `sketchBounds` (`domain/sketch.ts:191-202,228-250`); `buildStrokePath` (`:172-189`) formatea cada coordenada con `formatNumber`. Cachear ancho y bounds por trazo; combinar el escaneo de densidad y `sketchBounds` de `CanvasSketchPreview:28-29` en una pasada.
- **P2 · `snapTargetsFor` y `eraseAt` reconstruyen/escanean todo por frame con rejilla activa** (`useSketchGestures.ts:188-206`; `sketchSnapTargets` medido 0,22 ms/1000×100).
- **Verificado correcto:** `<Svg>` de aristas y escenario acotado al viewport (`EdgesLayer.tsx:637`; `SketchStage.tsx:288`; `CanvasStage.tsx:77`), sin bitmaps proporcionales al mundo; `EdgesLayer` reutiliza `route.d` y lotes cuando cambia el bucket de cámara (`:537-625`); `useCameraMatrix` no lee shared values en render y solo asigna un array de 6 números por frame; `CanvasSketchPreview` y `SketchPreview` no abusan de `non-scaling-stroke`; `SketchStage` calcula grosores `1/view.scale` (sin `vectorEffect`).

## 5–10 victorias rápidas de un solo archivo

1. `SketchPreview.tsx` — `memo` + `WeakMap` de `d`/ancho + `useMemo` de viewBox; elimina reconstrucción de ~6–12 ms por pulsación.
2. `NativeMediaBlock.tsx` — `useMemo` de `paddedSketchBounds` y `memo` con comparador; evita bounds O(puntos) por teclado.
3. `useSketchDocument.ts` — dejar de clonar snapshots en undo/redo; elimina 4,9–49 ms por trazo/undo.
4. `EdgesLayer.tsx` — quitar `vectorEffect` de lotes de líneas/markers y animar `strokeWidth = base/z`; elimina clonado+bounds nativos por frame.
5. `EdgesLayer.tsx` — `EdgeLabel` con `transform` en vez de `left/top`.
6. `domain/sketch.ts` — bbox cacheado + rechazo en `hitTestStroke`/`eraseAt`; borrado fallido de 4 ms a <0,1 ms.
7. `useSketchGestures.ts` — cola del borrador en una pasada y distancia mínima en pantalla (1,5 px) para la pluma.
8. `SketchStage.tsx` — hijos `memo` para tinta/geometría/rejilla y tinta viva en `<Svg>` superpuesto (dos micro-tareas separadas).
9. `CanvasSketchPreview.tsx` — caché LRU por `attachmentId:version` y una sola pasada densidad+bounds.
10. `CanvasStage.tsx` — agrupar `overviewRoutes` por ancho; `SketchStage.tsx` — rejilla en un `<Path>`.

## Pendiente de dispositivo / release
- Perfilar frame time (JS vs UI) en pan/pinch con dense-300 y en boceto de 1000–5000 trazos: coste real de `non-scaling-stroke`, `PathParser.parse` por frame de tinta y reconciliación Fabric de `<SvgPath>`.
- Medir en Hermes la concatenación de `buildStrokePath`/`LiveInkStore` (en V8 las cuerdas lo favorecen; en Hermes puede ser O(n²)) y el coste de `sha256Hex`/`validateSketchDocument` en apertura de notas con boceto denso.
- Confirmar que la caché de paths por objeto no se invalida ni filtra bytes entre espacios/versiones.
