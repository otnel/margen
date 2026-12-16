# Listas, hojas y exportación — auditoría de rendimiento

Revisión de solo lectura (2026-12-16) de `search/`, `outline/`, `export/`, `tools/`, `graph/`, `workspaces/`, `infrastructure/export/`, `domain/contextPack.ts` y `components/ModalSurface.tsx`. Sin editar `src/` ni `tests/`. Líneas citadas = archivo leído en esta auditoría.

**Medición:** micro-benchmarks con `bun -e` (Bun 1.4.4, escritorio, notas Markdown españolas sintéticas de 1,5–20 KB). No certifican 60 Hz en móvil: Hermes y dispositivo suelen costar 2–4× más. Baseline verificado: `npx tsc --noEmit` limpio; 61 pruebas dirigidas (`search-presentation`, `outline-presentation`, `tools-presentation`, `contextPack`) en verde.

## Mediciones ejecutadas (p50)

| Escenario | Medido |
|---|---|
| `buildOutlineEntries` + `sortNotesByTitle`, 500 / 2000 notas × 1,5 KB frío | 48–105 ms / 278–393 ms |
| `deriveSummary` 300 notas × 1,5 KB frío; 256 notas caliente; 300 caliente (caché 256) | 50 ms; 0,4 ms; 41 ms (tirita) |
| `buildToolsHub` 100 / 300 notas × 1,5 KB frío | 76 ms / 137–201 ms (`tagIndex` 13, `noteStats` 35, `duplicates` 44, títulos ~35) |
| `ExportSheet` resúmenes de todas las notas, 500 / 2000 | 81 ms / 216 ms (`estimateTokens` es O(1): `length/4`) |
| `ConnectSheet` resúmenes + `normalizeText(body)` 500 / 2000; filtro por tecla 2000 | 77 ms / 300–387 ms; 0,5–1,1 ms |
| `searchExcerpt` 20 resultados × 1,5 / 5 / 20 KB | 9–11 ms / 17 ms / 75 ms |
| `buildContextPack` + `zipSync` + `unzipSync` + `validateContextPack`, 400 notas × 2 KB | 83 + 161 + 43 + 21 ms |
| `zipSync` 4 MB / 1000 archivos, nivel 1 vs 6 vs 9 | 152–162 ms (el nivel no cambia el costo) |
| `sha256Hex` 1 MB; `findMediaRanges` 100 × 2 KB sin medios | 13–37 ms; 2,4 ms |

## P0 — bloqueo de hilo JS / presupuesto de frame

1. **Extractos de búsqueda en el render de resultados** — `features/search/SearchSheet.tsx:143-146`, `features/search/searchPresentation.ts:88-102`.
   Cada página ejecuta `stripMarkdownInline(stripMediaTokens(body))` + `replace(/\s+/g)` + `[...source.matchAll(WORD_RE)].find(...)` (materializa todas las palabras) y `normalizeText(word)` por palabra y por término aunque la lista ya haya encontrado el primer hit. Medido: 9–17 ms por página de 20 en cuerpo normal, 75 ms en 20 KB. Además `loadMore` (línea 132-138) añade items → el `useMemo` de filas recalcula extractos de **todas** las filas cargadas.
   *Arreglo:* recorrer `for (const m of source.matchAll(WORD_RE))` con corte temprano, normalizar la palabra una vez por match, comparar con términos ya normalizados; cachear extracto por `(note.id, itemsQuery)` y añadir solo los de la página nueva; si se quiere, atajo `source.toLowerCase().indexOf(term)` antes del escaneo. **Impacto:** página 9–17 ms → ~2–4 ms; «Cargar más» O(20) en vez de O(cargadas). **Riesgo:** bajo (misma salida; añadir pruebas de acentos/offsets).

2. **Apertura de Herramientas: triple recorrido completo del texto** — `features/tools/ToolsSheet.tsx:58-59`, `features/tools/toolsPresentation.ts:272-286,136-186,243-343`.
   `buildToolsHub` hace en el mismo tick: `buildTagIndex` (parseMarkdown de toda nota con `#`), `analyzeWorkspace` (`noteStats` = parseMarkdown + `Intl.Segmenter` de todo el texto, más `deriveSummary` por nota) y `findDuplicates` (strip + `extractTerms` + índice invertido con `JSON.stringify` por término). 100 notas = 76 ms; 300 = 137–201 ms de escritorio. Bloquea el primer pintado de la hoja.
   *Arreglo:* pintar primero resumen/etiquetas/plantillas y diferir duplicados a un `useEffect` tras el primer frame (o `InteractionManager`/timeout 0) con la misma sección y un estado breve «Buscando duplicados…»; cachear por nota (`id+revision` o `body`) `noteStats`, etiquetas y título en un memo acotado; en `findDuplicates`, sustituir `JSON.stringify([ws, term])` por concatenación con separador. **Impacto:** abre en el tiempo de resumen+etiquetas (~20–35 ms a 100 notas; menos tras caché), duplicados dejan de bloquear el frame inicial. **Riesgo:** bajo-medio (estado transitorio visible; paridad de duplicados con pruebas).

3. **Exportación: build + ZIP síncronos y carga de todo el espacio** — `features/export/ExportSheet.tsx:237-245`, `infrastructure/export/packService.ts:89-99,146-173,201-214`, `infrastructure/export/zipService.ts:55`, `domain/contextPack.ts:444-600`.
   `gatherPackNotes` llama `loadWorkspaceGraph(workspaceId)` y `listAllAttachmentsForWorkspace` aunque se exporte una nota; luego `buildContextPack` (UTF-8, `deriveSummary`, `sketchToSvg`, `sha256Hex` por nota/adjunto, `buildMarkdown`) y `zipPackFiles` (`zipSync` nivel 6) corren seguidos en el hilo JS. Medido 400 notas × 2 KB: 83 ms + 161 ms de escritorio (móvil 2–4×); el progreso de `build`/`zip` solo reporta 0 y 1 (`packService.ts:200-214`), así que la barra no puede repintarse durante el bloqueo. `zipSync` 4 MB ≈ 152 ms y el nivel de compresión no ayuda.
   *Arreglo:* consultas SQL acotadas por `noteIds` (notas, aristas incidentes, adjuntos por `note_id`); trocear el build en pasos con `await`/`setTimeout(0)` cada nota o ~0,5 MB reportando progreso real y respetando `signal`; no conservar `files` en `ExportResult` tras comprimir (`ExportSheet` guarda `completed.result` hasta cerrar: `:110,250`), liberando copias de todos los cuerpos; a medio plazo worker/streaming para ZIP y hash. **Impacto:** exportar 1 nota deja de pagar grafo/adjuntos completos; la UI pinta progreso y cancela durante build; memoria retenida baja ~2×. **Riesgo:** medio (orden de fases, pruebas de exportación/restauración).

4. **Importación: descompresión/validación síncronas y doble SHA-256** — `infrastructure/export/packService.ts:282-291,367-436`, `domain/contextPack.ts:662-717`, `infrastructure/files/fileStore.ts:106-118`.
   `unzipSync` y `validateContextPack` (hash SHA-256 puro de cada archivo + `strFromU8` de todas las notas) bloquean antes de escribir; después `writeBytes` vuelve a calcular `sha256Hex(data)` de cada adjunto binario ya verificado en el manifiesto. Medido: `sha256Hex` 13–37 ms/MB de escritorio; un adjunto de vídeo de 50 MB paga dos pasadas completas.
   *Arreglo:* en validación de binarios, reutilizar el `sha256` del manifiesto (ya comprobado) y pasarlo a `writeBytes` (parámetro opcional; los bocetos remapeados siguen hasheándose); ceder el hilo entre entradas en validación/escritura. **Impacto:** elimina una pasada SHA-256 completa sobre adjuntos binarios. **Riesgo:** bajo (hash almacenado idéntico para binarios; cubrir con test).

## P1 — latencia de interacción

5. **Conectar nota: normaliza el cuerpo completo de todas las notas al abrir** — `features/graph/ConnectSheet.tsx:79-127`.
   `summaries` calcula `deriveSummary` + `normalizeText(title + ' ' + body)` para todo el espacio, incluso con `presetTargetId` (donde no hay lista candidata): 300–387 ms a 2000 notas × 1,5 KB y retiene copias normalizadas (~3 MB). `filtered` en cada tecla recorre todas las cadenas (~0,5–1,1 ms medido, aceptable).
   *Arreglo:* índice `notesById`; en modo preset derivar solo origen/destino; en modo lista derivar solo título/extracto y normalizar el cuerpo de forma perezosa la primera vez que `query` no está vacía (con debounce 120–150 ms). **Impacto:** apertura 300 ms → ~30–80 ms (mucho menos con la victoria 1); modo preset casi instantáneo. **Riesgo:** bajo.

6. **Lista de notas: resúmenes y orden de todo el espacio pese a paginar 60** — `features/outline/OutlineSheet.tsx:63-71,115-187`, `features/outline/outlinePresentation.ts:16-57`.
   `buildOutlineEntries` deriva título+extracto de todas las notas (caché de 256 se desaloja >256: 300 notas calientes = 41 ms) y `sortNotesByTitle` normaliza todos los títulos: 278–393 ms a 2000 notas frío. Se repite si `notes` cambia de identidad (`refreshGraph`/`hydrateNotes` crea objetos nuevos). Al marcar una casilla se re-renderizan todas las filas visibles (sin memo) y `truncate(entry.excerpt,120)` se recalcula por fila.
   *Arreglo:* (a) caché de `deriveSummary` acotada por caracteres (victoria 1); (b) separar título (para ordenar) de extracto y calcular extracto solo de la página visible o reutilizar `summary.excerpt` ya cacheado; (c) componentes `OutlineNoteRow`/`OutlineEdgeRow` con `React.memo` y callbacks estables; (d) acotar páginas o virtualizar con `FlatList` (`Sheet` ya acepta `scroll={false}`). **Impacto:** tras calentar caché, abrir a 2000 notas ~5–15 ms; marcar casilla deja de reconstruir toda la lista. **Riesgo:** medio (paridad de orden/extractos con pruebas).

7. **Conexiones: deriva títulos de todas las notas** — `features/graph/ConnectionsSheet.tsx:103-107`.
   `titles` llama `deriveSummary(note.body).title` para todas las notas, cuando solo se usan los `otherId` de las aristas incidentes (`mine`, líneas 112-118).
   *Arreglo:* `notesById` O(N) y derivar títulos solo para los `otherId` de `mine`. **Impacto:** apertura <10 ms a 2000 notas; con `deriveSummary` cacheado casi gratis. **Riesgo:** muy bajo.

8. **Exportar: resúmenes de todo el espacio y re-render por casilla/progreso** — `features/export/ExportSheet.tsx:119-131,147-158,175-208,241-243,373-427`.
   `summaries` deriva resumen de todas las notas aunque el alcance sea «Solo esta nota» (216 ms a 2000; `noteMetrics` es despreciable). Las filas no están memoizadas; cada casilla re-renderiza todas las visibles y filtra notas/aristas O(N+E) (~0,6–0,8 ms a 2000/4000, con asignaciones). Durante la lectura de adjuntos, cada `setProgress` (línea 242) re-renderiza toda la hoja, incluida la lista de hasta 40+ filas.
   *Arreglo:* derivar resúmenes solo de `computeScopeIds` del alcance activo (o por fila visible con caché); fila `React.memo`; lista memoizada o pausada mientras `busy`; progreso con throttle a rAF/50 ms. **Impacto:** alcance «nota» O(1); alternar casillas y progreso dejan de arrastrar toda la lista. **Riesgo:** bajo.

9. **Búsqueda: «Cargar más» acumula sin límite en `ScrollView` y marca todo `stale`** — `features/search/SearchSheet.tsx:132-146,182-186`.
   Las filas crecen sin techo dentro de `ModalSurface` (`ScrollView`, `components/ModalSurface.tsx:374-381`); el primer carácter de una consulta nueva cambia `stale` para todas las filas cargadas y re-renderiza cada `ResultRow`.
   *Arreglo:* limitar filas cargadas o `FlatList` con `getItemLayout`/altura estimada; memoizar el estado «stale» por contenedor o deshabilitar con `pointerEvents` sin cambiar props de cada fila. **Impacto:** coste de layout y de tecleo constante con muchas páginas. **Riesgo:** bajo-medio (accesibilidad y foco dentro de la hoja).

10. **`ModalSurface` no virtualiza ninguna hoja y las listas son ilimitadas** — `components/ModalSurface.tsx:374-381`, `components/Sheet.tsx:20-46`.
    Todas las hojas usan `ScrollView`; Outline/Búsqueda/Exportar/Conectar apilan filas con «Mostrar más/Cargar más» sin tope, por lo que el montaje y layout crecen linealmente y no se recicla nada.
    *Arreglo:* usar `scroll={false}` + `FlatList` con `keyExtractor`/`getItemLayout` (o `estimatedItemSize` no disponible sin FlashList; con `getItemLayout` fijo y filas de altura constante) en las hojas largas, o imponer un tope de filas visibles con paginación y búsqueda; mantener `ScrollView` para hojas cortas. **Impacto:** apertura y scroll estables en espacios grandes. **Riesgo:** medio (gestos de arrastre de hoja, teclado y foco).

## P2 — pulido

11. **Caché de `deriveSummary` thrash + copia de cuerpo en la clave** — `domain/text.ts:223-265`. Límite 256 hace que >256 notas desaloje y recalcule (300 calientes 41 ms vs 0,4 ms a 256); la clave `${maxTitle}|${maxExcerpt}|${body}` (línea 251) copia el cuerpo completo en cada llamada, incluso en acierto. *Arreglo:* `Map` con clave `body` directa (sin copiar) + presupuesto de caracteres (p. ej. 6–8 M chars) con evicción LRU; conservar variantes por `maxTitle/maxExcerpt` en estructura interna. **Impacto:** reaperturas y cruce entre hojas (Lista→Exportar→Herramientas→Conectar→contextPack) pasan a ~O(N) lookups; mitiga también objetos nuevos de `refreshGraph`. **Riesgo:** bajo (memoria acotada; prueba de evicción).

12. **Pasadas duplicadas de medios y memoria de exportación** — `infrastructure/export/packService.ts:119,125`, `domain/contextPack.ts:520,595-598`, `domain/mediaTokens.ts:36-60`. `findMediaRanges` recorre todas las líneas aunque no haya `adjunto://` (2,4 ms/100 notas); se repite en preflight y build. `buildContextPack` conserva `bodyById`, `files`, `markdown` y `files['contexto.md']` a la vez (~3–4× el contenido). `validateContextPack` y `importContextPack` retienen bytes descomprimidos + cadenas. *Arreglo:* atajo `if (!body.includes('adjunto://')) return []/body` en mediaTokens; reutilizar rangos del preflight; evitar `bodyById` (reconstruir markdown desde `files`) y soltar `unzipped.files` tras validar. **Riesgo:** bajo.

13. **Serialización JSON con sangría y hash de bocetos** — `domain/contextPack.ts:481-501,538,597-598`. `JSON.stringify(..., null, 2)` en manifiesto/grafo y por boceto aumenta CPU y tamaño; cada boceto ejecuta `validateSketchDocument` + SVG + dos SHA-256 síncronos. *Arreglo:* medir antes de cambiar formato; considerar JSON compacto si los consumidores lo toleran, o diferir por boceto con progreso. **Riesgo:** medio (formato de artefacto exportado).

14. **Sin acción necesaria:** `WorkspaceSheet.tsx:79-83` (normalizar nombres por tecla es despreciable con pocos espacios); `appendUniqueResults` (`searchPresentation.ts:5-12`) O(n) con Set es aceptable; ordenar candidatas de exportación con `localeCompare` mide <1 ms a 2000 notas (usar `Intl.Collator` ahorra ~50% pero es marginal).

## Victorias rápidas (micro-tareas de un solo archivo)

1. `domain/text.ts` — `SUMMARY_CACHE` con clave `body` y presupuesto de caracteres/LRU (sin concatenar el cuerpo).
2. `features/search/searchPresentation.ts` — `searchExcerpt` con `for...of matchAll` (sin spread), normalizar palabra una vez, corte temprano.
3. `features/search/SearchSheet.tsx` — caché incremental de filas/extractos por página (`Map` en ref) al hacer «Cargar más».
4. `features/graph/ConnectionsSheet.tsx` — derivar títulos solo de `otherId` incidentes usando `notesById`.
5. `features/graph/ConnectSheet.tsx` — omitir candidatos/resúmenes si `presetTargetId`; normalizar cuerpos de forma perezosa al primer término.
6. `features/outline/OutlineSheet.tsx` — filas memoizadas (`OutlineNoteRow`/`OutlineEdgeRow`) y `truncate(120)` dentro de `buildOutlineEntries`/fila memo.
7. `features/export/ExportSheet.tsx` — resúmenes solo de candidatas del alcance; fila `ExportRow` memoizada; progreso con throttle.
8. `features/tools/ToolsSheet.tsx` — diferir `findDuplicates` a un efecto tras el primer frame usando `buildWorkspaceToolsSummary` + `buildToolsTags`.
9. `domain/mediaTokens.ts` — atajo por `body.includes('adjunto://')` en `findMediaRanges` y `stripMediaTokens`.
10. `infrastructure/export/packService.ts` — tras `zipPackFiles`, devolver `{ ...built, files: {}, zipBytes }` (verificar consumidores) para liberar copias de todos los cuerpos retenidas en `ExportSheet`.

## Límites de esta auditoría

Sin perfilado en dispositivo ni SQLite real: no se midieron tiempos de frame de UI, apertura de hojas con datos de producción, ni memoria RSS. Las cifras son CPU pura en escritorio; priorizar verificación en Android gama media de: abrir Herramientas/Lista a 1k–10k notas, escribir en Buscar, exportar 1 nota vs espacio completo, importar un paquete con adjuntos grandes.
