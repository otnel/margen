# Pipeline de medios del editor — auditoría de rendimiento

Revisión de solo lectura de `src/` (2026-12-16), sin editar código ni pruebas. Alcance: adjuntos y bocetos en la nota, `useNoteMedia`, `NativeMediaBlock`, `SketchPreview`, `ImageViewer`, `attachments`/`fileStore` y escaneos de tokens. Complementa `docs/perf/sketch.md`, `svg-render.md` y `editor-typing.md`; se prioriza lo específico de medios y se cruzan los solapamientos.
Verificado: `npx tsc --noEmit` limpio; `bun test tests/unit/document-media.test.ts media-interaction.test.ts extra-media-tokens.test.ts geometry-sketch.test.ts sketch-revision.test.ts` → 84 pass / 489 expectativas.
Cifras: microbenchmarks en escritorio (Bun 1.4.4) sobre documentos sintéticos; **no certifican dispositivo** (Hermes, SQLite y fsync suelen ser varias veces más lentos; `[verificar]` en release).

## Medición (ms, p50 / p95)

| Caso | Medido |
|---|---|
| `findMediaRanges` 50k chars sin medios / con guarda `includes('![margen]')` | 0.22 / 0.36 → 0.008 / 0.013 |
| `findMediaRanges` 200k chars sin medios / con guarda | 0.53 / 0.79 → 0.037 / 0.040 |
| Trabajo de medios por tecla, 50k con 5 medios y uno seleccionado | 3.4 / 5.5 (`buildFlow` 0.37, `resolveAnchorBlock` 0.62, ~10 escaneos 1.5, `moveMediaBlock`×2 0.93) |
| Igual, 200k | ~10 / ~16.6 por tecla |
| Render `NativeMediaBlock`+`SketchPreview` 300×120 (36k pts): bounds+anchos+paths / solo caché | 10.9 / 12.9 → 0.006 / 0.008 |
| Igual, 100×60 (6k pts) | 1.67 / 2.46 |
| Boceto 300×120: JSON bonito 3.64 MB / compacto 1.68 MB; serializar+UTF-8 | 34.0 / 15.3 |
| `JSON.parse` bonito; `sha256Hex` bonito / compacto | 4.76; 39.4 / 18.6 |
| `loadSketchForEdit` 300×120 (decode+hash+parse, sin validate): bonito / compacto | 45.5 / 22.3 (+2.1 `validateSketchDocument`) |
| `utf8Encode` compacto 1.68 MB / `TextEncoder` | 13.75 / 0.12 |
| `cloneSketch` 36k pts | 0.98 / 4.60 |

## P0 — frame o hilo JS bloqueado

### P0-1 · Redimensionar un boceto reconstruye todos sus paths en cada evento
- **Dónde:** `src/features/editor/NativeMediaBlock.tsx:67-80,162-178`; `src/features/sketch/SketchPreview.tsx:44-50,74-88`.
- **Coste:** `onPanResponderMove` llama `setDraftScale` por evento; cada render recalcula `paddedSketchBounds`, `strokeRenderWidth` (suma presión de todos los puntos), `displayInkColor` y `buildStrokePath` de **todos** los trazos. Medido 10.9 ms p50 / 12.9 p95 para 300×120 solo en JS, más reconciliación de N `<Path>`; supera 16.67 ms por frame. Cualquier tecla o selección que re-renderice el bloque paga lo mismo (ver P1-2).
- **Arreglo:** `useMemo` de bounds por `sketchDoc`; en `SketchPreview` memoizar el modelo `doc.strokes.map(s => ({ id, d: buildStrokePath(s.points), width: strokeRenderWidth(s) }))` con dependencia `[doc.strokes]` (el color/foreground se aplica al pintar), envolver `SketchPreview` y cada fila `Path` en `React.memo` comparando primitivos, y en resize coalescer a rAF actualizando solo cuando cambie `Math.round(mediaWidth * scale)`.
- **Impacto / riesgo:** JS de ~11 ms a ~0.05 ms por render; resize, tecleo y vista previa fluidos. Riesgo bajo (claves por array de trazos; incluir `foreground`/`inkOverride` y `minStrokeWidth` en el color/grosor renderizado).

### P0-2 · Carga y guardado de bocetos: JSON inflado, encode JS y 3–4 SHA-256
- **Dónde:** `src/application/attachments.ts:182-184,203,227,258-261,274-289`; `src/infrastructure/files/fileStore.ts:106-119`; `src/domain/sketchRevision.ts:31-37`; detalle en `docs/perf/sketch.md` §2,§8.
- **Coste:** `sketchSourceJson` usa `null, 2` (3.64 MB vs 1.68 MB a 36k pts). Guardar ejecuta `JSON.stringify` bonito + `utf8Encode` (13.8–34 ms) + `sha256Hex` en `writeBytes`, en verificación de `bytes` y del archivo releído (39.4 ms cada pasada bonita); `createSketchForNote` añade otra. Abrir ejecuta `readBytes` + `sha256Hex` + `JSON.parse` + `validateSketchDocument` (45.5+2.1 ms medidos, bloqueantes en hilo JS). Con varios bocetos o bocetos densos el hitch cae al abrir la nota y tras el debounce de guardado.
- **Arreglo:** serializar compacto (`JSON.stringify(payload)` sin indentación); usar `TextEncoder` si está disponible (ya se usa `TextDecoder`) o preasignar `Uint8Array` sin `number[]`; calcular el hash de `bytes` una vez y reutilizarlo, y verificar el archivo releído comparando bytes (`bytes` vs `saved`) o con `File.digest('SHA-256')` nativo en `fileStore` en vez de re-hashear; conservar un solo hash de integridad en `loadSketchForEdit`.
- **Impacto / riesgo:** archivo −54%; guardado y apertura ~2–3× más rápidos (est. 95→~30 ms a 20k pts; 45→~24 ms a 36k en escritorio). Riesgo medio: sigue siendo JSON válido; ajustar dobles de `sketchRevision` y verificar `TextEncoder`/digest nativo en Hermes; no relajar la detección de corrupción.

### P0-3 · Escaneos de tokens multiplicados por pulsación cuando hay un medio seleccionado
- **Dónde:** `src/domain/mediaTokens.ts:53-64,176-193`; `src/features/editor/screen/useNoteMedia.ts:133-142`; `src/features/editor/screen/useNoteDocument.ts:344-351,378`; `src/features/editor/screen/EditorFooterBar.tsx:62-69`; `src/features/editor/mediaInteraction.ts:25,47-48`; `src/features/editor/editorFlow.ts:20`; `src/features/editor/anchorRecovery.ts:43,81-86` (pipeline base en `editor-typing.md`).
- **Coste:** por tecla se ejecutan `retainedMedia` + `selectedMedia` + `rememberMedia` + `buildFlow` + `editableTextRanges`/ancla + `moveMediaBlock` ×2 (cada uno recorre bloques, `markdownRanges` y dos `signature` con `findMediaRanges`). Medido 3.4/5.5 ms p50/p95 a 50k y ~10/16.6 ms a 200k solo en la parte de medios (escritorio); en notas sin medios los escaneos también se ejecutan.
- **Arreglo:** guarda exacta `if (!body.includes('![margen]')) return []` al inicio de `findMediaRanges` (el token siempre contiene ese literal); derivar `referencedAttachmentIds` una sola vez por versión del cuerpo y compartirlo entre `retainedMedia`, `selectedMedia` y `rememberMedia` (o actualizar incrementalmente con el texto insertado); calcular disponibilidad de mover con un único `documentBlocks`; en `resolveAnchorBlock`, omitir `editableTextRanges` cuando el ancla directa cae dentro de un bloque válido usando un chequeo local.
- **Impacto / riesgo:** guarda 27× a 50k y 14× a 200k en notas sin medios; compartir el conjunto recorta ~60–70% del resto; el p95 a 200k deja de rozar el frame. Riesgo bajo en la guarda; medio en ancla incremental (cubrir `editor-anchors` y medios repetidos).

## P1 — latencia de interacción

### P1-1 · `refreshAttachments` en foco: doble consulta, geometría parseada para `updatedAt` y estado en dos olas
- **Dónde:** `src/features/editor/screen/useNoteMedia.ts:144-211,213-216`; `src/infrastructure/db/repositories/sketches.ts:71-104`.
- **Coste:** por cada foco con K bocetos: `listAttachments`; luego `getSketchRecord` por boceto —que ejecuta JOIN **y** `SELECT geometry_elements` + `JSON.parse`/`sanitizeElement` de todo (`sketches.ts:81-89`)— solo para leer `meta.updatedAt`; después `loadSketchForEdit` repite las dos consultas para el boceto cambiado/nuevo. Además `setAttachments` (149) se aplica antes de `setSketchDocs` (192): el bloque pinta «Boceto no disponible» y salta al dibujo (dos commits y cambio de altura). `setAttachments(list)` y `setSketchDocs(docs)` siempre crean referencias nuevas aunque no cambie nada → re-render de todos los medios. La caché es por instancia del hook: al volver a entrar a la nota se recargan y decodifican todos los bocetos.
- **Arreglo:** consulta única de metadatos (`SELECT attachment_id, updated_at FROM sketches JOIN ... WHERE note_id = ?`) y un `loadSketchForEditCached(id, updatedAt)` que solo lea/decodifique si cambió; aplicar lista y docs en el mismo commit (o conservar un estado `pending` para mostrar «Cargando boceto…»); reutilizar las referencias anteriores si la lista/el mapa son equivalentes; compartir la caché decodificada con `CanvasSketchPreview` y el editor de boceto.
- **Impacto / riesgo:** elimina K parseos de geometría y K consultas duplicadas por apertura/retorno; evita parpadeo, layout shift y renders inútiles; ahorro de decenas de ms con varios bocetos. Riesgo bajo-medio (invalidación por `updatedAt`; conservar tokens pendientes y recuperación de medios).

### P1-2 · `renderMedia` recrea props y `NativeMediaBlock` no está memoizado
- **Dónde:** `src/features/editor/InlineMarkdownEditor.tsx:213-236,241-270`; `src/features/editor/screen/useNoteMedia.ts:464-495`; `src/features/editor/NativeMediaBlock.tsx:32-35`; `src/app/nota/[id].tsx:157-161`.
- **Coste:** con rango activo, `before`/`after` se recalculan en cada cambio de cuerpo o selección y `renderFlow` invoca `renderMedia` por cada bloque de medio: hace `attachments.find` (O(A)), crea `onSelect/onOpen/onRemove/onWidthChange` inline nuevos y un elemento `NativeMediaBlock` nuevo. Al no estar memoizado, todas las imágenes (con `source` nuevo) y bocetos (P0-1) se re-renderizan por tecla, selección o cambio de tema; `renderMediaReadOnly` tiene el mismo patrón en vista previa.
- **Arreglo:** `React.memo(NativeMediaBlock)` con comparador explícito (`attachment.id`/referencia, `sketchDoc`, `widthScale`, `mediaWidth`, `theme`, `selected`, `readOnly`, callbacks); en `useNoteMedia` usar `Map` id→adjunto y cachear handlers estables por id (que llamen a los `useCallback` vigentes vía ref) para que las props no cambien; conservar referencias de `attachments`/`sketchDocs` cuando no cambian (P1-1).
- **Impacto / riesgo:** notas con medios dejan de re-renderizar hijos pesados en cada pulsación/selección y al alternar vista previa. Riesgo bajo-medio (el comparador debe respetar accesibilidad y acciones; probar cambio de ancho/selección/tema).

### P1-3 · Imagen y `ImageViewer`: URI recomputada, ratio perdido, subárbol siempre construido
- **Dónde:** `src/features/editor/NativeMediaBlock.tsx:37-43,63-84,215-225`; `src/features/editor/screen/ImageViewer.tsx:46-74,83-152`; `src/app/nota/[id].tsx:212`.
- **Coste:** `relativeToUri(attachment.localUri)` (valida ruta y crea `File`/`Directory`) y `source={{ uri }}` se rehacen en cada render; `PanResponder` se recrea cuando cambia `onWidthChange` (closure inline de P1-2); `ratio` arranca en 1.5 y se pierde al remontar (abrir nota, alternar vista previa) → reflujo de altura cuando llega `onLoad`. `ImageViewer` se ejecuta en cada render del editor (incluido teclado) y construye su subárbol `Modal` aunque `mounted === false`; tras cerrar conserva `shown` con su `<Image>`. Al abrir el visor no se declara `cachePolicy`/`priority`.
- **Arreglo:** `useMemo` para `uri`, `source` y estilo; caché de módulo `Map<localUri, ratio>` para inicializar `imageStatus`; callbacks `onLoad/onError` estables; `PanResponder` con refs y rAF-coalescing en `setDraftScale`; en `ImageViewer`, salir con `if (!mounted) return null` después de los hooks, `memo`, `source` memoizado, `cachePolicy="memory-disk"` y `priority="high"`; `onShare` estable en `[id].tsx`.
- **Impacto / riesgo:** menos JS por render/tecla; el visor reutiliza la imagen ya decodificada; sin salto de layout al cargar imágenes. Riesgo bajo (conservar `accessibilityRole`/labels y el fundido con Reduce Motion).

### P1-4 · Adjuntar, retirar y purgar: refresco completo, chequeos duplicados e IO síncrono
- **Dónde:** `src/features/editor/screen/useNoteMedia.ts:235-276,278-318,342-384`; `src/application/attachments.ts:113-123`; `src/infrastructure/files/fileStore.ts:79-92,160-176,308-311`.
- **Coste:** tras adjuntar imagen/archivo se llama `refreshAttachments()` (P1-1: re-lista adjuntos y todos los bocetos) aunque solo se añadió un adjunto; `purgeMedia` hace `flushSave` + `removeAttachment` + `refresh`; `addPickedAttachment` comprueba espacio dos veces (preflight y `copyPickedFile`); `allocateAttachmentPath` consulta existencia síncrona; `ensureAppDirs` (llamado desde `ensureParent`) ejecuta un barrido recursivo síncrono de temporales la primera escritura de cada 10 min; `deleteRelativeFiles` borra síncrono. No medido en dispositivo: el coste de IO real está pendiente.
- **Arreglo:** al adjuntar, actualizar el estado local con el `created` y no refrescar bocetos (reservar el refresco para el regreso del editor de boceto); pasar `checkSpace: false` a `copyPickedFile`; diferir la limpieza de temporales y el borrado de revisiones antiguas a un idle/`setTimeout` tras el primer frame; cachear `Sharing.isAvailableAsync` por sesión.
- **Impacto / riesgo:** reduce la latencia percibida al adjuntar/eliminar y evita picos de IO en JS. Riesgo bajo (mantener transacciones, tokens pendientes y la regla de no borrar temporales recientes).

## P2 — pulido

- **P2-1 · Historial de boceto clona todo el documento** (`useSketchDocument.ts:280-282,321-341`; `sketch.ts:59-67`): `cloneSketch` mide 0.98/4.60 ms a 36k pts por trazo/undo y multiplica memoria (40 entradas). Como los documentos se tratan como inmutables, apilar referencias o copia superficial; ver `docs/perf/svg-render.md` P1-4 y `sketch.md` §4. Riesgo medio (verificar inmutabilidad).
- **P2-2 · `CanvasSketchPreview` recarga y decodifica en cada montaje** (`CanvasSketchPreview.tsx:16-37`): cada nodo de boceto que vuelve a montarse (paneo con ventana) repite `loadSketchForEdit` (DB + archivo + hash + parse + validación). Caché LRU de módulo por `attachmentId:version` con deduplicación de promesas en curso; ver `svg-render.md` P1-3. Riesgo bajo (invalidar por `version`, acotar memoria).
- **P2-3 · Escáner de líneas y anchos repetidos** (`mediaTokens.ts:176-193`; `NativeMediaBlock.tsx:162`; `SketchPreview.tsx:79`): `scanDocumentLines` asigna regex/objetos por línea; una versión con bucle `indexOf` midió ~12–29% menos (0.145→0.127 ms a 50k; 0.548→0.391 a 200k), subordinada a la guarda de P0-3. `paddedSketchBounds`/`strokeRenderWidth` se recalculan aunque `doc` no cambie; cachear en el modelo de P0-1.

## Ya verificado (no repetir)

`SketchStage` ya cachea `d` por firma de trazo (`SketchStage.tsx:130-147`); `CanvasSketchPreview` memoiza el dibujo y limita densidad (`:24-37`); `refreshAttachments` protege contra respuestas obsoletas con `seq` (`useNoteMedia.ts:145,148,162,184`); `ImageViewer` anima opacidad en UI thread con Reanimated (`:76`); los tokens de medio se insertan/retiran preservando bytes y fences (`mediaTokens.ts`). Pan/zoom, borrador y render SVG del boceto están en `docs/perf/sketch.md` y `svg-render.md`.

## Victorias rápidas (micro-tareas de un archivo)

1. `src/domain/mediaTokens.ts`: salida temprana en `findMediaRanges` si `!body.includes('![margen]')` → 27× a 50k y 14× a 200k en notas sin medios. Riesgo bajo.
2. `src/features/sketch/SketchPreview.tsx`: memoizar modelo de trazos + `React.memo` (y fila `Path` memo) → ~11 ms a ~0.05 ms JS en 300×120. Riesgo bajo.
3. `src/features/editor/NativeMediaBlock.tsx`: `useMemo` de bounds/URI/`source`, ratio en `Map` de módulo, rAF + ancho entero en resize. Riesgo bajo.
4. `src/features/editor/screen/useNoteMedia.ts`: `retainedMedia` devuelve `attachments` si `!body.includes('adjunto://')`; `selectedMedia` comprueba `body.includes('adjunto://'+id)` antes de escanear; `Map` de adjuntos y handlers estables; no refrescar bocetos al adjuntar imagen/archivo. Riesgo bajo.
5. `src/application/attachments.ts`: `sketchSourceJson` compacto y `checkSpace: false` en `copyPickedFile` → −54% bytes, serializar 34→15 ms. Riesgo bajo.
6. `src/features/editor/screen/ImageViewer.tsx`: `if (!mounted) return null` tras hooks, `source` memoizado, `cachePolicy="memory-disk"` y `priority="high"`. Riesgo bajo.
7. `src/domain/sketchRevision.ts`: comparar bytes releídos con `bytes` en vez de segundo `sha256Hex(saved)` → un hash menos (18.6–39 ms a 36k pts). Riesgo medio-bajo (conservar detección de corrupción y tests).
8. `src/features/canvas/CanvasSketchPreview.tsx`: caché LRU de módulo por `attachmentId:version` con dedupe de promesa → evita recarga/decode en remontajes. Riesgo bajo.
9. `src/features/sketch/screen/useSketchDocument.ts`: snapshot por referencia/copia superficial en undo/redo en vez de `cloneSketch` → 0.98/4.60 ms→~0 y menos memoria. Riesgo medio (verificar inmutabilidad).

## Pendiente en dispositivo / release

- Medir frame time de resize de boceto y de tecleo en nota con 2–3 bocetos densos (Perf Monitor/Perfetto), y apertura de nota con bocetos (arranque hasta primer dibujo).
- Latencia real de adjuntar imagen/archivo, eliminar medio y guardar boceto con SQLite/fsync/IO nativo (`adjuntar_imagen_ms`, `guardar_boceto_ms`, `abrir_boceto_ms`), comparando antes/después de compactar el JSON.
- Verificar en Hermes que `TextEncoder` y `File.digest('SHA-256')` estén disponibles y sean más rápidos que el hash JS; si no, mantener el fallback preasignado y un solo hash.
