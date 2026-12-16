# Rendimiento del tecleo — editor de notas

Revisión de solo lectura de `src/` (2026-12-16), sin editar código ni pruebas. Líneas leídas durante la auditoría; otros agentes podían editar en paralelo. Tests objetivo en verde: `bun test tests/unit/writing.test.ts tests/unit/editor-anchors.test.ts tests/unit/caret-tracking.test.ts tests/unit/document-history.test.ts` → 38 pass / 301 expectativas.

**Ya resuelto en el árbol actual (no volver a reportar):** `writingTrigger` acotado a la línea y 2000 caracteres (`commands.ts:14-49`); `FlowTextBlock` recibe `blockKey`/`markdown` sin offsets y está memoizado (`InlineMarkdownEditor.tsx:101-119`); `writingBarKey` sin `query` (`useWritingTrigger.ts:17-19`); `WritingBar` con debounce de 180 ms, `#` por `note_tags` y descarte de peticiones obsoletas (`WritingBar.tsx:107-130`); `EditorFooterBar` memoiza `moveMediaBlock`; `useLayoutEffect` de selección solo corre con `selection` forzada (undo/redo/comando), no en tecleo normal (`InlineMarkdownEditor.tsx:275-286`).

## Medición (microbenchmark, escritorio, Bun 1.4.4)

Documento Markdown realista: **20 128 caracteres / 277 bloques** y **50 100 caracteres / 690 bloques**, con encabezados, listas, código en línea, bloque cercado y 2 tokens de medio. Una pulsación = insertar 1 carácter en mitad de un párrafo. Milisegundos por llamada, p50/p95; no es dispositivo ni incluye render React.

| Etapa (llamada actual) | 20k p50/p95 | 50k p50/p95 |
|---|---:|---:|
| `history.record` (`documentChange` + libro) | 0.09 / 0.11 | 0.25 / 0.36 |
| `caretAfterTextChange` | 0.05 / 0.06 | 0.15 / 0.23 |
| `referencedAttachmentIds` (una llamada) | 0.18 / 0.28 | 0.53 / 5.24 |
| `buildFlow` | 0.32 / 0.55 | 1.07 / 5.29 |
| `resolveAnchorBlock` | 0.32 / 0.49 | 0.93 / 2.29 |
| `editableTextRanges` (dentro de anclar) | 0.36 / 1.06 | 0.88 / 2.13 |
| `outlineFromBody` | 0.28 / 0.43 | 0.59 / 1.49 |
| `writingTrigger` sin disparador | 0.001 / 0.002 | 0.001 / 0.002 |
| `writingTrigger` con `#ta` y backtick previo | 0.18 / 0.30 | 0.23 / 0.60 |
| `liveMarkdown` del bloque activo | 0.011 / 0.043 | 0.005 / 0.013 |
| **Pipeline actual completo por pulsación** (sin React) | **2.08 / 6.75** | **2.94 / 4.57** |

A 6 005 caracteres el pipeline mide 0.34 p50 / 0.62 p95. En Hermes móvil se espera un múltiplo mayor (3–6× estimado, **[verificar]** con Perf Monitor/Perfetto en release); los p95 altos son asignaciones/GC. `writingTrigger` con `#` cuesta 0.07–0.23 ms porque `hasCodeBefore` cae en `scanDocumentLines(body)` completo cuando hay un backtick anterior (`commands.ts:32-47`).

## Hallazgos

### P0 · `useNoteDocument.handleChangeText` hace 3–4 pasadas completas al documento por pulsación
- **Dónde:** `useNoteDocument.ts:372-387`; `documentOperations.ts:25-37,83-86,97-126`; `caretTracking.ts:11-23`; `mediaTokens.ts:53-64,176-193`.
- **Por qué:** (a) `history.record` ejecuta `documentChange` (recorrido de prefijo y sufijo de casi todo el documento); (b) `caretAfterTextChange` repite exactamente esos dos bucles; (c) `rememberMedia(text)` llama `referencedAttachmentIds(text)` → `findMediaRanges` → `scanDocumentLines` completo con 2 regex por línea; (d) `record` evalúa `this.retainedUnits` (getter que expande ambos arrays y reduce sobre hasta 100 grupos) en el `while` de cada pulsación (`documentOperations.ts:124-125`).
- **Arreglo:** calcular `change = documentChange(prev, text)` una vez en `handleChangeText` y pasarlo a `record` (o hacer que `record` acepte/retorne el cambio); derivar el caret de `change.start + change.inserted.length` conservando la regla de pares sustitutos y sus tests; `rememberMedia(change.inserted)` es exacto porque `knownMediaRef` solo crece (se siembra con el cuerpo cargado y cada edición previa ya recordó sus ids); llevar un contador privado `retainedUnits` en `DocumentOperationHistory` en lugar del getter con spread en cada `record`.
- **Impacto esperado:** elimina ~0.9 ms p50 a 50k (~30 % del pipeline puro de escritorio) y una asignación O(n) por pulsación. **Riesgo:** bajo; validar `caret-tracking` y `document-history` (borrado, pegado, emoji).

### P0 · `InlineMarkdownEditor` reconstruye el flujo y re-ancla todo el documento en cada tecla
- **Dónde:** `InlineMarkdownEditor.tsx:145-151`; `editorFlow.ts:19-57`; `anchorRecovery.ts:75-94,28-49`; `sourceRanges.ts:28-31`.
- **Por qué:** `buildFlow(value)` recorre todo el texto: `findMediaRanges` (un `scanDocumentLines`) y después `markdownRanges(chunk)` sobre cada tramo de texto (otro `scanDocumentLines` por tramo), con slices y objetos nuevos. A continuación `resolveAnchorBlock` hace `source.startsWith(prefix)` y `source.endsWith(suffix)` sobre casi todo el documento; si el rango directo no está vacío (caso normal al teclear dentro del bloque activo), llama `editableTextRanges(source)` (`anchorRecovery.ts:86`), que repite `findMediaRanges` + `markdownRanges` completos y luego `ranges.some`. En total ~4 pasadas de documento por tecla entre ambas funciones.
- **Arreglo:** (1) flujo incremental: `buildFlow(value, previous)` o helper que, si `documentChange(prev, value)` cae dentro de un bloque de texto y no altera líneas en blanco ni tokens de medio cerca del borde, reutilice todos los bloques no afectados (mismas referencias y claves) y re-renderice solo el bloque editado; si toca borde/medio, caer a `buildFlow` completo. (2) ancla local: en `resolveAnchorBlock`, aceptar la resolución previa y el cambio; si el cambio es estrictamente interior al rango activo (`change.start > range.start && change.start + change.removed.length < range.end`), el prefijo y el sufijo no cambian y el nuevo rango es `{ start: range.start, end: range.end + inserted - removed }` sin verificar ni reescanear; en cualquier otro caso, ruta actual. Mantener el ancla externa opcional para no cambiar la firma pública ni el round-trip.
- **Impacto esperado:** elimina ~2.0 ms p50 a 50k (~68 % del pipeline puro) y reduce p95 por asignaciones; el coste pasa a O(tamaño del bloque activo). **Riesgo:** medio; cubrir con tests de anclas: undo/redo, edición externa, Enter que parte bloque, inserción de medio en el borde y pegado multilínea.

### P0 · `useNoteMedia.retainedMedia` escanea el cuerpo entero en cada tecla
- **Dónde:** `useNoteMedia.ts:133-142` (deps `[attachments, body]`).
- **Por qué:** el `useMemo` llama `referencedAttachmentIds(body)` cada vez que cambia `body`, aunque `attachments` esté vacío (caso típico) o el cuerpo no tenga medios; es una pasada O(n) adicional por pulsación (0.18 ms a 20k, 0.53 ms a 50k; p95 5.2 ms). `selectedMedia` hace otra pasada cuando hay medio seleccionado.
- **Arreglo:** `if (!attachments.length) return attachments;` (o `return []` constante) en `retainedMedia`; en `selectedMedia`, salir si `!attachments.length` antes de escanear y, si hay seleccionado, comprobar primero `body.includes('adjunto://' + selectedMediaId)` (indexOf nativo) antes de `referencedAttachmentIds`. Alternativamente exponer el conjunto de medios del `flow` ya calculado.
- **Impacto esperado:** anula ~0.2–0.5 ms p50 por tecla en notas sin adjuntos (mayoría) y elimina una fuente de p95 de 5 ms. **Riesgo:** bajo; conservar el comportamiento de medios retirados/recuperados.

### P1 · Pantalla del editor y `EditorToolbar` se re-renderizan completos por tecla
- **Dónde:** `app/nota/[id].tsx:68-97,145-169;79,82`; `EditorFooterBar.tsx:100-121`; `EditorToolbar.tsx:126-176`; `useNoteDocument.ts:589-597`.
- **Por qué:** `doc` es un objeto nuevo en cada render del hook; `NoteEditorBody`, `EditorFooterBar`, `EditorHeader`, `EditorBanners` y las hojas montadas no están memoizados (las hojas reciben callbacks inline aunque estén cerradas). Mientras se escribe, `inputFocused` deja `EditorToolbar` visible y `EditorFooterBar` le pasa funciones inline nuevas y un objeto `media` literal; `EditorToolbar` reconstruye el array `tools` (5–11 objetos nuevos) y remapea `Control` (cada uno con `useFocusRing` y `Pressable`) en cada pulsación. Además, `handleSelection` hace `setCursor(selection)` con objeto nuevo en cada `onSelectionChange`, tras el `setCursor(caret)` de `handleChangeText`, provocando un segundo render por carácter en plataformas que emiten selección tras teclear. `outlineFromBody(doc.body)` (`[id].tsx:79`) recalcula el índice completo de encabezados en cada tecla (0.59 ms p50 / 1.49 ms p95 a 50k) aunque las hojas de menú/contorno estén cerradas; `selectedFragment` (`:82`) corre en cada cambio de cursor.
- **Arreglo:** en `handleSelection`, actualización funcional que devuelva el mismo `cursor` si `start`/`end` no cambian (y no tocar `forcedSelection` si ya es `null`). En `[id].tsx`, calcular `outlineHeadings` solo si `ui.sheet === 'menu' || ui.sheet === 'outline'` (valor vacío estable el resto) y memoizar `selectedFragment` por `cursorStart/cursorEnd` primitivos. Envolver `EditorToolbar` en `React.memo`, memoizar en `EditorFooterBar` el objeto `media` y los cinco callbacks con `useCallback`/`useMemo` (o pasar métodos estables de `media`), y memoizar `Control`.
- **Impacto esperado:** quita 0.6 ms p50 (hasta 1.5 p95) por tecla a 50k solo por el contorno, y elimina reconciliaciones de 5–11 controles + un render extra por carácter; impacto de render a confirmar con React Profiler. **Riesgo:** bajo-medio (revisar igualdad de props de toolbar y estados `pressed`/foco).

### P1 · `WritingBar`: consultas de candidatas sin cancelación real y trabajo por consulta
- **Dónde:** `WritingBar.tsx:103-130`; `commands.ts:146-174`; `infrastructure/db/repositories/search.ts:66-82`.
- **Por qué:** para `#` ya usa `note_tags` cuando está listo; para `@` y `/`, tras 180 ms de pausa, `listWritingCandidates` carga `SELECT id, body` de todo el espacio y `writingChoices` deriva título, términos y puntuación por nota en cada consulta asentada. `active()` solo corta entre filas; la consulta SQLite y el generador anterior siguen vivos durante una nueva búsqueda (varias consultas solapadas si el usuario pausa y sigue tecleando). `context` se calcula también para `#` aunque esa ruta no lo use (coste bajo por cuerdas, pero acopla las deps del efecto).
- **Arreglo:** para `@`, consulta ligera solo de títulos/preview con `LIMIT` o índice en memoria de títulos (como sugiere `PERFORMANCE_AUDIT` §2); no depender de `context` en el efecto cuando `triggerKind === '#'`; debounce consistente 150–200 ms y cancelar el generador anterior comprobando un token por iteración, o cerrar con `LIMIT`. Para `/` (sugerencias por términos) evaluar índice de términos en memoria.
- **Impacto esperado:** latencia percibida del menú tras `@`/`#` deja de escalar con el número de notas; sin impacto en el tecleo normal (barra cerrada). **Riesgo:** bajo-medio (resultados/orden).

### P1 · Apertura de notas largas: montaje no virtualizado de todos los bloques
- **Dónde:** `NoteEditorBody.tsx:67-106`; `InlineMarkdownEditor.tsx:213-236,268-286`; `MarkdownPreview.tsx:160-184`.
- **Por qué:** al cargar, `InlineMarkdownEditor` construye `flow` completo y `idleNodes` monta un `FlowTextBlock` + `MarkdownPreview` (con `parseMarkdownCached` por bloque y nodos `Text` anidados) para cada bloque dentro de un `ScrollView` sin virtualización. En una nota de 690 bloques se preparan y montan todos antes del primer frame útil; en vista previa ocurre lo mismo con `MarkdownPreview` completo.
- **Arreglo:** montaje progresivo de bloques inactivos (p. ej. primeros 30–40 bloques y el resto por `InteractionManager`/`requestAnimationFrame` por lotes, o `FlatList`/FlashList con `getItemLayout`/`getItemType` cuando el bloque activo no cruza la ventana). El bloque activo y los medios ya montados conservan su clave para no remontar.
- **Impacto esperado:** reduce tiempo a primer frame del editor en notas largas (buildFlow solo ya cuesta ~1 ms escritorio a 50k; el render nativo de cientos de bloques domina). **Riesgo:** medio; preservar scroll al bloque activo y accesibilidad.

### P2 · Trabajo menor en rutas calientes
- `InlineMarkdownEditor.tsx:250-267`: `isCodeOnly(activeText)` re-escanea el bloque activo con `scanDocumentLines` por tecla; `activeLabel` recorre todos los bloques del flujo. Derivar ambos de `liveMarkdown`/`before.length` o memoizar por `rangeStart`.
- `InlineMarkdownEditor.tsx:343`: `spanStyle` crea objetos de estilo nuevos y `spans.map` recrea los `Text` anidados en cada tecla; medido barato en JS (0.005–0.011 ms), pero recompone el árbol del `TextInput`. Cachear estilos por firma de span no es prioritario sin perfil nativo.
- `InlineMarkdownEditor.tsx:213-236,241-248`: `renderFlow` crea elementos para todos los bloques de `before`/`after` en cada render (memo impide renderizar el contenido, no la creación del elemento) y `flow.filter` recorre el flujo dos veces. Aceptable con ≤1k bloques; optimizar dentro del flujo incremental.
- `useNoteDocument.ts:275-287`: `scheduleSave` cancela y recrea dos temporizadores por tecla (debounce 260 ms y aviso 400 ms); coste pequeño, pero evaluar reutilizar el temporizador de debounce sin cambiar el momento en que aparece «Guardando…».
- `WritingBar.tsx:104`: `context` (`body.slice(0, triggerStart) + body.slice(triggerEnd)`) se recalcula con cada `body` aunque sea `#`; las cuerdas diferidas lo abaratan (medido ~0 ms a 50k), pero puede evitarse y desacoplar las deps del efecto.
- `commands.ts:32-47`: `hasCodeBefore` y `scanDocumentLines(body)` completo al escribir `#/@//` con un backtick previo; 0.07–0.23 ms a 50k. Cachear el estado de cercado al abrir el disparador o limitar la comprobación a la línea/ventana.
- `markdownCache.ts:3-21`: LRU de 200 entradas; un documento con >200 bloques distintos puede expulsar bloques visibles entre render de `plainMarkdownLabel` y `MarkdownPreview` (ambos consultan el mismo markdown, normalmente acierto). Subir el límite o reutilizar el parseo del flujo si se detectan fallos de caché.
- `EditorToolbar.tsx:167`: `ScrollView key={mode}` remonta la fila al cambiar de modo; correcto para reiniciar scroll, sin coste en tecleo.

## Victorias rápidas (micro-tareas de un archivo, salvo indicación)

1. `useNoteMedia.ts:133-142`: salida temprana con `attachments.length === 0` y comprobación barata por `includes` en `selectedMedia`; elimina ~0.2–0.5 ms p50/tecla y p95 de 5 ms.
2. `useNoteDocument.ts:372-387`: un solo `documentChange` compartido para historial, caret y `rememberMedia(change.inserted)`; elimina ~0.9 ms p50/tecla a 50k.
3. `useNoteDocument.ts:589-597`: evitar `setCursor` cuando las coordenadas no cambian; elimina un render por carácter cuando llega `onSelectionChange`.
4. `app/nota/[id].tsx:79`: calcular `outlineFromBody` solo con las hojas de menú/contorno abiertas; elimina 0.6 ms p50 / 1.5 p95 por tecla a 50k.
5. `documentOperations.ts:83-125`: contador incremental de unidades retenidas en vez del getter con spread/reduce dentro de `record`; elimina una asignación O(grupos) por tecla (coste actual pequeño, ~0.002 ms).
6. `anchorRecovery.ts:75-94` + `InlineMarkdownEditor.tsx:148-151`: ruta rápida con resolución previa y cambio interior al rango activo (2 archivos pequeños); elimina ~0.9 ms p50 a 50k.
7. `editorFlow.ts:19-57` + `InlineMarkdownEditor.tsx:145`: `buildFlow` incremental reutilizando bloques no afectados (2 archivos); elimina ~1.0 ms p50 a 50k y reduce p95 por asignaciones.
8. `EditorFooterBar.tsx:100-121` + `EditorToolbar.tsx:123-176`: callbacks/objeto `media` estables y `React.memo` en `EditorToolbar`/`Control`; evita reconciliar 5–11 controles visibles por tecla (2 archivos).
9. `WritingBar.tsx:103-130`: no calcular `context` ni incluirlo en deps para `#`; separar efectos por tipo de disparador (un archivo).
10. `commands.ts:32-47`: acotar la detección de código previo del disparador a la ventana/línea o cachear cercado por cuerpo; ahorra 0.07–0.23 ms por tecla mientras la barra está abierta con `#`/`@` (un archivo).

## Verificación pendiente en dispositivo

- Perfilar latencia por tecla (p50/p95) en notas de 5k–50k con Perf Monitor/React Profiler/Perfetto en release Android gama media e iOS; separar JS de render nativo.
- Medir apertura de nota (tap → primer frame, primer carácter) con y sin montaje progresivo; objetivo de `RESEARCH_GUIDELINES` §4 ≤100 ms visual y ≤250 ms p95.
- Medir guardado p95 tras debounce del worker (`saveNote` relee la fila y reemplaza FTS/etiquetas; fuera del alcance de esta auditoría, ver `PERFORMANCE_AUDIT` §9).
- Confirmar que los benchmarks de escritorio no se usan como certificación de 60 Hz; repetir en Hermes.
