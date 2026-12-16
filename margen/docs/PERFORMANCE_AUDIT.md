# Auditoría de rendimiento — Margen (código actual)

Revisión de solo lectura de `src/` (2026-12-16), tras la división en `features/*/screen/`. Sin editar `src/`.
Verificado: `npm run typecheck` limpio; `bun test tests/unit` 502 pruebas / 43 archivos en verde; `bun run tests/benchmarks/spatial.ts` completado.
Otros agentes editaban el árbol en paralelo; las líneas citadas son las leídas durante la auditoría.

## Benchmark ejecutado (escritorio, Bun 1.4.4)

| Escenario | Observado |
|---|---|
| `indexNotes` 1k/10k/100k frío | 27.7 / 136.6 / 1815 ms |
| `indexNotes` caliente p50 (objetos ya en WeakMap) | 0.66 / 4.28 / 72.1 ms (p95 77.7) |
| `queryNotes` p95 1k/10k/100k | 0.028 / 0.036 / 0.152 ms |
| `groupNotes` / `groupConnections` 100k caliente | 36.7 / 117.8 ms (frío 48.4 / 155.5) |
| `buildCanvasRoutes` dense-300 caliente p50/p95 (caché) | 13.8/22.1 ms (8.5/11.3) |
| `buildCanvasRoutes` sparse-wide-1000 caliente p50/p95 | 6.8/8.3 ms (caché 6.7/7.2) |
| `buildCanvasRoutes` sparse-300-all-visible p50/p95 | 14.6/18.9 ms (caché 8.9/10.1) |

En caliente el índice reutiliza la caché por objeto; en uso real un cambio de `notes` crea objetos nuevos y paga el costo frío (≈1.8 s/100k aquí). Todo es dominio en escritorio: sin SQLite, render ni dispositivo.

## Hallazgos ordenados por impacto

### 1. Arrastre de conexión: estado JS + reconstrucción de rutas por frame
- **Dónde:** `features/canvas/screen/useCanvasConnections.ts:124-135`, `CanvasStage.tsx:99`, `useCanvasScene.ts:102-117,130-140`.
- **Por qué:** `handleConnectDragMove` hace `setConnectDrag` por movimiento (pese al rAF en `ConnectionHandle`); ese estado cambia `priorityEdgeIds` (nuevo Set recorriendo todas las aristas) y `connectPreview`, y `routes` se recalcula completo por frame: dense-300 ~8.5–14 ms escritorio (p95 22 ms) + render, cerca del presupuesto móvil. `ConnectionHandle`/`EdgesLayer` ya aceptan `previewX/previewY` (`CanvasOverlays.tsx:122-124,183-200`; `EdgesLayer.tsx:300-308,473-480`), pero `CanvasStage` no los pasa.
- **Arreglo:** SharedValues `previewX/Y` junto a la cámara, pasados a handle y capa de aristas; quitar `setConnectDrag` por movimiento (resolver destino al soltar o con rAF); no meter `connectDrag` en `priorityEdgeIds`.
- **Riesgo/esfuerzo:** bajo-medio / M. **Perfilar en dispositivo** (frame time en grafo denso).

### 2. Barra de escritura: escaneo de todo el workspace por carácter tras `@`/`#`
- **Dónde:** `features/editor/screen/EditorFooterBar.tsx:48`; `WritingBar.tsx:69-81`; `commands.ts:122-150`; `infrastructure/db/repositories/search.ts:21-34`.
- **Por qué:** la `key` de `WritingBar` incluye `trigger.query` para `@`/`#` → remonta y relanza el efecto en cada letra. El efecto depende de `context` y llama `listWritingCandidates`, que carga `SELECT id, body` de todo el espacio y recorre cada cuerpo con `noteLinks`/`deriveTitle`/`extractTerms`. Teclear `#ta` en miles de notas lanza dos escaneos completos.
- **Arreglo:** sacar `query` de la `key`; debounce 150–200 ms con id de petición; para `#` consultar `note_tags` (ya indexado, `schema.ts:13-23`) con `LIMIT`; para `@` títulos en consulta ligera o índice en memoria; cancelar el generador anterior.
- **Riesgo/esfuerzo:** bajo-medio / M.

### 3. Ruta de tecleo del editor: varios O(n) por pulsación y cascada de bloques
- **Dónde:** `editor/screen/useNoteDocument.ts:347-357`; `domain/documentOperations.ts:25-37,97-126`; `editor/screen/useNoteMedia.ts:128-137`; `editor/InlineMarkdownEditor.tsx:49-51,90-94,161-170,184-195`; `editor/sourceRanges.ts:28-31`; `editor/anchorRecovery.ts:22-25`; `editor/commands.ts:12-25`; `editor/screen/useWritingTrigger.ts:23-26`.
- **Por qué:** cada pulsación ejecuta: (a) `documentChange` comparando prefijo/sufijo completo; (b) `rememberMedia`, `retainedMedia` y `selectedMedia` con `referencedAttachmentIds(body)` (3 escaneos); (c) `buildFlow(value)` sobre todo el texto; (d) `resolveAnchorBlock` con `startsWith(prefix)`/`endsWith(suffix)` de casi el documento entero; (e) `writingTrigger` con `body.slice(0,end)` y, si hay trigger, `scanDocumentLines`. Además `FlowTextBlock` recibe `start`/`end` absolutos: al insertar, todos los bloques posteriores cambian props y se re-renderizan (`MarkdownPreview` rehace sus `Block`) aunque su markdown no cambie. `useLayoutEffect` programa 1–2 rAF de `setSelection` por pulsación.
- **Arreglo:** delta/selección nativa para historial y offsets sin escanear; anclas por offset + verificación local (o hash); set de IDs de medio incremental; comparador de `FlowTextBlock` que ignore offsets (ref con rango vigente); limitar `writingTrigger` a la línea/ventana previa; evitar rAF si la selección ya coincide.
- **Riesgo/esfuerzo:** medio-alto / L. **Perfilar**: latencia por pulsación en notas de 5k–50k caracteres.

### 4. Cualquier cambio en `notes` reconstruye índice y derivados del lienzo
- **Dónde:** `canvas/screen/useCanvasScene.ts:53,58,101,120-128`; `useCanvasGestures.ts:75-89,91-108`; `useCanvasActions.ts:278-290`; `domain/knowledge.ts:45-75`.
- **Por qué:** arrastrar/mover/medir altura hace `setNotes` con array nuevo → `indexNotes` sobre todas las notas, `canvasEdges` (reparsea Markdown con `noteLinks` de cada nota con `nota://`), `allocateConnectorPorts` sobre todo el grafo (`spatial.ts:263-289`) y hash O(N) de `routeRevision`. Al montar, cada `onLayout` con diff ≥2.5 u dispara `setNotes`; 30–140 nodos visibles = 30–140 reindexados (≈72 ms calientes a 100k, primero 1.8 s). `refreshGraph` en cada foco (`useCanvasSession.ts:162-211,240-243`) sustituye todos los objetos.
- **Arreglo:** índice incremental (mover/borrar/insertar solo la nota afectada en celdas y `rects`); fusionar `canvasEdges` solo para la nota cambiada; `portOffsets` por nota o solo aristas incidentes; batchear alturas en un rAF/setNotes; `refreshGraph` diferencial reutilizando objetos sin cambios.
- **Riesgo/esfuerzo:** medio / L. **Perfilar** en dispositivo a 10k (arrastre y apertura).

### 5. `findFreeSpot` recorre y compone todas las notas en cada tap libre / creación
- **Dónde:** `canvas/layout.ts:47-67`; usos en `useCanvasGestures.ts:153` y `useCanvasActions.ts:85,94,105,350`.
- **Por qué:** recorre todas las notas y llama `composeNote` antes incluso de comprobar solapamiento en X (línea 60 antes de 67). Crear nota bloquea el hilo JS proporcional al espacio.
- **Arreglo:** consultar `spatialIndex.rects`/`queryNotes` en una ventana alrededor del punto; parámetro opcional de índice manteniendo firma.
- **Riesgo/esfuerzo:** bajo / S-M.

### 6. Exportación: O(N) por render/tap y empaquetado síncrono
- **Dónde:** `export/ExportSheet.tsx:113-117,133-138,173-186`; `infrastructure/export/packService.ts:87,96,307,395`; `export/zipService.ts:39`.
- **Por qué:** al abrir se derivan resúmenes de todas las notas; cada checkbox filtra `includedNotes`/`includedEdges` y `stats` recorre las incluidas llamando `estimateTokens` al cuerpo completo. Exportar una nota carga igual todo el grafo y todos los adjuntos. `zipSync`/`unzipSync`/`buildContextPack` corren en el hilo JS (bloqueo sin progreso granular). Import: `filter(a => a.noteId === item.id)` y `find(a => a.id === item.id)` dentro de bucles → O(N·A).
- **Arreglo:** resúmenes solo de candidatas visibles o cacheados por nota; contadores incrementales al alternar; SQL por IDs para notas/aristas/adjuntos; mapas por id en import; worker/streaming a medio plazo.
- **Riesgo/esfuerzo:** bajo / M (worker: L). **Perfilar** memoria/bloqueo UI en espacio mediano.

### 7. Vista resumen: agrupación y rutas O(N+E)
- **Dónde:** `canvas/screen/useCanvasScene.ts:144-145,169-188`.
- **Por qué:** entrar en `overview` o cambiar `notes`/`edges` ejecuta `groupNotes` + `groupConnections` sobre todo el corpus (36.7 + 117.8 ms a 100k/200k aquí) y `overviewRoutes` recorre todas las aristas agrupadas; por cada par visible arma obstáculos con todos los marcadores visibles y `RouteCache` no aplica.
- **Arreglo:** reutilizar agrupaciones entre entradas/salidas con histéresis; filtrar aristas por marcadores visibles antes de rutear; índice de obstáculos una vez por render; clústeres persistidos por celda (F14).
- **Riesgo/esfuerzo:** medio / M. **Perfilar** en móvil.

### 8. Lista accesible y búsqueda: cálculo completo y listas no virtualizadas
- **Dónde:** `outline/OutlineSheet.tsx:60-62,107-155,169-185`; `outline/outlinePresentation.ts:16-57`; `search/SearchSheet.tsx:142-145,174`; `search/searchPresentation.ts:5-12,54`; `components/ModalSurface.tsx:191-199`.
- **Por qué:** la lista accesible deriva resumen de todas las notas y ordena todo antes de paginar 60; notas/aristas viven en un `ScrollView` sin virtualización (no hay `FlatList` en el proyecto). «Mostrar más» y «Cargar más resultados» acumulan filas sin límite. La paginación no abarata la apertura.
- **Arreglo:** calcular entradas solo de la página o paginar por cursor SQL; `FlatList` dentro de la hoja o limitar páginas; en búsqueda acotar páginas cargadas.
- **Riesgo/esfuerzo:** medio / M. **Perfilar** memoria y apertura.

### 9. SQLite en rutas calientes y arranque
- **Dónde:** `infrastructure/db/database.ts:137-184,186-201,82-110`; `repositories/notes.ts:68-131`; `repositories/sketches.ts:60-85`; `db/schema.ts:197-227,249-259`; `repositories/search.ts:36-54,87-93`; `editor/screen/useNoteEditorHandlers.ts:198`.
- **Por qué:** cada arranque `verifyAndBackfillFts` carga todas las filas de `notes_fts` en un Map y recorre todas las notas; el backfill de etiquetas recorre todos los cuerpos. Cada `saveNote` relee la fila completa y borra/reinserta FTS y etiquetas una a una. `getSketchRecord` usa `runWrite` (cola de escritura) para leer. Búsqueda y `loadWorkspaceGraph` ejecutan subselects `ROW_NUMBER()` sobre `attachments` de todo el espacio en cada consulta. `openConnect` carga el grafo completo; el respaldo LIKE y `legacyTagSearch` escanean todos los cuerpos.
- **Arreglo:** marcador/`user_version` y verificación FTS acotada o diferida; inserción FTS/etiquetas en lote; leer bocetos con la conexión de lectura; índice/columna agregada de adjuntos por nota (o `workspace_id` líder en índices); `openConnect` carga solo nota y vecindad/títulos.
- **Riesgo/esfuerzo:** medio / M. **Perfilar** con SQLite real: arranque, guardado p95, búsqueda.

### 10. Gestos del boceto: JS y re-render SVG por movimiento
- **Dónde:** `sketch/screen/useSketchGestures.ts:189-197,245-249,391-392,397-398,452-455`; `SketchStage.tsx:105-113`; `useSketchViewport.ts:45-53`; `useSketchDocument.ts:216-225`; `application/attachments.ts:272-296`; `sketch/screen/liveInk.ts:84-104`.
- **Por qué:** el lápiz está bien aislado (solo `SketchLiveInkLayer` por rAF), pero el borrador llama `applyLiveDoc` por movimiento → `doc.strokes` nuevo → `SketchStage` reconstruye `buildStrokePath` de todos los trazos y re-renderiza el SVG. Mover geometría, pan (`hand`) y pinza (`applyView`) hacen `setState` por evento, re-render JS completo (sin Reanimated). Cada trazo confirmado encola una escritura nueva (JSON + SHA-256 + transacción) sin debounce.
- **Arreglo:** pan/zoom con transformación Reanimated; caché de ruta SVG por id de trazo y no reconstruir las no afectadas por borrador; borrado en rAF/lote; debounce de persistencia 300–500 ms manteniendo cola serializada y vaciado al salir; ruta viva incremental si hace falta.
- **Riesgo/esfuerzo:** medio / M-L. **Perfilar** en dispositivo (tinta/borrador, FPS en boceto denso).

### 11. Menores / correctitud y memoria
- **Cámara:** snapshot cuantizado cada 128 u y bucket de zoom (`useCanvasCamera.ts:56-66`) evita puente por frame; pero `screenRect`/`routeRevision` reconstruyen `routes` en cada bucket (`useCanvasScene.ts:130-140`), ~8.5–14 ms en vista densa. Subir umbral o recalcular solo al cambiar el conjunto visible.
- **`hitContextRef`:** se actualiza en `useEffect` pasivo (`useCanvasScene.ts:141-142`); un tap inmediato tras cambiar cámara/notas puede usar índice/rutas previos. Usar `useLayoutEffect`.
- **`NoteNode`:** gesto recreado cuando cambian callbacks (`connectMode` afecta `handleNoteOpen`; `NoteNode.tsx:104-177`); cada nodo montado (≤140) tiene `useAnimatedReaction` sobre `dragId` (`:72-80`), solo inicio/fin. Aceptable; vigilar en dispositivo.
- **`useSketchExport`:** si `onPreviewReady` no dispara, la promesa (`useSketchExport.ts:67-71`) queda colgada y `exporting` atascado; añadir timeout/finally.
- **`EditorFooterBar.tsx:74-75`:** con medio seleccionado ejecuta `moveMediaBlock(doc.body,…)` dos veces por render (incluido cada tecleo); memoizar por `(body, selected.id)`.
- **Cachés acotadas:** `markdownCache.ts:3-21` (200), `CANVAS_TEXT_CACHE` 1000 (`composition.ts:29-31`), `COMPOSITION_TEXT_CACHE` 5000 (`composition.ts:170-171`), `RouteCache` 2048 (`spatial.ts:425-462`; `retain` existe y no se llama: las claves viejas salen solo por LRU).
- **Limpieza verificada:** timers/listeners limpios en `useCanvasState.ts:105-108`, `useCanvasGestures.ts:49-55`, `useNoteDocument.ts:281-309`, `SearchSheet.tsx:74`, `Toast.tsx:153-155`, `SketchStage.tsx:41-44`, `useHardwareBack.ts:22-28`. Contextos `Toast`/`Dialog` y `useTheme` memoizados (`Toast.tsx:157`, `Dialog.tsx:101`, `theme.ts:46-49`): sin rerender de árbol completo por contexto.
- **Guardado del editor:** `useNoteDocument.ts:188-237` serializa con un worker y drena cambios; `flushSave`/`deleteCurrentNote` esperan al worker. Sin carrera evidente; borde: cambio de `noteId` en la misma instancia deja un debounce con closure anterior.

## Pendiente de perfilado en dispositivo (no medido aquí)
- Frame time/jank en pan, pinza, arrastre de nota y de conexión con 140 nodos y ~900 aristas (Android gama media).
- Latencia por pulsación en notas de 5k–50k caracteres y con `@`/`#` en espacios de 1k–10k notas.
- Apertura de lienzo, lista accesible, búsqueda y exportación con SQLite/archivo reales; memoria RSS en 1k/10k/100k.
- Latencia de tinta/borrador, FPS de pan/zoom y consumo en bocetos densos.
- Guardado p95 (texto y boceto) incluyendo fsync/SHA-256 y cola de escritura.
