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

Los enlaces internos conservan el ID de la nota aunque cambie su título. La flecha se deriva del enlace y desaparece al quitarlo. Una conexión manual entre las mismas notas tiene prioridad. Al restaurar un Context Pack se actualizan los destinos incluidos en él.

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
npm test                        # pruebas unitarias de dominio con bun test
npx expo-doctor                 # 20/20 comprobaciones
```

> **Windows:** si la ruta del proyecto es larga, la compilación C++ de Reanimated con Ninja puede fallar por el límite de 260 caracteres (MAX_PATH). Usa una ruta corta (p. ej. `L:\m`) o una unidad con ruta breve para compilar el APK.

## Qué incluye (P0)

| ID | Función | Estado |
|---|---|---|
| F01 | Espacios locales: crear, cambiar, renombrar, eliminar con confirmación; aislamiento por `workspace_id` en cada consulta | ✅ |
| F02 | Captura y guardado durable: tocar el lienzo abre una nota sin título obligatorio; autosave con debounce, estado «Guardando…» / «Guardado» solo tras confirmar en SQLite, reintento y borradores vacíos sin residuos | ✅ |
| F03 | Lienzo: pan, pinch-zoom anclado, doble vía de zoom (+/−/ajustar), arrastrar nodos con conectores en vivo, cámara persistente por espacio, modo «Mover» con flechas (sin arrastrar) | ✅ |
| F04 | Editor Markdown con formato en vivo, edición de texto nativa, deshacer/rehacer, barra de formato contextual (encabezado, negrita, cursiva, lista, cita, código, enlace), vista previa segura sin HTML/scripts | ✅ |
| F05 | Adjuntos: imágenes (galería) y archivos (documentos) hasta 25 MB, copiados al almacenamiento de la app, miniaturas, vista previa, compartir, quitar; comprobación de espacio antes de copiar sin perder texto | ✅ |
| F06 | Bocetos: lápiz con presión capturada y aplicada, borrador, deshacer/rehacer, guardado y reedición de trazos, exportación PNG y SVG dentro del Context Pack | ✅ |
| F07 | Grafo manual: 6 tipos de relación (3 simétricas, 3 dirigidas con flecha), prevención de duplicados y auto-conexiones, desconexión y lista de conexiones | ✅ |
| F08 | Búsqueda FTS5 con prefijos y respaldo LIKE, resultados paginados, abrir nota centrando el lienzo | ✅ |
| F09 | Context Pack v1 (ZIP: `manifest.json`, `contexto.md`, `grafo.json`, `notas/`, `adjuntos/`, `sketches/` con hashes SHA-256), Markdown, copiar texto y restauración validada como espacio nuevo | ✅ |
| F10 | Sugerencias locales (motor de palabras clave, sin red): notas candidatas del mismo espacio, motivo, línea discontinua azul «Sugerencia de IA», aceptar/rechazar con feedback persistido | ✅ |
| F17 | Instrumentos de precisión: regla (guía arrastrable + segmentos alineados + ajuste numérico) y compás (círculo/arco con centro, radio, ángulos; confirmar/descartar); selección y edición numérica de segmentos, círculos y arcos; todo con undo/redo y persistencia | ✅ |

También: lista accesible de notas y conexiones (con casillas de selección), modo oscuro según el sistema, tokens de diseño de `DESIGN.md`, objetivos táctiles de 44 px y etiquetas accesibles.

### Sistemas de diseño v0.3

- **Composición espacial:** las notas son hojas (`noteSurface`) con composición editorial derivada del contenido (fragmento, prosa, encabezado, código o media), sin bordes de campo de formulario; el zoom semántico usa el mismo `NoteNode` en detalle y compacto, y pilas de papel agrupadas en el resumen.
- **Geometría de conectores:** puertos por hueco real, rectas en bandas solapadas, curvas cortas en diagonal, enrutado ortogonal redondeado alrededor de notas intermedias, trazo constante en pantalla, puntas abiertas solo en relaciones dirigidas y etiquetas solo al enfocar.
- **Manipulación directa:** pulsación larga abre un menú anclado a la nota (sin fondo oscuro); seleccionar muestra un punto de conexión arrastrable (o toque de destino como alternativa); al conectar o tocar un conector aparece un control contextual de tipo/dirección/quitar junto a la relación.
- **Composición documental:** texto, imágenes, bocetos y archivos conviven en bloques ordenados; medios nativos a proporción original sin sección de adjuntos; selección con acciones contextuales (abrir/editar, tamaño proporcional, quitar); tokens internos `adjunto://` humanizados en exportación.

## Pendiente (P1/P2, no incluido en este MVP)

- **F11 Dictado (Hex / voz local):** no implementado; se recomienda el dictado del teclado del sistema. No se añadió un botón que simule una función inexistente.
- **F12 Búsqueda semántica / embeddings**, **F13 Context Pack con presupuesto de tokens inteligente**, **F15 IA multimodal (OCR/descripciones)**, **F16 Sync/colaboración**.
- **F14 Escala jerárquica (clústeres, R*Tree, nivel de detalle):** el esquema está preparado por workspace e índices, pero el render del MVP no implementa agregaciones para millones de notas.
- **F18 Instrumentos avanzados:** escuadra, transportador, cinta de medición, cuadrícula/snapping, formas Bézier y lazo.
- **IA remota opcional (Ollama):** no incluida; las sugerencias son locales y deterministas. La interfaz está aislada en `src/domain/suggestions.ts` para añadir un proveedor después.
- **Cifrado en reposo y papelera recuperable:** pendientes; el borrado pide confirmación pero no es reversible.
- **iOS:** el código es multiplataforma (Expo), pero en este entorno Windows solo se compiló y probó Android.

## Arquitectura

```text
src/
  app/                      Rutas Expo Router (sin tabs ni navbar)
    _layout.tsx             Stack raíz, inicialización de BD y tema
    index.tsx               Lienzo, acciones, búsqueda, exportación, sugerencias
    nota/[id].tsx           Editor de nota (autosave, Markdown, adjuntos)
    boceto/[id].tsx         Editor de boceto (tinta + geometría + instrumentos)
  application/
    attachments.ts          Casos de uso de adjuntos y bocetos (archivo + BD)
  domain/                   Lógica pura, sin React Native (probada con bun test)
    types.ts                Entidades e invariantes
    text.ts / markdown.ts   Títulos, extractos, parser Markdown seguro, formato
    graph.ts                Tipos de relación, canonicalización y deduplicación
    suggestions.ts          Motor de sugerencias locales y motivos
    geometry.ts             Reglas, compás, segmentos, círculos, arcos (radianes)
    sketch.ts               Trazos, borrador, validación, SVG de intercambio
    contextPack.ts          Construcción y validación estricta del Context Pack v1
    sha256.ts               SHA-256 puro en TypeScript
  features/
    canvas/                 NoteNode, EdgesLayer (Reanimated + SVG), layout matemático
    editor/                 Vista previa Markdown
    graph/ search/ outline/ export/ workspaces/    Hojas modales
    sketch/                 SketchPreview
    editor/                 Documento nativo: bloques, medios inline, vista previa
  infrastructure/
    db/                     Esquema SQLite v1, migraciones, repositorio
    files/                  expo-file-system (File/Directory/Paths), hashes
    export/                 ZIP (fflate), exportación, restauración
  components/               Primitivas accesibles (Sheet, Icon, Toast, etc.)
  domain/mediaTokens.ts     Tokens de medios, inserción, migración y humanización de exportación
  design/                   Tokens claros/oscuros derivados de DESIGN.md
tests/unit/                 Pruebas de dominio, layout, documento y escritura en vivo
```

### Persistencia

- SQLite `margen.db` con WAL, `foreign_keys = ON` y migración por `PRAGMA user_version`.
- Tablas: `workspaces`, `notes`, `placements`, `attachments`, `sketches`, `geometry_elements`, `edges`, `suggestions`, `app_settings` y `notes_fts` (FTS5, `unicode61 remove_diacritics 2`; si no está disponible se usa `LIKE`).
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

- **Reanimated + SVG** en lugar de Skia para conectores y bocetos (alternativa contemplada en `DESIGN.md`): permite animar los conectores mientras se arrastra un nodo y exportar PNG con `react-native-view-shot`.
- **Sugerencias honestas:** se etiquetan «Sugerencia de IA» como pide el diseño, pero el panel aclara que el motor es local por palabras clave; no hay modelo generativo ni se envían notas a la red.
- **Dictado** queda fuera del MVP; no hay micrófono ni permisos de audio.
- **Pruebas:** las pruebas unitarias cubren dominio, geometría, hashes, Markdown, layout/rediseño, tokens de medios, documentos y round-trip del Context Pack. Falta prueba E2E automatizada en dispositivo real y evaluación formal de accesibilidad (VoiceOver/TalkBack).
