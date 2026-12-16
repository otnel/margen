# Margen — aplicación nativa (MVP local-first)

Aplicación de notas espaciales descrita en [`../DESIGN.md`](../DESIGN.md). Construida con **Expo SDK 58 / React Native 0.88 / TypeScript**, almacenamiento local con **expo-sqlite** (WAL + FTS5) y archivos en el directorio privado de la app. Sin cuenta, sin backend y sin telemetría.

## Escribir en el lienzo

Toca un espacio en blanco para crear una nota. El bloque cambia de aspecto al escribir y conserva el Markdown original. En el menú de la nota, **Editar Markdown completo** muestra los delimitadores y los destinos de los enlaces.

| Escribe | Resultado |
|---|---|
| `# Viaje`, `## Día uno` | Encabezados de hasta seis niveles. Deja un espacio después de los signos. |
| `! Reservar hoy`, `? A qué hora`, `> Texto` | Aviso importante, pregunta y cita |
| `**texto**`, `*texto*`, `***texto***` | Negrita, cursiva y ambas a la vez |
| `==hoy==`, `~~ayer~~`, `` `código` `` | Resaltado, tachado y código |
| `- Pan`, `1. Agua`, `- [ ] Café`, `- [x] Té` | Listas y tareas. Intro continúa la lista y otro Intro en una línea vacía la termina. Al cerrar el teclado con ✓ puedes marcar las casillas. |
| `#viaje`, `@Oaxaca` | Etiqueta y búsqueda de una nota para enlazar. Al seleccionar una nota aparece una flecha en el lienzo. |
| `/` | Comandos de escritura. Escribe algunas letras para filtrar o desliza la fila de opciones. |

Prueba `/emoji`, `/tarea`, `/referencia` y `/separador`. **Sugerir** compara palabras de notas del mismo espacio y **Resumen** extrae frases del texto actual. Ambos funcionan en el dispositivo. La búsqueda de etiquetas ignora código y direcciones web.

Los enlaces internos conservan el ID de la nota aunque cambie su título. La flecha se deriva del enlace y desaparece al quitarlo. Una conexión manual entre las mismas notas tiene prioridad. Al restaurar un Context Pack se actualizan los destinos incluidos en él. En la vista previa, tocar una etiqueta abre la búsqueda con esa etiqueta exacta.

Los menús y avisos propios sustituyen al diálogo nativo del sistema: pulsar prolongadamente una nota abre un menú anclado (sin fondo oscuro), las acciones generales viven en las hojas modales y las confirmaciones/avisos usan `useDialog` y `Toast`.

## Ejecutar

```bash
npm install
npx expo start --android        # Expo Go o development build
# o compilar e instalar la app nativa:
npx expo run:android
npx expo run:ios                # requiere macOS
```

Comprobaciones:

```bash
npm run typecheck               # tsc --noEmit
npm run lint                    # expo lint
npm test                        # pruebas unitarias con bun test (tests/unit)
npx expo-doctor                 # 20/20 comprobaciones
```

Rendimiento del dominio del lienzo:

```bash
bun run tests/benchmarks/spatial.ts   # resultados e interpretación en docs/BENCHMARKS.md
```

> **Windows:** si la ruta del proyecto es larga, la compilación C++ de Reanimated con Ninja puede fallar por el límite de 260 caracteres (MAX_PATH). Usa una ruta corta (p. ej. `L:\m`) o una unidad con ruta breve para compilar el APK.

## Qué incluye (P0)

Implementado en código y cubierto por las comprobaciones anteriores; la verificación en dispositivo físico sigue pendiente en varios puntos (ver [`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md) y [`docs/DESIGN_QUALITY_GATES.md`](docs/DESIGN_QUALITY_GATES.md)).

| ID | Función | Estado |
|---|---|---|
| F01 | Espacios locales: crear, cambiar, renombrar, eliminar con confirmación; aislamiento por `workspace_id` en cada consulta | ✅ |
| F02 | Captura y guardado durable: tocar el lienzo abre una nota sin título obligatorio; autosave con debounce, estado «Guardando…» / «Guardado» solo tras confirmar en SQLite, reintento y borradores vacíos sin residuos | ✅ |
| F03 | Lienzo: pan, pinch-zoom anclado, doble vía de zoom (+/−/ajustar), arrastrar nodos con conectores en vivo, cámara persistente por espacio, modo «Mover» con flechas (sin arrastrar), menú contextual anclado y popover de relación | ✅ |
| F04 | Editor Markdown con formato en vivo, edición de texto nativa, deshacer/rehacer, barra de formato contextual (encabezado, negrita, cursiva, lista, cita, código, enlace), comandos `/`, `@` y `#`, vista previa segura sin HTML/scripts; salida protegida con `usePreventRemove`/`useHardwareBack` | ✅ |
| F05 | Adjuntos: imágenes (galería) y archivos (documentos) hasta 25 MB, copiados al almacenamiento de la app, miniaturas, vista previa, compartir, quitar; comprobación de espacio antes de copiar sin perder texto | ✅ |
| F06 | Bocetos: lápiz con presión capturada y aplicada, borrador, deshacer/rehacer, guardado y reedición de trazos, exportación PNG y SVG dentro del Context Pack | ✅ |
| F07 | Grafo manual: 6 tipos de relación (3 simétricas, 3 dirigidas con flecha), prevención de duplicados y auto-conexiones, desconexión y lista de conexiones; enlaces internos `nota://` derivados del texto | ✅ |
| F08 | Búsqueda FTS5 con prefijos y respaldo LIKE, resultados paginados y estables al teclear, abrir nota o localizar centrando el lienzo sin abrirla, búsqueda exacta por etiqueta | ✅ |
| F09 | Context Pack v1 (ZIP: `manifest.json`, `contexto.md`, `grafo.json`, `notas/`, `adjuntos/`, `sketches/` con hashes SHA-256), Markdown, copiar texto y restauración validada como espacio nuevo | ✅ |
| F10 | Sugerencias locales (motor de palabras clave, sin red): notas candidatas del mismo espacio, motivo, línea discontinua azul «Sugerencia de IA», aceptar/rechazar con feedback persistido | ✅ |
| F17 | Instrumentos de precisión: regla (guía arrastrable + segmentos alineados + ajuste numérico) y compás (círculo/arco con centro, radio, ángulos; confirmar/descartar); selección y edición numérica de segmentos, círculos y arcos; todo con undo/redo y persistencia | ✅ |

### Experiencia y sistemas actuales

- **Diálogos, hojas y menús propios:** `DialogProvider`/`useDialog` (`confirm`/`notice`), `ConfirmDialog`, `Sheet`, `CenteredModal`, `ModalSurface`, `ActionMenu`, `ModalHeader`, `Toast` y `TextField` en `src/components/`. No se usa `Alert.alert` del sistema; los menús de nota y relación son anclados y no bloquean el lienzo.
- **Hápticas opcionales:** `src/design/haptics.ts` envuelve `expo-haptics` con degradación a no-op (web, módulo ausente o error). Se usan en selección, conexión, guardado y advertencias; nunca son la única señal.
- **Lista accesible paginada:** `OutlineSheet` muestra 60 notas y 60 conexiones por página con «Mostrar más», orden alfabético estable, casillas de selección y acción independiente de localizar.
- **Búsqueda por etiqueta:** tocar una etiqueta en la vista previa abre `SearchSheet` con `initialTag` y busca la etiqueta exacta; `noteLinks` ignora código y URLs.
- **Estadísticas y utilidades de conocimiento:** el menú de nota permite **Copiar referencia** (`[título](nota://id)`), **Crear nota enlazada** y **Ver estadísticas** (palabras, caracteres, minutos de lectura, tokens estimados y conexiones). Helpers puros en `src/domain/knowledge.ts`: `noteStats`, `buildTagIndex`, `extractBacklinks`, `findDuplicates`, `outlineFromBody`; los cuatro últimos tienen pruebas pero aún no entrada en la interfaz.
- **Plantillas de nota (dominio):** `src/domain/templates.ts` define 8 plantillas (idea, reunión, diario, tarea, lectura, pregunta, proyecto, decisión), `templateBody` e `insertTemplate`; cubiertas por `tests/unit/templates.test.ts`. Todavía no hay entrada en la interfaz.
- **Salida sin pérdida:** nota y boceto usan `usePreventRemove` y `useHardwareBack` para volcar cambios antes de salir por gesto/botón.
- **Sistemas de diseño v0.3:** composición editorial por contenido (`noteSurface`, zoom semántico con el mismo `NoteNode` y pilas de papel en resumen), conectores con puertos por hueco, curvas/ortogonales con obstáculos, puntas abiertas solo en dirigidas y etiquetas solo al enfocar; manipulación directa; documento con texto, imágenes, bocetos y archivos en un solo flujo con tokens `adjunto://` humanizados al exportar.

## Pendiente (P1/P2, no incluido en este MVP)

- **F11 Dictado (Hex / voz local):** no implementado; se recomienda el dictado del teclado del sistema. No se añadió un botón que simule una función inexistente.
- **F12 Búsqueda semántica / embeddings**, **F13 Context Pack con presupuesto de tokens inteligente**, **F15 IA multimodal (OCR/descripciones)**, **F16 Sync/colaboración**.
- **F14 Escala jerárquica (clústeres, R*Tree, nivel de detalle):** el esquema está preparado por workspace e índices y el dominio tiene índice espacial/resumen, pero el render no implementa agregaciones para millones de notas. El benchmark de escritorio está en [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md) (sin SQLite, render ni dispositivo).
- **F18 Instrumentos avanzados:** escuadra, transportador, cinta de medición, cuadrícula/snapping, formas Bézier y lazo.
- **IA remota opcional (Ollama):** no incluida; las sugerencias son locales y deterministas. La interfaz está aislada en `src/domain/suggestions.ts` para añadir un proveedor después.
- **Cifrado en reposo y papelera recuperable:** pendientes; el borrado pide confirmación pero no es reversible.
- **Plantillas en la interfaz:** el catálogo existe en dominio y pruebas; falta conectarlo a la creación/edición de notas.
- **Verificación nativa:** builds iOS/Android, VoiceOver/TalkBack, Dynamic Type, hápticas reales, gestos, splash/permisos y rendimiento en dispositivo siguen pendientes de comprobar. Ver [`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md).

## Arquitectura

Rutas Expo Router delgadas en `src/app/`; capacidades en `src/features/<cap>/` (con módulos `screen/` para lienzo, editor y boceto); casos de uso en `src/application/`; lógica pura en `src/domain/`; adaptadores en `src/infrastructure/` (SQLite con fachada `db/repository.ts` sobre `db/repositories/*`, archivos y export/import); primitivas de UI en `src/components/` y tokens/tema/hápticas en `src/design/`.

Detalle de capas, reglas de dependencia y deuda conocida: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Inventario de archivos y exportaciones: [`docs/FILE_TAXONOMY.md`](docs/FILE_TAXONOMY.md). Notas de plataforma: [`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md). Benchmarks: [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md). Criterios y estado de calidad: [`docs/DESIGN_QUALITY_GATES.md`](docs/DESIGN_QUALITY_GATES.md).

```text
src/
  app/                      Rutas Expo Router (sin tabs ni navbar)
    _layout.tsx             Stack raíz, arranque de BD/directorios, tema, proveedores y ErrorBoundary
    index.tsx               Re-exporta features/canvas/screen/CanvasScreen
    nota/[id].tsx           Compone hooks y componentes de features/editor/screen
    boceto/[id].tsx         Re-exporta features/sketch/screen/SketchEditorScreen
  application/
    attachments.ts          Casos de uso de adjuntos y bocetos (archivo + BD)
  domain/                   Lógica pura, sin React Native (probada con bun test)
    types.ts, ids.ts, text.ts, markdown.ts, knowledge.ts, graph.ts
    suggestions.ts, mediaTokens.ts, documentOperations.ts, documentHistory.ts
    geometry.ts, sketch.ts, sketchRevision.ts, templates.ts
    contextPack.ts, sha256.ts
  features/
    canvas/                 NoteNode, EdgesLayer, overlays, composition, layout, spatial + screen/
    editor/                 Editor en vivo, comandos, vista previa, medios, políticas + screen/
    sketch/                 SketchPreview, herramientas + screen/
    graph/ search/ outline/ export/ workspaces/   Hojas modales
  infrastructure/
    db/                     schema.ts, database.ts, repository.ts (fachada) + repositories/*
    files/                  fileStore.ts, filePolicy.ts
    export/                 zipService.ts, packService.ts
  components/               Diálogos, hojas, menús, toast, botones, iconos, ErrorBoundary, interacción
  hooks/                    useHardwareBack
  design/                   tokens.ts, theme.ts, haptics.ts
tests/unit/                 Pruebas con bun test (dominio, DB, archivos, layout, presentación, escritura, plantillas)
tests/benchmarks/           Benchmark espacial (script manual, no test unitario)
```

### Persistencia

- SQLite `margen.db` con WAL, `foreign_keys = ON` y migración por `PRAGMA user_version`.
- Tablas: `workspaces`, `notes`, `placements`, `attachments`, `sketches`, `geometry_elements`, `edges`, `suggestions`, `app_settings` y `notes_fts` (FTS5, `unicode61 remove_diacritics 2`; si no está disponible se usa `LIKE`). El acceso pasa por la fachada `src/infrastructure/db/repository.ts`, que re-exporta los módulos de `src/infrastructure/db/repositories/`.
- Archivos bajo `<documentos>/margen/workspaces/<workspaceId>/`: adjuntos originales y `*.sketch.json` con los trazos libres. La geometría precisa vive en `geometry_elements`.
- Cada mutación que cruza tablas ocurre en `withExclusiveTransactionAsync`; los borrados eliminan filas y luego archivos (mejor esfuerzo). Guardar una nota nunca informa «Guardado» antes de que SQLite confirme.

### Aislamiento

Cada consulta filtra por `workspace_id`. `addEdge`, `saveNote` y la restauración validan que las notas pertenezcan al espacio antes de escribir; los archivos se guardan en carpetas por espacio.

### Context Pack v1

```text
context-pack.zip
  manifest.json       esquema, espacio, alcance, notas, adjuntos, relaciones, exclusiones, hashes SHA-256
  contexto.md         índice, notas completas y relaciones (datos, no instrucciones)
  grafo.json          nodos con posición/tamaño + relaciones
  notas/<id>.md       cuerpo original completo
  adjuntos/<id>.<ext> adjuntos originales (imagen/archivo)
  sketches/<id>.json  trazos + elementos geométricos versionados
  sketches/<id>.svg   geometría vectorial de intercambio
```

La restauración valida esquema, rutas relativas seguras, límites de tamaño (protección contra ZIP bombs), hashes SHA-256, referencias entre notas/relaciones/adjuntos y parámetros geométricos finitos. Los IDs se remapean y el paquete se inserta como un **espacio nuevo** en una transacción; si algo falla se limpian los archivos preparados.

### Decisiones y límites conocidos

- **Reanimated + SVG** en lugar de Skia para conectores y bocetos: permite animar los conectores mientras se arrastra un nodo y exportar PNG con `react-native-view-shot`.
- **Sugerencias honestas:** se etiquetan «Sugerencia de IA» como pide el diseño, pero el panel aclara que el motor es local por palabras clave; no hay modelo generativo ni se envían notas a la red.
- **Dictado** queda fuera del MVP; no hay micrófono ni permisos de audio.
- **Rendimiento:** las mediciones del dominio están en [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md). Son cifras de escritorio sobre datos sintéticos; no miden SQLite, render nativo, frame time ni dispositivos, y no certifican 60 fps ni 1M de notas.
- **Pruebas:** las pruebas unitarias cubren dominio, geometría, hashes, Markdown, conocimiento/estadísticas, plantillas, layout/rediseño, tokens de medios, documento, DB/archivos y round-trip del Context Pack. Faltan E2E en dispositivo real y evaluación formal de accesibilidad (VoiceOver/TalkBack).
