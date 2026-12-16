# Arranque, shell y proveedores — auditoría de rendimiento

Revisión de solo lectura (2026-12-16) de `src/app/_layout.tsx`, rutas `src/app/*`, `design/theme.ts`, `components/*`, `features/canvas/screen/*` y `infrastructure/db/database.ts`. No se editó `src/` ni `tests/`. Las líneas citadas son las leídas en el árbol actual (otros agentes editan en paralelo). Complementa `PERFORMANCE_AUDIT.md` y los demás `docs/perf/*.md`; aquí se prioriza lo específico de arranque, splash, proveedores, shell y apertura de rutas.

## Medición propia (escritorio, Bun 1.4.4, agentes concurrentes)

| Medición (cuerpos sintéticos en memoria; no mide SQLite/render ni dispositivo) | Observado |
|---|---|
| `noteStats` / `noteLinks`, nota de 57 189 caracteres (300 secciones), 4 corridas | 9,2–31,1 ms / 4,2–14,6 ms **por llamada** |
| `outlineFromBody`, 71 489 caracteres / 400 encabezados, 4 corridas | 3,2–7,8 ms por llamada |
| `indexNotes` 10k frío / caliente (mismo conjunto) | 803 ms / 27 ms (1k frío: 364 ms; incluye JIT y composición fría) |
| `canvasEdges` 10k notas (20 % con `nota://`, 5k aristas manuales) | 33,5 ms / 4,3 ms (1k) |
| `evaluateLens('explorar')` con `drawnEdges` ya calculado, 10k | 44,7 ms / 6,4 ms (1k); incluye otro `canvasEdges` + Sets |

Los absolutos varían con la carga de la máquina; el benchmark oficial de `docs/BENCHMARKS.md` y `docs/perf/canvas-gestures.md` da `indexNotes` 10k frío 136–383 ms y caliente ~6–9 ms. Usar el orden de magnitud, no el decimal.

## P0 — bloquea el primer frame o cada pulsación

**P0-1 · El arranque visible espera reparación/backfill de la cola de escritura.**
- **Dónde:** `src/infrastructure/db/database.ts:376-416` (programa `repairFts`/`backfillNoteTags` con `setTimeout(..., 0)` encadenado a `writeQueue`), `src/features/canvas/screen/useCanvasSession.ts:126-154` (`await setSetting('activeWorkspaceId', ws.id)` en la línea 137 antes del `finally` que quita `loading`).
- **Por qué cuesta:** tras una actualización, migración o versión de índice distinta, el mantenimiento de fondo ya está en `writeQueue` cuando `loadWorkspace` encola `setSetting`; el spinner de «Cargando espacio» espera a que termine todo el escaneo/backfill de notas aunque las notas ya estén cargadas (cientos de ms a segundos con miles de notas; además compite con el primer guardado/cámara).
- **Arreglo mínimo:** en `useCanvasSession.ts:137` no esperar: guardar solo si `activeWorkspaceId` difiere del ya leído y con `void setSetting(...).catch(() => {})`; en `database.ts` diferir el mantenimiento tras el primer frame/ocio (`InteractionManager.runAfterInteractions` o `setTimeout` 1500–2000 ms) y ceder entre lotes.
- **Impacto esperado:** elimina el bloqueo de arranque en instalaciones migradas (potencialmente >1 s); en arranque normal ahorra una ida y vuelta de escritura. **Riesgo:** bajo-medio (los flags `isFtsAvailable`/`isNoteTagsReady` ya existen; cubrir `db-fts`/`db-integrity`/`recovery-shell`).

**P0-2 · `ensureAppDirs()` recorre todo el árbol de datos de forma síncrona durante el boot.**
- **Dónde:** `src/app/_layout.tsx:48`; `src/infrastructure/files/fileStore.ts:79-92` (`cleanupTempFiles(..., {recursive:true})` en la primera llamada, `lastTempCleanupAt=0`), traversal síncrono `209-262` (`dir.list()`, `exists`, `lastModified`); `ensureParent` `50-53` repite `ensureAppDirs()` en cada escritura.
- **Por qué cuesta:** en el primer arranque de la sesión recorre con APIs síncronas `margen/` hasta profundidad 8 (incluye todos los adjuntos y bocetos); con miles de archivos bloquea el hilo JS antes de `ready` y antes del primer frame. Además cada escritura de archivo vuelve a consultar `root.exists` síncrono.
- **Arreglo mínimo:** mantener la creación de la raíz síncrona, pero diferir la limpieza de temporales (cola tras `ready`/ocio) y cachear `rootReady` para no repetir `exists` en `ensureParent`. Conservar la firma de `ensureAppDirs()` (el test `recovery-shell` exige una sola llamada en `_layout`).
- **Impacto esperado:** elimina un bloqueo variable de decenas a cientos de ms con muchos adjuntos; sin cambio visual. **Riesgo:** bajo (limpieza oportunista con margen de 1 h; validar tests de `files-policy`).

**P0-3 · El primer frame del lienzo compone e indexa todo el espacio aunque solo se pinten ≤140 nodos.**
- **Dónde:** `src/features/canvas/screen/useCanvasSession.ts:126-135` (`hydrateNotes` + `setNotes`), `useCanvasScene.ts:54,59,62-65,111,152-162`; `spatial.ts:135-157` (`measuredRect` → `rectForNote` → `composeNote` por nota); `lensPresentation.ts:144-160` (en `explorar` re-deriva `canvasEdges` y crea Sets de todos los ids).
- **Por qué cuesta:** `indexNotes` frío compone cada nota solo para obtener ancho/alto de rejilla (803 ms 10k en la corrida propia; 136–383 ms en benchmarks; móvil peor), seguido de `canvasEdges` (33 ms), `evaluateLens('explorar')` (45 ms, duplica el parseo de `nota://`), puertos y rutas; todo antes de mostrar la primera escena. `evaluateLens` además se recalcula al cambiar `selectedIds`, aunque la lente `explorar` no resalta nada.
- **Arreglo mínimo:** (a) indexar inicialmente con `placement.x/y`, `placement.height` almacenado (fallback 104) y cota `MAX_NOTE_COMPOSITE_WIDTH` (292) sin `composeNote`; medir/componer con precisión solo las notas consultadas/visibles (el hit-test y las rutas ya usan rect real); (b) en `useCanvasScene.ts:62`, cortocircuitar `lens === 'explorar'` con resultado constante (sets vacíos, `highlightedCount=totalCount=notes.length`) y no depender de `selectedIds`; (c) diferir el resto tras el primer pintado si hiciera falta.
- **Impacto esperado:** quita de la ruta crítica de apertura ~100–800 ms a 10k (escritorio) y evita ~20–45 ms por selección en `explorar`; detalle de rutas/puertos en `docs/perf/canvas-gestures.md` y `docs/perf/canvas-render.md`. **Riesgo:** medio en el índice aproximado (rejilla más ancha, mismo hit-test; cubrir `spatial-canvas`/`canvas-performance`); bajo en el cortocircuito de lente.

**P0-4 · `NoteInfoSheet` siempre montada calcula `noteStats` y `noteLinks` en cada tecla.**
- **Dónde:** `src/app/nota/[id].tsx:201-205` (se renderiza siempre con `visible={ui.sheet === 'note-info'}`); `src/features/editor/screen/NoteInfoSheet.tsx:45-47` (`useMemo` sin condición de `visible`).
- **Por qué cuesta:** `noteStats` recorre y parsea todo el cuerpo y ejecuta `Intl.Segmenter` sobre todas las palabras; `noteLinks` vuelve a parsear Markdown. Medido 9–31 ms + 4–15 ms por cambio de cuerpo a 57k caracteres (13–45 ms combinados) aunque la hoja esté cerrada: cada tecla de una nota larga puede superar el presupuesto de 16,67 ms por sí sola. Al abrir la nota, ese coste también ocurre en el primer render del editor.
- **Arreglo mínimo:** derivar `stats`/`links`/`statItems` solo con `visible` (conservar el último resultado durante la animación de salida), o mover el contenido a un hijo que no calcule nada cerrado. El efecto de backlinks (líneas 63-77) ya está condicionado a `visible`.
- **Impacto esperado:** −13–45 ms por tecla a 57k en escritorio (y en el primer render al abrir nota larga). **Riesgo:** bajo (tests de presentación; ver también `docs/perf/react-rerenders.md` P0-1).

## P1 — latencia de interacción y trabajos evitables

**P1-1 · Hojas ocultas del editor mantienen 4 `ModalSurface` montadas y se re-renderizan por tecla.**
- **Dónde:** `src/features/editor/screen/NoteMenuSheet.tsx:102,246,265` (3 `Sheet` siempre presentes) y `NoteOutlineSheet.tsx:26-29`; `src/components/ModalSurface.tsx:109-137,313-364` (3 `useSharedValue`, 3 `useAnimatedStyle`, `panGesture`, `useWindowDimensions`, safe-area y `useDialogHost` se ejecutan aunque `visible=false`); a diferencia de las hojas del lienzo, estas no devuelven `null`.
- **Por qué cuesta:** al abrir el editor se crean hooks/worklets nativos de 4 superficies invisibles; en cada tecla, `nota/[id].tsx` re-renderiza `NoteMenuSheet`/`NoteOutlineSheet` y con ellos las 4 `ModalSurface` (aunque `Modal` no pinte hijos), reconstruyendo estilos animados y reconciliación JS.
- **Arreglo mínimo:** puerta ligera en `ModalSurface`: un componente externo con `useState(visible)` que devuelva `null` mientras nunca se haya abierto y monte el interno solo al primer `visible=true`, manteniéndolo durante la salida y desmontándolo al recibir `onHidden`. Alternativa por archivo: `useEverVisible(visible)` en `NoteMenuSheet`/`NoteOutlineSheet`.
- **Impacto esperado:** menos coste de montaje del editor y menos trabajo por tecla; elimina suscripciones y worklets ociosos. **Riesgo:** medio-bajo (preservar animación de salida y `onHidden`; probar apertura/cierre encadenados).

**P1-2 · Secuencia de arranque duplicada, splash desincronizado y transacción de escritura en cada boot.**
- **Dónde:** `src/app/_layout.tsx:17,35-67,76-121` (`preventAutoHideAsync`; boot `initDatabase → ensureAppDirs → ensureDefaultWorkspace`; `hideAsync()` en `finally` junto a `setStatus('ready')`); `workspaces.ts:35-51` (`ensureDefaultWorkspace` abre `BEGIN IMMEDIATE`/`COMMIT` aunque exista espacio); `useCanvasSession.ts:82-95,117-155,221-243` (vuelve a consultar `listWorkspaces` y `getSetting`, llama `resetCanvasSession` con ~19 `setState` y un `Set` nuevos, y solo quita `loading` tras `setSetting`).
- **Por qué cuesta:** el splash se oculta antes de que el lienzo tenga datos; se ve el salto splash → lienzo vacío con spinner → notas. Las consultas de boot se serializan y se repiten (`ensureDefaultWorkspace`, `listWorkspaces`, `getSetting`), y `setNotes/edges/applyCamera` se confirman en un render separado de `setLoading(false)` (línea 137).
- **Arreglo mínimo:** memoizar un `bootstrap()` compartido que devuelva `{workspace, workspaces, activeId, graph, camera}` y entregarlo a `useCanvasSession` para saltar las reconsultas; como paso mínimo, lanzar `listWorkspaces`/`getSetting` en paralelo con `ensureDefaultWorkspace` y quitar el `await setSetting` (P0-1). En `_layout`, ocultar el splash cuando el primer espacio esté cargado (o al menos sin cambiar a otro spinner) y en `ensureDefaultWorkspace` leer primero en la conexión de lectura y escribir solo si no hay espacio. En la carga inicial, agrupar `setNotes/setEdges/applyCamera/setLoading(false)` en el mismo tick y evitar `resetTransient` si el estado ya es inicial.
- **Impacto esperado:** elimina varias idas y vueltas SQLite + 1–2 renders completos del lienzo y el destello splash→spinner. **Riesgo:** medio (flujo de error/reintento de `_layout` y test `recovery-shell`, que exige `hideAsync` en `finally` y una sola llamada a `ensureAppDirs()`; ajustar test si cambia el contrato).

**P1-3 · Abrir una nota desde una hoja espera 220 ms fijos antes de navegar.**
- **Dónde:** `src/features/editor/screen/sheetTransition.ts:12,15-20` (`SHEET_DISMISS_DELAY_MS = 220`); `src/features/canvas/screen/useCanvasActions.ts:68-73` (`navigateAfterSheet` espera `afterSheetClose`), `75-114` (`openNote`), `296-305` (`openSearchResult`); `SearchSheet.tsx:49` (picker directo) y `OutlineSheet` → `openOutlineNote`.
- **Por qué cuesta:** el presupuesto de «tap → editor» es ≤250 ms; la espera fija consume 220 ms antes incluso de montar la ruta y lanzar la consulta SQLite. El temporizador es conservador: la salida real de `ModalSurface` dura ~120 ms (`motionDurations.feedback`).
- **Arreglo mínimo:** resolver la espera con el `onHidden` real de la hoja (con respaldo de temporizador) y/o precargar la nota durante la espera (calentar una caché de lectura con `getNoteForEdit` antes de `router.push`, consumida por `useNoteDocument`). Mantener la secuencia para iOS (no presentar dos modales a la vez).
- **Impacto esperado:** recorta ~80–220 ms del tap→editor desde búsqueda/lista/menú; **riesgo** medio (regresión de presentación de modales en iOS; verificar en dispositivo).

**P1-4 · La apertura de nota hace una consulta más pesada de lo necesario.**
- **Dónde:** `src/features/editor/screen/useNoteDocument.ts:150-202` (línea 154: `getNoteWithPlacement(noteId)` sin `workspaceId`);
  `src/infrastructure/db/repositories/notes.ts:19-46` (si falta `workspaceId`: `SELECT workspace_id` + `GRAPH_NOTE_SELECT` con `JOIN placements` y 5 subconsultas de adjuntos, `schema.ts:231-259`).
- **Por qué cuesta:** el editor solo necesita los campos de `notes` (y la colocación en casos concretos); paga 2 idas y vueltas y agrega recuentos/imagen/boceto por nota. En notas nuevas (`nuevo=1`) consulta igualmente una fila inexistente.
- **Arreglo mínimo:** pasar `workspaceIdParam || undefined` como segundo argumento (la ruta ya lo trae en `nota/[id].tsx:51-54`); añadir `getNoteForEdit` ligero (`SELECT` de `notes` + `placements` sin subconsultas) y omitir la lectura cuando `nuevo=1` o el id es nuevo.
- **Impacto esperado:** −1 ida y vuelta SQLite y menos trabajo por apertura (unos pocos ms en escritorio, más en Android con SQLite lento). **Riesgo:** bajo (conservar `getNoteWithPlacement` para duplicar/desprender; añadir test de carga).

**P1-5 · Restaurar cámara y cerrar un gesto disparan renders/rutas redundantes.**
- **Dónde:** `src/features/canvas/screen/useCanvasCamera.ts:33-36` (`setRenderCamera` crea objeto nuevo siempre), `56-66` (`useAnimatedReaction` ejecuta `runOnJS` en el montaje porque `!prev`; además asigna `{x,y,z}`, `Math.log` doble y un array literal por frame), `84-97` (`applyCamera` y `persistCameraFromShared` actualizan `renderCamera`/`zoomLabel` sin comparar igualdad; `saveCamera` en cada fin de gesto), `99-103` (`handleLayout` actualiza `viewportSize` sin comparar).
- **Por qué cuesta:** al restaurar la cámara se duplica el snapshot inicial (render extra) y al soltar pan/pinza el nuevo objeto `renderCamera` invalida `viewRect`/`screenRect`/`routes` en `useCanvasScene.ts:57-58,152-162` aunque la cuantización no haya cambiado de bucket (recomputar rutas cuesta ~8–15 ms p50 en dense-300 según benchmarks; mobile peor).
- **Arreglo mínimo:** en `setRenderCamera` devolver `prev` si `x/y/z/level` coinciden; actualizar `zoomLabel` solo si cambia; ignorar la primera reacción (`if (!prev) return`) y comparar umbrales con `if` escalares sin array/closure; cuantizar a 256 u si se tolera; debounce de `saveCamera` 300 ms con flush al salir.
- **Impacto esperado:** elimina 1 render al montar, renders/rutas redundantes al soltar gesto y asignaciones por frame en UI thread. **Riesgo:** bajo (detalle de cámara/gestos en `docs/perf/canvas-gestures.md`).

**P1-6 · Volver del editor recarga y sustituye todo el grafo del lienzo.**
- **Dónde:** `src/features/canvas/screen/useCanvasSession.ts:245-248` (`useIsFocused` → `refreshGraph`), `167-206` (`loadWorkspaceGraph`, `hydrateNotes` y `.map` devuelven objetos nuevos; `setNotes/setEdges` siempre con arrays nuevos); `repositories/graph.ts:11-19` (`ORDER BY n.created_at` sin índice que lo cubra, `schema.ts:71` solo indexa `(workspace_id, updated_at)`); `schema.ts:231-259` (subconsultas por nota).
- **Por qué cuesta:** cada retorno del editor/boceto enfría `indexNotes`/cachés por objeto y recompone `canvasEdges`, puertos, lente y rutas (cadena P0-3 de nuevo); además ordena todas las notas/aristas con B-tree temporal.
- **Arreglo mínimo:** refresco diferencial: reutilizar el objeto local si `body/revision/updatedAt/placement/attachmentCount/imageUri/hasSketch/sketchAttachmentId/sketchUpdatedAt` no cambiaron (y mismo `edges` si idénticas), devolver `prev` en `setNotes/setEdges` si nada cambió; añadir índice `notes(workspace_id, created_at)` y `edges(workspace_id, created_at)` o validar si el orden puede resolverse con índice. Detalle de índice incremental en `docs/perf/canvas-gestures.md`.
- **Impacto esperado:** evita reindexado frío y recomposición al volver (cientos de ms a 10k en escritorio; más en móvil); el refresco de foco pasa a coste de consulta. **Riesgo:** medio (fusión diferencial y orden estable; cubrir `spatial-canvas`, `db-queries-extra`).

**P1-7 · Shell del lienzo completo se re-renderiza por snapshot de cámara.**
- **Dónde:** `CanvasScreen.tsx:215-388` (`CanvasTopBar`, `CanvasOverlaysHost`, `CanvasSheets` sin memo y con callbacks inline `243-246,263-282,337-354,371-386`); `useCanvasState.ts:119-143`, `useCanvasScene.ts:333-370`, hooks de acciones/gestos devuelven objetos literales nuevos; `CanvasStage.tsx:156-157,184-185` propaga `originX/originY` a todos los `NoteNode`.
- **Por qué cuesta:** cada bucket de cámara (128 u) reconstruye el árbol del shell y rompe el `memo` de los nodos por el origen dependiente de `viewRect` (`useCanvasScene.ts:175-185`); el coste de rutas y re-renders de nodos está medido en `docs/perf/canvas-gestures.md` P0/P1.
- **Arreglo mínimo:** `React.memo` + `useCallback` en topbar/overlays/hojas y separar el snapshot de cámara en un store/contexto consumido solo por la escena; cuantizar `originX/originY` a 512 u o calcularlos solo con bounds del contenido.
- **Impacto esperado:** evita reconciliaciones de decenas de elementos y hasta 140 `NoteNode` por bucket de pan; no reduce por sí solo el coste de rutas. **Riesgo:** bajo (revisar igualdad de props).

## P2 — pulido, arranque y coste de componentes

- **Consultas de inicialización de BD secuenciales:** `database.ts:32-36,320,337` ejecuta 3 `PRAGMA` en serie en cada conexión; `341-346,356,366,180-189` suma ~13 idas y vueltas nativas antes de `ready` (FTS + `sqlite_master` + marcador/conteos + marcador de etiquetas). Arreglo: un solo `execAsync` con los 3 PRAGMA en escritura, quitar PRAGMA de la conexión de lectura (WAL es persistente, FK no se usa para leer), combinar marcadores/conteos en un `SELECT` y evitar la consulta a `sqlite_master` si `FTS_SQL` ya tuvo éxito. **Impacto:** 5–8 roundtrips menos de boot (pocos ms a decenas en Android); **riesgo** bajo (verificar `db-*`).
- **Tema duplicado por componente:** `src/design/theme.ts:32-52`: 67 llamadas a `useTheme()` en 47 archivos crean cada una su objeto (`buildTheme`) y su suscripción `useColorScheme`; en el montaje del shell son decenas de listeners/objetos. Arreglo: constantes `lightTheme/darkTheme` reutilizadas y, opcionalmente, un `ThemeContext` en `_layout` con una sola suscripción. **Impacto:** menos allocs/listeners y un solo pase al cambiar de esquema; **riesgo** bajo.
- **Botones/Iconos sin memo y `withAlpha` por render:** `components/Icon.tsx:22-216` (árbol SVG por render), `components/buttons.tsx:40-124,137-202,218-260` (closures de `style`, `android_ripple`, `withAlpha` con regex en 71,153-155), `interaction.ts:24-34`. Arreglo: `React.memo` en `Icon` y botones (props primitivas), cachear `withAlpha` por `(color, alpha)` y precomputar colores de ripple por variante. **Impacto:** menos reconciliación/GC en re-renders de shell y listas; **riesgo** bajo.
- **Apertura de hoja con un render extra:** `ModalSurface.tsx:127,156-174,519-535`: al pasar `visible` a true con `mounted=false`, el primer render deja `Modal visible={false}`; el efecto fija `mounted=true` y recién en el siguiente render se muestra y arranca `withTiming(1)`. Arreglo: `Modal visible={visible || mounted}` e iniciar la entrada en el mismo efecto que fija `mounted`. **Impacto:** ~1 frame (16 ms) menos por apertura de hoja/diálogo; **riesgo** bajo-medio (salida/onHidden).
- **`panGesture` se recrea con `onClose` inestable:** `ModalSurface.tsx:313-345` depende de `handleDragDismiss` → `onClose` (algunas hojas pasan flecha inline); guardar `onClose`/`dismissible` en refs para que el gesto sea estable mientras la hoja está abierta. **Impacto:** menos reconfiguraciones de `GestureDetector`; **riesgo** bajo.
- **`useHardwareBack` se re-suscribe al cambiar el handler:** `hooks/useHardwareBack.ts:12-29`; `CanvasScreen` y `nota/[id]` recrean el handler con frecuencia (selección, `trigger`, etc.). Guardar el handler en ref y registrar el listener una vez por foco. **Impacto:** menos churn de listeners; **riesgo** bajo.
- **Módulos pesados estáticos en rutas de arranque:** `useCanvasSession.ts:3,15` (DocumentPicker + packService→fflate), `useCanvasActions.ts:2` (expo-clipboard), `CanvasSheets.tsx`→ExportSheet→packService/zipService, `boceto/[id].tsx`→SketchEditorScreen→useSketchExport→react-native-view-shot. Si el modo de importación de Expo Router evalúa las rutas al inicio (por defecto `sync` salvo `EXPO_ROUTER_IMPORT_MODE=lazy`), su parseo/eval se paga antes del primer frame; mover a `await import(...)` dentro de los handlers de exportar/importar/compartir. **Impacto:** menor tiempo de evaluación del bundle de arranque (verificar en release con bundle analizado); **riesgo** bajo-medio (código splitting/tests).

## Verificado sin coste relevante (no churn)

- **Fuentes/assets:** solo fuentes del sistema (sin `expo-font` ni `useFonts`); `assets/` pesa 1,5–26 KB por PNG y el splash usa `imageWidth: 160`; no hay carga de fuentes en runtime. Único detalle cosmético: fondo de splash claro `#FFFFFF` vs `canvas` `#FCFCFC` (salto perceptible mínimo; **P2**).
- **`ToastProvider`/`DialogProvider`:** `Toast.tsx:195-238` y `Dialog.tsx:103,151-166` memoizan contexto; `children` mantiene identidad al cambiar estado del toast/diálogo, así que el `Stack` no se re-renderiza. `dialogHost.ts:40-54` usa `useSyncExternalStore`; abrir una hoja re-renderiza solo superficies suscritas (reducir con P1-1).
- **Barreras de error:** `ErrorBoundary` (`_layout.tsx:126-128`, `components/ErrorBoundary.tsx:150-197`) solo interviene al fallar; sin coste en ruta normal. No hay barrera local por pantalla: un error en editor/boceto desmonta el `Stack` completo (recuperación fría; P2 de robustez, no de frame).

## 10 victorias rápidas (micro-tarea de un solo archivo)

1. `src/features/canvas/screen/useCanvasSession.ts:137` — no esperar `setSetting` y omitirlo si ya coincide: desbloquea el arranque frente a backfill/FTS.
2. `src/features/editor/screen/NoteInfoSheet.tsx:45-47` — derivar stats/links solo con `visible`: −13–45 ms/tecla a 57k (medido).
3. `src/features/canvas/screen/useCanvasScene.ts:62-65` — fast-path constante para `explorar`: −20–45 ms a 10k en carga/selección (medido).
4. `src/features/editor/screen/NoteMenuSheet.tsx` + `NoteOutlineSheet.tsx` (o `ModalSurface.tsx`) — no montar hojas nunca vistas / puerta `useEverVisible`: quita 4 superficies ocultas del editor.
5. `src/features/canvas/screen/useCanvasCamera.ts:33-36,56-66,91-97` — bail-out por igualdad, `if (!prev) return`, comparaciones escalares sin array: menos renders/rutas redundantes.
6. `src/infrastructure/files/fileStore.ts:79-92` — limpieza diferida + caché de raíz creada: quita recorrido síncrono del boot.
7. `src/infrastructure/db/database.ts:32-36` — PRAGMA en un solo `execAsync` en escritura y omitir los 3 de lectura: −5 roundtrips.
8. `src/components/ModalSurface.tsx:519-535` (con `156-174`) — `visible={visible || mounted}` e iniciar timing al abrir: −1 frame por hoja/diálogo.
9. `src/design/theme.ts:32-52` — `lightTheme`/`darkTheme` precomputados devueltos por `useTheme`.
10. `src/features/editor/screen/useNoteDocument.ts:154` — pasar `workspaceIdParam` a `getNoteWithPlacement` (ya acepta 2.º argumento): −1 roundtrip al abrir nota.

## Pendiente en dispositivo

Medir en release Android gama media: tiempo de splash→primer frame con 1k/10k notas, primer arranque tras migración/FTS, transición splash→lienzo, apertura de hoja/diálogo y tap→editor desde búsqueda; coste real de SQLite/`writeQueue` y de `ModalSurface` con 4 hojas ocultas; confirmar el modo de importación de rutas de Expo Router en el bundle de producción y el margen seguro de `afterSheetClose` en iOS.
