# Rendimiento de SQLite y repositorio — Margen

Revisión de solo lectura de `src/infrastructure/db/*` y llamadores (2026-12-16); no se editó `src/` ni `tests/`. Tests DB: `bun test tests/unit/db-fts.test.ts tests/unit/db-perf.test.ts tests/unit/db-queries-extra.test.ts tests/unit/db-search-extra.test.ts tests/unit/db-schema.test.ts tests/unit/db-integrity.test.ts tests/unit/db-repository-helpers.test.ts` → 66 pass / 397 expectativas en 762 ms.

**Ya resuelto en el árbol actual (no volver a reportar):** el arranque verifica FTS por marcador + conteos, sin cargar `notes_fts` ni recorrer notas (`database.ts:180-189,354-371`; conteos medidos 0,01–0,02 ms a 1k–50k); `getSketchRecord` lee en la conexión de lectura (`sketches.ts:71-79`); las búsquedas y `loadWorkspaceGraph` ya no usan `ROW_NUMBER()` sobre adjuntos; el respaldo LIKE pagina en subconsulta (`search.ts:90-103`); `#` consulta `note_tags` (`search.ts:55-64`) y `WritingBar` tiene debounce 180 ms y cancela peticiones (`WritingBar.tsx:36,107-130`); el boceto persiste con debounce 350 ms (`useSketchDocument.ts:55,265-272`). No hay SQLite por frame: cámara/arrastre escriben al soltar (`useCanvasCamera.ts:91-97`; `useCanvasGestures.ts:139-166`).

## Medición (bun:sqlite en memoria, escritorio, Bun 1.4.4; **sin** puente JSI ni dispositivo)

| Escenario | Medido |
|---|---:|
| `loadWorkspaceGraph` notas 10k / 50k (actual) | 158,5 / 661,2 ms |
| Mismo, notas+colocaciones planas + 1 consulta de adjuntos 10k / 50k | 87,7+0,5 / 274,2+1,6 ms |
| `edges ORDER BY created_at` con 10k / 50k aristas | 19,4 / 94,8 ms |
| `listWritingCandidates` + `writingChoices` 10k notas (~600 c/u) | SQL 20,5 ms + JS ~483 ms (1k: 68 ms) |
| `listTagCandidates` prefijo `#` 10k / 50k | 19–44 / 212 ms |
| Igual con `NOT IN` de borradas 10k (`#` / `#tema1`) | 8,5 / 1,9 ms (actual `#tema1`: 4,9 ms) |
| FTS búsqueda término común 10k / 50k (`"memoria"*`) | 9–21 / 61–66 ms |
| FTS término raro 10k / 50k | 0,2–0,3 ms |
| `LIKE` de respaldo 10k / 50k | 11,9 / 56,2 ms |
| `saveNote`: JS de escaneos del cuerpo 2k / 10k / 50k caracteres | 0,23 / 0,33 / 1,49 ms |
| `saveNote` CPU SQL actual / optimizado (misma semántica) | 0,30–0,40 / ~0,29 ms |
| `saveSketchElements` 200 elementos CPU SQL actual / lotes de 50 | 2,20 / 0,75 ms |
| Commit WAL 1 fila en `L:` (`FULL` / `NORMAL`) | p50 1,12 / 0,04 ms; p95 3,59 / 0,06 ms |

`ORDER BY rank` y `prefix='2 3'` en FTS5 no mejoraron la búsqueda común (8,0 vs 8,2 ms; 9,97 vs 9,04 ms). En dispositivo el coste por sentencia y el fsync dominan más que la CPU SQL: expo-sqlite prepara, ejecuta y finaliza en cada llamada (`SQLiteDatabase.js:334-366`, sin caché de sentencias) y `getEachAsync` hace un `stepAsync` nativo por fila (`SQLiteStatement.js:225-240`).

## Hallazgos

### P0 · Completar `@` escanea todos los cuerpos y bloquea el hilo JS
- **Dónde:** `repositories/search.ts:66-82`; `features/editor/commands.ts:146-174`; `WritingBar.tsx:107-130,188`.
- **Por qué:** tras 180 ms de debounce, `listWritingCandidates` recorre todas las notas con `getEachAsync` (una llamada nativa por fila) y `writingChoices` ejecuta `deriveTitle` + `extractTerms(stripMarkdownInline(stripMediaTokens(body)))` sobre cada cuerpo, aunque la UI solo muestre `choices.slice(0, 30)`. Medido a 10k: SQL 20,5 ms + JS ~483 ms (title 327 ms, términos 116 ms, strips 32 ms) de bloqueo continuo. 1k: 68 ms.
- **Arreglo:** cachear por `(id, revision)` en `writingChoices` (añadir `revision` a `Candidate` y al `SELECT` de `listWritingCandidates`) o índice en memoria invalidado en `saveNote`/`deleteNote`; entregar candidatas por lotes con `yield` cada ~200 filas (o `getAllAsync` paginado por keyset) para no monopolizar el evento; descartar el bucle si la petición ya no está activa. Mantener orden por shared y etiqueta.
- **Impacto:** primera apertura sigue O(notas) pero deja de congelar (los lotes ceden el hilo); escaneos repetidos bajan a ~pocos ms. **Riesgo:** medio; preservar ranking, caché acotada (LRU) y resultados con `revision` ausente en tests.

### P0 · `loadWorkspaceGraph` agrega adjuntos con 5 subconsultas correlacionadas por nota
- **Dónde:** `schema.ts:231-269`; `graph.ts:11-19`; `useCanvasSession.ts:126,167-216,245-248`.
- **Por qué:** por cada nota ejecuta 5 subconsultas indexadas a `attachments`/`sketches` (incluso para notas sin adjuntos) y ordena por `created_at` con b-tree temporal; medido 158,5 ms a 10k y 661,2 ms a 50k (SQLite en memoria), ~45 % y ~58 % del total. Además `refreshGraph` recarga el grafo completo al volver de cualquier pantalla y sustituye todos los objetos (reindexado en el lienzo).
- **Arreglo:** en `loadWorkspaceGraph`, dos consultas: (1) notas+colocaciones sin las columnas de adjuntos; (2) `SELECT a.note_id, a.id, a.kind, a.local_uri, a.created_at, s.updated_at FROM attachments a LEFT JOIN sketches s ON s.attachment_id=a.id WHERE a.workspace_id=? AND a.document_state<>'detached' ORDER BY a.created_at ASC, a.id ASC`, y plegar en JS en un `Map` (conteo, primera imagen, primer boceto con fila en `sketches`). Mantener `GRAPH_NOTE_COLUMNS` para consultas de 1 nota/búsqueda. En foco, refresco diferencial por `updated_at` o diferir fuera del frame de entrada.
- **Impacto:** 88,1 vs 158,5 ms a 10k y 275,8 vs 661,2 ms a 50k (mapeo de 10k filas: 2,9 ms); abrir lienzo y volver del editor mucho más rápido. **Riesgo:** medio; `db-queries-extra.test.ts:325-329` espera `idx_attachments_note_state_kind` en el plan de la consulta de notas y hay que ajustar esa aserción; cubrir paridad de conteos/imagen/boceto.

### P0 · El mantenimiento en segundo plano monopoliza `writeQueue`
- **Dónde:** `database.ts:376-416,59-64,297-312,217-295`.
- **Por qué:** `scheduleBackground` encola `repairFts`/`backfillNoteTags` completos en la misma cola serial que `saveNote`/`updatePlacement`; el primer guardado tras actualizar versión espera a que termine todo el backfill. `backfillNoteTags` hace por nota `DELETE` + `INSERT`(s) de etiquetas (~3 sentencias/nota, 30k sentencias a 10k notas) más `tagRowsForBody` (que parsea Markdown) y `repairFts` recorre notas/mapa en lotes.
- **Arreglo:** procesar un lote por vez reprogramando el siguiente con `setTimeout(…, 0/50)` y una bandera `userWritePending` que pause el mantenimiento mientras haya escrituras de usuario; en `backfillNoteTags`, un `DELETE … WHERE note_id IN (…)` y un `INSERT` multi-fila por lote (como `database.ts:97-106`).
- **Impacto:** primer guardado tras migración queda a ≤1 lote (~ms) en vez de segundos; búsqueda/etiquetas se activan al completar. **Riesgo:** bajo-medio; conservar reintento y marcadores.

### P1 · `saveNote` hace 13–14 sentencias por guardado y reescribe etiquetas aunque no cambien
- **Dónde:** `notes.ts:68-164`; `database.ts:113-144,89-107`.
- **Por qué:** cada sentencia paga `prepareAsync`+`execute`+`finalize` (más compilación SQL) dentro de una transacción en la escritura; `replaceNoteFts` usa 5 sentencias en actualización (SELECT rowid, DELETE FTS, DELETE mapa, INSERT FTS, INSERT mapa), `replaceNoteTags` siempre hace DELETE + INSERT, y `updatedHeight` hace UPDATE y, si no existe, INSERT. El JS del cuerpo es pequeño (≤1,5 ms a 50k): el coste está en ida y vuelta y commit.
- **Arreglo:** en `replaceNoteFts`, `DELETE FROM notes_fts WHERE rowid = (SELECT fts_rowid FROM notes_fts_map WHERE note_id = ?)` (respaldo `DELETE FROM notes_fts WHERE note_id = ?` solo si `changes===0`), luego `INSERT` FTS y `INSERT OR REPLACE INTO notes_fts_map` sin borrar el mapa (el rowid nuevo no choca); comparar `tagRowsForBody(existing.body)` con el nuevo y saltar DELETE/INSERT si son iguales; sustituir UPDATE+INSERT de `placements` por un único `INSERT … ON CONFLICT(note_id) DO UPDATE SET height = excluded.height, updated_at = excluded.updated_at` (conservando la altura de `p` solo al insertar).
- **Impacto:** ~13–14 → ~9 sentencias por guardado (~30–35 % menos), sin churn de índices de etiquetas. **Riesgo:** bajo; mantener mensajes de error y semántica de `document_state`.

### P1 · Guardar boceto inserta elementos uno a uno
- **Dónde:** `sketches.ts:42-45,110-144`.
- **Por qué:** un boceto con 200 elementos ejecuta ~204 sentencias dentro de la transacción (SELECT previos, UPDATE, DELETE, 200 INSERT, UPDATE adjunto); medido CPU SQL 2,2 ms → 0,75 ms con lotes de 50, pero en dispositivo dominan ~600 cruces nativos y bloquean la cola. `insertSketchAttachment` y `restore.ts:74-81` repiten el patrón.
- **Arreglo:** `INSERT INTO geometry_elements (…) VALUES (?,…),(…)` en trozos de 50 (9 variables/fila = 450 < 999) en `insertSketchAttachment` y `saveSketchElements`; opcionalmente diferenciar por `id` comparando `params_json/style_json` para actualizar solo cambiados.
- **Impacto:** 200 elementos pasan de ~204 a ~9 sentencias por persistencia; p95 de guardado de boceto y cola libre antes. **Riesgo:** bajo.

### P1 · Candidatas de etiqueta: unión con `notes` por cada fila de `note_tags`
- **Dónde:** `search.ts:34-64`; `schema.ts:305-315`; `WritingBar.tsx:36,114-116`.
- **Por qué:** cada `#` (debounce 180 ms) agrupa todas las filas del rango de prefijo y hace una búsqueda por PK en `notes` solo para `deleted_at IS NULL`; con prefijo `#` es todo el espacio. Medido 19–44 ms a 10k y 212 ms a 50k; con `#tema1` 4,9 ms a 10k.
- **Arreglo:** sustituir el `JOIN notes n` por `AND t.note_id NOT IN (SELECT id FROM notes WHERE workspace_id = ? AND deleted_at IS NOT NULL)` (SQLite materializa el conjunto de borradas una vez y usa filtro bloom; mismas filas verificadas) y aplicar el mismo cambio a `tagCandidatesQuery()`.
- **Impacto:** 8,5 ms a 10k (2,3–5× más rápido), 1,9 ms con `#tema1`; elimina el tirón de teclear `#` en espacios grandes. **Riesgo:** bajo; los tests de plan siguen viendo `idx_note_tags_lookup`.

### P1 · Amplificación de escrituras de posiciones/alturas
- **Dónde:** `notes.ts:177-193`; `useCanvasGestures.ts:58-88`; `useCanvasActions.ts:686`.
- **Por qué:** `updatePlacement` es autocommit por llamada; al abrir el lienzo las alturas medidas de hasta 140 nodos generan hasta 140 transacciones/commits (con `FULL`, un fsync cada uno) y mover N notas ejecuta N commits en paralelo a la cola.
- **Arreglo:** añadir `updatePlacements(workspaceId, items)` que haga un bucle `UPDATE` dentro de un único `withWriteTransaction`; en `flushPendingHeights` agrupar todos los `changed` en una llamada y usarla también en el movimiento múltiple.
- **Impacto:** hasta 140 commits → 1 al abrir; N → 1 al mover en bloque. **Riesgo:** bajo.

### P1 · `getSketchRecord` lee y parsea toda la geometría solo para consultar `updatedAt`
- **Dónde:** `sketches.ts:71-104`; `useNoteMedia.ts:154-161`.
- **Por qué:** `refreshAttachments` llama `getSketchRecord` por cada boceto solo para comparar `meta.updatedAt`; la función carga todos los `geometry_elements`, hace `JSON.parse` y `sanitizeElement` por elemento, y si el boceto cambió `loadSketchForEdit` lo vuelve a leer.
- **Arreglo:** añadir `getSketchMeta(attachmentId)` que solo una `attachments JOIN sketches` (1 consulta, sin elementos) y usarlo en `useNoteMedia.ts:156`; `getSketchRecord` conserva su firma.
- **Impacto:** abrir nota con bocetos evita leer/parsear geometría dos veces; clave en bocetos con muchos elementos. **Riesgo:** bajo.

### P1 · Restaurar paquete inserta fila por fila dentro de una sola transacción
- **Dónde:** `restore.ts:22-85` (notas 30-42, aristas 43-58, adjuntos 59-83, elementos 74-81).
- **Por qué:** un paquete de 1k notas ejecuta ~7k sentencias secuenciales (nota, colocación, FTS×2, etiquetas×2, aristas, adjuntos, elementos) en la conexión de escritura, bloqueando la cola durante segundos.
- **Arreglo:** `INSERT` multi-fila en lotes de 50 para notas, colocaciones, aristas, adjuntos y elementos; acumular etiquetas y usar un `DELETE`/`INSERT` por lote; para FTS, asignar rowids explícitos consecutivos y mapear en lote, o mantener las 2 sentencias por nota hasta validar.
- **Impacto:** ~7k → ~150 sentencias; restauración notablemente más corta. **Riesgo:** medio; orden de FK, rollback y rowids FTS.

### P1 · `synchronous` por defecto en WAL: un fsync por commit
- **Dónde:** `database.ts:32-36`.
- **Por qué:** no se fija `PRAGMA synchronous`; con WAL el valor por defecto es `FULL` y cada transacción sincroniza. Medido en `L:` (escritorio): p50 1,12 ms / p95 3,59 ms con `FULL` vs 0,04 / 0,06 ms con `NORMAL`; en almacenamiento móvil la diferencia suele ser mayor.
- **Arreglo:** `PRAGMA synchronous = NORMAL` en `configureConnection` (solo conexión de escritura) tras `journal_mode = WAL`.
- **Impacto:** reduce guardados, bocetos, movimientos e importación; decisión de producto. **Riesgo:** medio: con `NORMAL` un corte de energía/OS puede perder la última transacción confirmada (la base sigue íntegra); medir en dispositivo antes de activar.

### P2 · Arranque: ~13 idas y vueltas secuenciales
- **Dónde:** `database.ts:32-36,317-371`.
- **Por qué:** 3 `execAsync` por conexión, `PRAGMA user_version`, `FTS_SQL` + `sqlite_master`, 2 `readMarker` y conteos (estos últimos medidos en 0,01–0,02 ms: no son CPU, son cruces nativos). La segunda conexión se abre tras verificar la primera.
- **Arreglo:** un solo `execAsync` con los PRAGMA por conexión (sin `journal_mode` en la lectura); una única `getFirstAsync` con `sqlite_master`, marcadores y conteos; abrir la conexión de lectura en paralelo a la verificación. **Impacto:** 4–6 cruces menos (~1–3 ms según dispositivo). **Riesgo:** bajo.

### P2 · Búsqueda FTS y paginación
- **Dónde:** `schema.ts:283-293`; `search.ts:142-154`.
- **Por qué:** a 10k un término común mide 9–21 ms y a 50k 61–66 ms (raros 0,2 ms); `OFFSET` profundo reordena todas las coincidencias. El respaldo LIKE sin coincidencias recorre todos los cuerpos (11,9/56,2 ms medidos). `ORDER BY rank` y `prefix='2 3'` no dieron mejora medible.
- **Arreglo:** keyset/rank cursor o límite de páginas acumuladas (R19); no añadir índice de prefijo sin medición en dispositivo. **Impacto:** evita degradación con resultados profundos; suficiente a 10k con FTS. **Riesgo:** bajo.

### P2 · Consultas/índices menores
- **Dónde:** `suggestions.ts:195-196,248-251`; `notes.ts:19-30`; `schema.ts:135-137,154`; `database.ts:32-36`.
- **Acciones:** filtrar `listPendingSuggestions` por `source_id` en SQL (hoy carga todas las pendientes del espacio y filtra en JS); `getNoteWithPlacement` puede resolver en 1 consulta cuando no se pasa `workspaceId` (`WHERE n.id=? AND n.deleted_at IS NULL`); en una futura v5 (requiere actualizar `db-integrity.test.ts:372-373`) añadir `edges(workspace_id, created_at)` (orden medido 19 ms/10k aristas), `notes(workspace_id, created_at)` (b-tree temporal en `loadWorkspaceGraph`) y `suggestions(workspace_id, source_id, status)`; evaluar `cache_size=-8000`/`temp_store=MEMORY` midiendo en dispositivo (no medido aquí). `createSuggestionsForNote` filtra 200 candidatas en ~0,1–1,3 ms: no es cuello de botella.

## Victorias rápidas (micro-tareas de un archivo)

1. `search.ts:34-49` (+`schema.ts:305-315`): `NOT IN` de notas borradas en candidatas de etiqueta (medido 19→8,5 ms a 10k).
2. `database.ts:113-144`: `replaceNoteFts` de 5 a 3 sentencias (DELETE con subconsulta + `INSERT OR REPLACE` del mapa sin borrar).
3. `notes.ts:88,145-163`: saltar etiquetas si `tagRowsForBody` no cambió y hacer UPSERT único de colocación con `updatedHeight`.
4. `sketches.ts:42-45,133-141`: `INSERT` multi-fila de elementos en lotes de 50 (200 elementos: ~204→~9 sentencias).
5. `database.ts:32-36,354-371`: agrupar PRAGMA y combinar marcadores/conteos/`sqlite_master` en una consulta.
6. `notes.ts:19-30`: `getNoteWithPlacement` en una sola consulta si falta `workspaceId`.
7. `suggestions.ts:195-196`: filtrar sugerencias pendientes por `source_id` en SQL.
8. `notes.ts:177-193`: añadir `updatePlacements` batch (después usarlo en `useCanvasGestures.ts:87` y `useCanvasActions.ts:686`).
9. `sketches.ts:71-104`: añadir `getSketchMeta` ligero (y llamarlo desde `useNoteMedia.ts:156`).
10. `database.ts:32-36`: `PRAGMA synchronous = NORMAL` (decisión de durabilidad; medido p95 3,59→0,06 ms en escritorio).

## Límites

Todo lo medido es SQLite en memoria con `bun:sqlite` en escritorio; no incluye el puente JSI de expo-sqlite, la serialización de filas en Hermes, disco móvil ni render. Los presupuestos (guardado texto p95 ≤120 ms, búsqueda ≤60 ms a 10k) deben confirmarse con `performance.mark` (`save_ms`, `search_ms`, `open_canvas_ms`) en release Android/iOS antes de cerrar cada punto.
