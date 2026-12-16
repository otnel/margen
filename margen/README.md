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

Los menús y avisos propios sustituyen al diálogo nativo del sistema: pulsar prolongadamente una nota abre un menú anclado (sin fondo oscuro), las acciones generales viven en las hojas modales y las confirmaciones/avisos usan `useDialog` y `Toast`. Los diálogos abiertos desde una hoja se incrustan en la superficie anfitriona (`ModalSurface`/`dialogHost`) en lugar de apilar un segundo `Modal` nativo, que iOS rechaza.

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
npm run typecheck               # tsc --noEmit — limpio
npm run lint                    # expo lint — 0 errores; 0 advertencias
npm test                        # bun test tests/unit — 895 pruebas / 66 archivos
npx expo-doctor                 # 20/20 comprobaciones
```

Rendimiento del dominio del lienzo (escritorio, datos sintéticos; no mide SQLite, render ni dispositivo):

```bash
bun run tests/benchmarks/spatial.ts   # resultados e interpretación en docs/BENCHMARKS.md
```

La exportación de bundles `dist/verification/` (Hermes iOS y Android + `metadata.json`) confirma que Metro compila ambos bundles; no sustituye una compilación nativa.

> **Windows:** si la ruta del proyecto es larga, la compilación C++ de Reanimated con Ninja puede fallar por el límite de 260 caracteres (MAX_PATH). Usa una ruta corta (p. ej. `L:\m`) o una unidad con ruta breve para compilar el APK.

## Qué incluye

Implementado en código y cubierto por las comprobaciones anteriores; la verificación en dispositivo físico sigue pendiente en varios puntos (ver [`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md) y [`docs/DESIGN_QUALITY_GATES.md`](docs/DESIGN_QUALITY_GATES.md)).

| ID | Función | Estado |
|---|---|---|
| F01 | Espacios locales: crear, cambiar, renombrar, eliminar con confirmación; aislamiento por `workspace_id` en cada consulta | ✅ |
| F02 | Captura y guardado durable: tocar el lienzo abre una nota sin título obligatorio; autosave con debounce, estado «Guardando…» / «Guardado» solo tras confirmar en SQLite, reintento y borradores vacíos sin residuos | ✅ |
| F03 | Lienzo: pan, pinch-zoom anclado, doble vía de zoom (+/−/ajustar/100 %), arrastrar nodos con conectores en vivo, arrastrar una conexión con vista previa en el hilo de UI, duplicar nota, alinear en cuadrícula, cámara persistente por espacio, modo «Mover» con flechas, estadísticas de nota, localizar (centrar y resaltar), menú contextual anclado y popover de relación | ✅ |
| F04 | Editor Markdown con formato en vivo, edición de texto nativa, deshacer/rehacer, barra contextual (encabezado, negrita, cursiva, lista, cita, código, enlace), comandos `/`, `@` y `#`, vista previa segura; herramientas de nota: plantillas, estadísticas con enlaces entrantes, esquema, copiar Markdown, insertar fecha y duplicar; salida protegida con `usePreventRemove`/`useHardwareBack` | ✅ |
| F05 | Adjuntos: imágenes (galería) y archivos (documentos) hasta 25 MB, copiados al almacenamiento de la app, miniaturas, vista previa, compartir, quitar; comprobación de espacio antes de copiar sin perder texto | ✅ |
| F06 | Bocetos: lápiz con presión capturada y aplicada, borrador, deshacer/rehacer, guardado y reedición de trazos, exportación PNG y SVG; instrumentos auxiliares **Medir**, **Transportador** y **Cuadrícula/snap**; limpiar boceto con confirmación y deshacer; navegación accesible de elementos geométricos | ✅ |
| F07 | Grafo manual rediseñado: 6 tipos de relación (3 simétricas, 3 dirigidas), puertos distribuidos por cara, ruta natural o con esquiva de obstáculos, flechas abiertas de 10.5 × 4.8 u con retroceso 0.8 u, puntos sólidos de 2.75 u sin contorno (simétrica: ambos extremos; dirigida: solo origen; referencia mutua: ninguno), píldora de tipo al enfocar; prevención de duplicados y auto-conexiones, desconexión y lista de conexiones; enlaces internos `nota://` derivados del texto | ✅ |
| F08 | Búsqueda FTS5 con prefijos y respaldo LIKE, resultados paginados y estables al teclear, abrir nota o localizar centrando el lienzo sin abrirla, búsqueda exacta por etiqueta | ✅ |
| F09 | Context Pack v1 (ZIP: `manifest.json`, `contexto.md`, `grafo.json`, `notas/`, `adjuntos/`, `sketches/` con hashes SHA-256), Markdown, copiar texto y restauración validada como espacio nuevo | ✅ |
| F10 | Sugerencias locales honestas (motor heurístico de palabras clave, sin red): notas candidatas del mismo espacio, motivo textual, línea discontinua azul con punta abierta y punto en el origen, píldora y panel «Sugerencia local» con «Motor local por palabras clave · revisa antes de conectar»; aceptar/rechazar con feedback persistido | ✅ |
| F17 | Instrumentos de precisión: regla (guía arrastrable + segmentos alineados + ajuste numérico) y compás (círculo/arco con centro, radio, ángulos; confirmar/descartar); selección y edición numérica de segmentos, círculos y arcos; todo con undo/redo y persistencia | ✅ |
| — | **Lentes de pensamiento** (Explorar, Preguntar, Relacionar, Recordar, Enfocar): énfasis puro sobre el mapa, sin mover notas, cámara ni selección; píldora superior + hoja accesible; en `overview` se desactivan visualmente | ✅ |
| — | **Desprender pensamiento**: selección → nota nueva enlazada con el fragmento y `[Título](nota://id)` a 48 u a la derecha; la nota fuente no cambia; toast «Pensamiento desprendido.» con **Deshacer**; alternativa en el menú de la nota | ✅ |
| — | **Naturalezas de nota**: pregunta (marca `?`), cita (cursiva, peso 500, filete), lista (peso 500) y anuncio accesible; `comp.surface` aún no se consume en `NoteNode` | ✅ parcial |
| — | **Continuidad visual al abrir nota**: transición por rect origen→pantalla (220 ms, opacidad 0.4→1) que no bloquea el primer carácter; desactivada con Reduce Motion | ✅ |
| — | Centro de herramientas del espacio: **Resumen** (notas, conexiones, palabras, etiquetas, lectura, medios), **Etiquetas**, **Plantillas**, **Duplicados** y **Más conectadas**, con abrir y localizar | ✅ |

### Experiencia y sistemas actuales

- **Kit de diálogos y menús propios:** `DialogProvider`/`useDialog` (`confirm`/`notice`), `ConfirmDialog`, `Sheet`, `CenteredModal`, `ModalSurface`, `ModalHeader`, `ActionMenu`, `Toast`, `TextField`, `dialogHost` y `ErrorBoundary` en `src/components/`. No se usa `Alert.alert` del sistema. `ModalSurface` admite `embedded`/`hostsDialogs`: un diálogo lanzado desde una hoja se pinta dentro de ella.
- **Kit de componentes compartido:** `Checkbox`, `RadioRow`, `ChoiceChip`, `SectionLabel`, `StatTile`, `FloatingPanel`, `BusyOverlay`, `Button`/`IconButton`/`RowAction`, `Icon` (iconografía SVG de trazo uniforme) e `interaction` (anillo de foco y alfa), más `hooks/useAnnounce` (`useAnnounce`/`useAnnounceChange`) para anuncios VoiceOver/TalkBack. Todo se apoya en tokens; sin colores ni radios ad hoc.
- **Centro de herramientas (`ToolsSheet`):** hoja «Herramientas» con Resumen (4 tiles, tiempo de lectura y notas con medios), Etiquetas (chips que abren la búsqueda con la etiqueta), Plantillas (crean una nota nueva con la plantilla), Duplicados (pares casi idénticos, 5 visibles + «Mostrar más», abrir o localizar) y Más conectadas (hasta 3 notas con sus conexiones).
- **Herramientas de nota:** en el menú de la nota: **Plantillas…** (hoja con 8 plantillas que inserta en el cursor; reversible con Deshacer), **Insertar fecha de hoy** («16 de diciembre de 2026»), **Esquema de la nota** (encabezados por nivel), **Estadísticas** (palabras, caracteres, lectura, tokens, enlaces internos, etiquetas y **enlaces entrantes** clicables), **Copiar Markdown** y **Duplicar nota**. En el editor, duplicar exige guardar antes y se rechaza con aviso si la nota referencia medios adjuntos.
- **Utilidades del lienzo:** el arrastre de conexión escribe la vista previa en shared values de Reanimated (hilo de UI, sin re-render por frame); el menú contextual permite **Duplicar nota**; la hoja de acciones permite **Alinear en cuadrícula** (columnas según el viewport, persistente y con aviso si ya estaban alineadas) y **Zoom 100 %** sin mover el centro; **Ver estadísticas** abre `NoteStatsSheet`; **Localizar** centra y resalta temporalmente la nota desde búsqueda, lista accesible y herramientas (con «Volver» para restaurar la cámara cuando aplica).
- **Bocetos:** barra principal con las seis herramientas base (lápiz, borrador, regla, compás, selección, mano), zoom y ajustar; **Más** agrupa **Medir** (distancia y ángulo entre puntos o de un objeto), **Transportador** (mide un ángulo o lo convierte en arco) y **Cuadrícula** (rejilla de 50 u con ajuste de tinta y geometría). El botón **Limpiar boceto** pide confirmación, conserva «Deshacer» y anuncia el resultado. La selección incluye navegador accesible de elementos («Anterior»/«Siguiente», lista y anuncios) además de duplicar/eliminar y edición numérica.
- **Hápticas opcionales:** `src/design/haptics.ts` degrada a no-op sin módulo o en web. En iOS usa los generadores de UIKit; en Android prefiere `performAndroidHapticsAsync` con `AndroidHaptics` (`selection→Segment_Tick`, `impactLight→Clock_Tick`, `impactMedium→Context_Click`, `success→Confirm`, `warning/error→Reject`) para respetar el ajuste del sistema, con caída a los generadores clásicos si la API o la constante no existen. Nunca es la única señal.
- **Lista accesible paginada:** `OutlineSheet` muestra 60 notas y 60 conexiones por página con «Mostrar más», orden alfabético estable, casillas de selección y acción independiente de localizar.
- **Búsqueda por etiqueta:** tocar una etiqueta en la vista previa o en Herramientas abre `SearchSheet` con `initialTag` y busca la etiqueta exacta; `noteLinks` ignora código y URLs.
- **Estadísticas y utilidades de conocimiento:** `src/domain/knowledge.ts` expone `noteStats`, `buildTagIndex`, `extractBacklinks`, `findDuplicates` y `outlineFromBody`, todos con entrada en la interfaz (estadísticas de nota, herramientas, esquema) y pruebas.
- **Plantillas de nota:** `src/domain/templates.ts` define 8 plantillas (idea, reunión, diario, tarea, lectura, pregunta, proyecto, decisión), `templateBody` e `insertTemplate`; se usan en el menú de nota y en Herramientas.
- **Salida sin pérdida:** nota y boceto usan `usePreventRemove` y `useHardwareBack` para vaciar cambios antes de salir por gesto/botón; un fallo mantiene la pantalla con reintento.
- **Sistemas de diseño v0.3:** composición editorial por contenido (`noteSurface`, zoom semántico con el mismo `NoteNode` y pilas de papel en resumen), conectores con puertos por hueco, curvas/ortogonales con obstáculos, puntas abiertas solo en dirigidas y etiquetas solo al enfocar; manipulación directa; documento con texto, imágenes, bocetos y archivos en un solo flujo con tokens `adjunto://` humanizados al exportar.
- **Lentes de pensamiento:** `src/features/lenses/lensPresentation.ts` evalúa de forma pura las cinco lentes (`explorar`, `preguntar`, `relacionar`, `recordar`, `enfocar`) y devuelve solo IDs a resaltar, recuento y pista; no filtra posiciones ni desmonta nodos. `CanvasTopBar` muestra `LensPill` y `LensSheet` (`LensControl.tsx`) ofrece las opciones con `RadioRow` y «Mostrar todo»; `CanvasStage`/`NoteNode`/`EdgesLayer` aplican énfasis (borde azul 1.5 px, atenuado `subtle`, aristas azul o a 0.18) y `CanvasOverlaysHost` muestra la pista «Lente · resultado» con «Salir». Atrás/Escape sale primero de la lente; en `overview` el énfasis se apaga visualmente. El cambio se anuncia una vez con `useAnnounceChange`.
- **Desprender pensamiento:** `src/features/editor/detachThought.ts` construye `fragmento + "\n\n— Desprendido de [Título](nota://id)"` sin tocar el cuerpo fuente; `DetachActionBar.tsx` aparece sobre la fila contextual cuando hay selección en edición en vivo y `NoteMenuSheet` ofrece «Desprender selección en nota nueva» como alternativa accesible. `useNoteEditorHandlers.detachSelection` guarda primero la fuente, coloca la nota nueva 48 u a la derecha con `detachedPlacement`, aplica háptica de éxito y muestra el toast «Pensamiento desprendido.» con «Deshacer» (elimina la nota hija). La línea dirigida surge del enlace `nota://` existente.
- **Naturalezas de nota:** `composition.ts` añade `nature` (`question`/`quote`/`list`) ortogonal a `kind` mediante `detectNoteNature`; `NoteNode` pinta la marca discreta `?`, la cursiva y filete de cita y el peso de lista, y anuncia «Pregunta.»/«Cita.» cuando el título no lo expresa. Los bloques de código nunca se reinterpretan. Pendiente: aplicar `comp.surface` para dejar fragmentos y medios sin marco.
- **Conectores rediseñados:** puertos distribuidos por cara, controles de curva de 24–110 u (`controlDistance`), enrutado con obstáculos (holgura 14 u, radio 12 u), trazo 1.25/2 px con opacidad base 0.9 (0.82 compacto, 0.86 denso), flechas abiertas de 10.5 × 4.8 u con retroceso 0.8 u y marcadores +0.35, puntos sólidos de 2.75 u sin contorno con semántica por tipo y píldora de tipo al enfocar. La sugerencia local usa línea discontinua azul, punta abierta, punto en el origen y píldora «Sugerencia local».
- **Continuidad visual de apertura:** `useCanvasActions.openNote` pasa `originX/Y/W/H` de la nota en pantalla a `/nota/[id]`; `enterTransition.ts` calcula la transformación y `EnteringPage` la anima en 220 ms (opacidad 0.4→1) solo cuando el documento ya está cargado. Con Reduce Motion, sin origen válido o sin dimensiones el editor se muestra directamente; nunca bloquea el foco, el teclado ni el primer carácter.
- **Investigación y criterios:** [`docs/RESEARCH_GUIDELINES.md`](docs/RESEARCH_GUIDELINES.md) sintetiza las reglas operativas y [`docs/research/`](docs/research/) guarda las fuentes primarias (`apple-hig.md`, `material-android.md`, `wcag-accessibility.md`, `rn-expo-smoothness.md`, `spatial-note-ux.md`); [`docs/IDENTITY_EXPLORATION.md`](docs/IDENTITY_EXPLORATION.md) documenta la exploración de identidad y su estado real; [`docs/DESIGN_EXCELLENCE.md`](docs/DESIGN_EXCELLENCE.md) mantiene el checklist implementado/pendiente.
- **Marca e iconografía:** `assets/` contiene `icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, `splash-icon.png`, `splash-icon-dark.png` y `favicon.png` con la marca monocromática (línea de margen azul + chevrón de tinta sobre papel `#F7F7F7`), sin gradientes ni guías de plano. `app.json` configura splash claro (`#FFFFFF`) y oscuro (`#101010`), icono adaptativo Android y favicon.

## Pendiente (P1/P2, no incluido en este MVP)

- **F11 Dictado (Hex / voz local):** no implementado; se recomienda el dictado del teclado del sistema. No se añadió un botón que simule una función inexistente.
- **F12 Búsqueda semántica / embeddings**, **F13 Context Pack con presupuesto de tokens inteligente**, **F15 IA multimodal (OCR/descripciones)**, **F16 Sync/colaboración**.
- **F14 Escala jerárquica (clústeres, R*Tree, nivel de detalle):** el esquema está preparado por workspace e índices y el dominio tiene índice espacial/resumen, pero el render no implementa agregaciones para millones de notas. El benchmark de escritorio está en [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md) (sin SQLite, render ni dispositivo).
- **F18 Instrumentos avanzados:** escuadra, cinta de medición como objeto persistente, formas Bézier y lazo. La herramienta **Medir**, el **Transportador** y la **Cuadrícula/snap** ya están implementados.
- **IA remota opcional (Ollama):** no incluida; las sugerencias son locales y deterministas. La interfaz está aislada en `src/domain/suggestions.ts` para añadir un proveedor después.
- **Margen interactivo persistente:** las anotaciones por bloque con anclaje, el esquema v5 y la constelación nombrada de `docs/IDENTITY_EXPLORATION.md` siguen pendientes. «Desprender pensamiento» ya está implementado desde la selección; no depende de una tabla de anotaciones.
- **Naturalezas de nota — superficie:** `composeNote` calcula `comp.surface` (`ink`/`paper`/`media`), pero `NoteNode` aún pinta `noteSurface` en todos los casos; fragmentos y medios sin tarjeta queda pendiente.
- **Cifrado en reposo y papelera recuperable:** pendientes; el borrado pide confirmación pero no es reversible.
- **Duplicar notas con medios adjuntos:** el editor rechaza la duplicación si el cuerpo referencia medios; en el lienzo se copian el cuerpo y la colocación, pero no se clonan adjuntos ni bocetos.
- **Verificación nativa:** builds iOS/Android, VoiceOver/TalkBack, Dynamic Type, hápticas reales, gestos, splash/permisos, exportación nativa y rendimiento en dispositivo siguen pendientes de comprobar. Ver [`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md) y [`docs/DESIGN_QUALITY_GATES.md`](docs/DESIGN_QUALITY_GATES.md).

## Arquitectura

Rutas Expo Router delgadas en `src/app/`; capacidades en `src/features/<cap>/` (con módulos `screen/` para lienzo, editor y boceto); casos de uso en `src/application/`; lógica pura en `src/domain/`; adaptadores en `src/infrastructure/` (SQLite con fachada `db/repository.ts` sobre `db/repositories/*`, archivos y export/import); primitivas de UI en `src/components/` y tokens/tema/hápticas en `src/design/`.

Detalle de capas, reglas de dependencia y deuda conocida: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Inventario de archivos y exportaciones: [`docs/FILE_TAXONOMY.md`](docs/FILE_TAXONOMY.md). Notas de plataforma: [`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md). Benchmarks: [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md). Criterios y estado de calidad: [`docs/DESIGN_QUALITY_GATES.md`](docs/DESIGN_QUALITY_GATES.md). Identidad y checklist de excelencia: [`docs/IDENTITY_EXPLORATION.md`](docs/IDENTITY_EXPLORATION.md) y [`docs/DESIGN_EXCELLENCE.md`](docs/DESIGN_EXCELLENCE.md). Investigación: [`docs/RESEARCH_GUIDELINES.md`](docs/RESEARCH_GUIDELINES.md) y [`docs/research/`](docs/research/). Organización del trabajo por olas: [`docs/AGENT_WORKFLOW.md`](docs/AGENT_WORKFLOW.md). Auditorías: [`ACCESSIBILITY_AUDIT.md`](docs/ACCESSIBILITY_AUDIT.md), [`PERFORMANCE_AUDIT.md`](docs/PERFORMANCE_AUDIT.md), [`DESIGN_REVIEW.md`](docs/DESIGN_REVIEW.md), [`PLATFORM_AUDIT.md`](docs/PLATFORM_AUDIT.md) y su contraste con el código en [`AUDIT_RESOLUTION.md`](docs/AUDIT_RESOLUTION.md).

```text
src/
  app/                      Rutas Expo Router (sin tabs ni navbar)
    _layout.tsx             Stack raíz, arranque de BD/directorios, tema, proveedores y ErrorBoundary
    index.tsx               Re-exporta features/canvas/screen/CanvasScreen
    nota/[id].tsx           Compone hooks y componentes de features/editor/screen
    boceto/[id].tsx         Re-exporta features/sketch/screen/SketchEditorScreen
  application/
    attachments.ts          Casos de uso de adjuntos y bocetos (archivo + BD)
  components/               Kit de diálogos/menús y componentes compartidos + iconos + interacción
  design/                   tokens.ts, theme.ts, haptics.ts, motion.ts (helpers M3/Reduce Motion)
  domain/                   Lógica pura, sin React Native (probada con bun test)
    types.ts, ids.ts, text.ts, markdown.ts, knowledge.ts, graph.ts
    suggestions.ts, mediaTokens.ts, documentOperations.ts, documentHistory.ts
    geometry.ts, sketch.ts, sketchRevision.ts, templates.ts
    contextPack.ts, sha256.ts
  features/
    canvas/                 NoteNode, EdgesLayer, overlays, composition (naturalezas), layout, spatial, arrange + screen/ (LensControl, CanvasOverlaysHost…)
    editor/                 Editor en vivo, comandos, vista previa, medios, políticas, WritingBar, caretTracking, detachThought + screen/ (DetachActionBar, enterTransition…)
    lenses/                 lensPresentation.ts (lentes de pensamiento puras)
    sketch/                 SketchPreview, herramientas de medición/cuadrícula + screen/
    tools/                  ToolsSheet y toolsPresentation (resumen, etiquetas, plantillas, duplicados)
    graph/ search/ outline/ export/ workspaces/   Hojas modales
  hooks/                    useHardwareBack, useAnnounce
  infrastructure/
    db/                     schema.ts (v4), database.ts, repository.ts (fachada) + repositories/*
    files/                  fileStore.ts, filePolicy.ts
    export/                 zipService.ts, packService.ts
tests/unit/                 66 archivos de pruebas con bun test (895 pruebas)
tests/benchmarks/           Benchmark espacial (script manual, no test unitario)
docs/research/              Fuentes primarias (HIG, Material, WCAG, UX espacial, suavidad RN/Expo)
docs/workflows/             Scripts de orquestación de las olas de trabajo (no código de la app)
```

### Persistencia

- SQLite `margen.db` con WAL, `foreign_keys = ON` y migración por `PRAGMA user_version` (esquema v4).
- Tablas: `workspaces`, `notes`, `placements`, `attachments`, `sketches`, `geometry_elements`, `edges`, `suggestions`, `app_settings`, `note_tags`, `notes_fts` (FTS5, `unicode61 remove_diacritics 2`; si no está disponible se usa `LIKE`) y `notes_fts_map` (mapa `note_id → rowid` para borrar FTS en O(log n)). El acceso pasa por la fachada `src/infrastructure/db/repository.ts`, que re-exporta los módulos de `src/infrastructure/db/repositories/`.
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

- **Reanimated + SVG** en lugar de Skia para conectores y bocetos: permite animar conectores y la vista previa de conexión en el hilo de UI y exportar PNG con `react-native-view-shot`.
- **Sugerencias honestas:** se etiquetan «Sugerencia local» en la píldora de la línea y en el panel, con el aviso «Motor local por palabras clave · revisa antes de conectar»; el motor es heurístico (palabras en común, sin red) y no hay modelo generativo ni envío de notas a la red. No se presenta como IA ni como certeza.
- **Dictado** queda fuera del MVP; no hay micrófono ni permisos de audio.
- **Duplicado de notas:** el editor bloquea la copia si el cuerpo referencia medios adjuntos; el lienzo copia cuerpo y colocación, sin clonar adjuntos ni bocetos.
- **Rendimiento:** las mediciones del dominio están en [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md). Son cifras de escritorio sobre datos sintéticos; no miden SQLite, render nativo, frame time ni dispositivos, y no certifican 60 fps ni 1M de notas.
- **Pruebas:** 895 pruebas unitarias en 66 archivos (dominio, geometría, hashes, Markdown, conocimiento/estadísticas, plantillas, layout/rediseño, canvas/arrange, conectores y puertos, naturaleza de notas, lentes de pensamiento, desprender pensamiento, continuidad de apertura, seguimiento de cursor, tokens de movimiento, tokens de medios, documento, DB/archivos, herramientas y round-trip del Context Pack). Faltan E2E en dispositivo real y evaluación formal de accesibilidad (VoiceOver/TalkBack).
