# Arquitectura — Margen
Estado: 2026-12-16. Fuentes: `DESIGN.md` (Technical Architecture), `AGENTS.md`, `README.md` y el árbol `src/` + `tests/`.
App local-first Expo SDK 58 / React Native 0.88 / TypeScript strict, sin backend, cuenta ni telemetría. Persistencia: SQLite (`expo-sqlite`, WAL, FTS5 con respaldo LIKE) + archivos privados (`expo-file-system`). Rutas: Expo Router en `src/app/` (sin tabs ni navbar). Alias `@/*` → `src/*` (`tsconfig.json`). No añadir dependencias sin justificarlo.
## Capas y reglas de dependencia
```text
app/ (rutas Expo Router)  →  features/ (UI + lógica de capacidad)  →  application/ (casos de uso)
      │                              │                                     │
      ├──────────► components/ ◄─────┤                                     ├──► domain/ (TS puro)
      │                              └──────────► design/                  └──► infrastructure/
      └──────────────────────────────────────────────────────────────────────────► (adaptadores)
```
| Capa | Ruta | Responsabilidad | Puede importar |
|---|---|---|---|
| Dominio | `src/domain/` | Modelos, reglas, parsers, geometría, Context Pack. TS puro, sin React/RN/Expo. | Solo `domain/` |
| Diseño | `src/design/` | Tokens de `DESIGN.md` (fuente única visual), tema claro/oscuro, hápticas seguras. | Tokens; `theme` importa RN; `haptics` importa `expo-haptics` con degradación |
| Componentes | `src/components/` | Primitivas accesibles genéricas (hojas, diálogos, botones, iconos, toast, error). | `design/`, RN |
| Aplicación | `src/application/` | Casos de uso que coordinan dominio + infraestructura (adjuntos y bocetos). | `domain/`, `infrastructure/` |
| Infraestructura | `src/infrastructure/` | Adaptadores: SQLite (`db/`), archivos (`files/`), ZIP/export/import (`export/`). | `domain/`; `db/` entre sí; `export/` puede usar `db/` y `files/` |
| Features | `src/features/<cap>/` | UI y lógica de una capacidad (`canvas`, `editor`, `sketch`, `graph`, `search`, `outline`, `export`, `workspaces`). Helpers puros `*Presentation`/`*Policy`/`layout`/`spatial` sin RN. | `design/`, `components/`, `domain/`, `application/`; `infrastructure/` solo deuda |
| Hooks | `src/hooks/` | Hooks React transversales sin dueño de feature (`useHardwareBack`). | RN/Expo y `domain/` |
| Rutas | `src/app/` | Pantallas Expo Router: `_layout.tsx` (arranque, ErrorBoundary), `index.tsx`, `nota/[id].tsx`, `boceto/[id].tsx`. | Cualquier capa inferior |
| Pruebas | `tests/unit/` | `bun test` sobre módulos puros (dominio, presentación, layout, tokens). Imports relativos `../../src/...`. | `src/` sin RN (más lecturas de `app.json` en tests de config) |
**Reglas**
- `domain/` nunca importa React, React Native, Expo ni capas superiores; es lo único que debe poder ejecutarse en `bun test` sin mocks.
- Las features no importan `src/app/`; un feature puede importar otro solo por su módulo público (hoy: `canvas/NoteNode → editor/spanStyle`, `editor/NativeMediaBlock → sketch/SketchPreview`).
- Las rutas son delgadas cuando se refactoricen: la pantalla vive en `features/<cap>/screen/` y el archivo de ruta solo re-exporta el componente por defecto.
- `components/` no conoce dominio, infraestructura ni features; recibe props y tokens.
- **Deuda conocida:** `app/` habla con `repository`/`fileStore`/`packService` directamente en lugar de pasar siempre por `application/`; varias hojas de `features/` (`SearchSheet`, `OutlineSheet`, `ExportSheet`, `ConnectSheet`, `ConnectionsSheet`, `WorkspaceSheet`, `WritingBar`, `NativeMediaBlock`) consultan `repository`/`fileStore`; `CanvasSketchPreview` usa `application/attachments`. Al tocar esas zonas, mover el acceso a datos a `application/` o a callbacks pasados por la pantalla.
- Escrituras SQLite: siempre por `withWriteTransaction`/`runWrite` (`db/database.ts`), nunca transacciones anidadas. Guardar primero, indexar después.
## Convenciones
- **Nombres:** componentes y pantallas en `PascalCase.tsx`; hooks `useX.ts`; helpers puros en `camelCase.ts` (`*Presentation.ts`, `*Policy.ts`, `composition.ts`, `layout.ts`, `spatial.ts`); adaptadores `*Service.ts`; rutas en minúsculas (`nota/[id].tsx`). Exports nombrados; `export default` solo en pantallas de ruta. Identificadores y APIs en inglés; comentarios y textos de UI en español.
- **Puro vs React:** toda fórmula, parser, validación, proyección de estado o texto va en `domain/` o en un módulo `.ts` sin RN que pueda importar `bun test`; los `.tsx` solo renderizan e interactúan. Las features separan `*Presentation` (datos derivados, paginación, etiquetas) de su `*.tsx`.
- **Tokens:** `const theme = useTheme(); const c = theme.colors;` y `theme.spacing`, `theme.radius`, `theme.touchTarget`, `theme.motion`, `theme.typography`, `theme.iconSizes`, `theme.iconStroke`, `theme.layout`. Nunca literales de color/tamaño en componentes; cualquier cambio de color se valida en `tests/unit/design-contrast.test.ts` (WCAG, claro y oscuro).
- **Aislamiento por workspace:** cada consulta del repositorio recibe `workspaceId` y filtra por `workspace_id`; enlaces, etiquetas, búsqueda, sugerencias, medios y exportación se limitan al espacio activo (`domain/knowledge.ts` excluye destinos ajenos/borrados/self; `remapNoteLinks`/`remapMediaReferences` al importar). Restaurar un paquete crea un espacio nuevo. El workspace es separación lógica, no cifrado.
- **Texto de UI (español, tú, sin voseo):** etiquetas cortas y descriptivas («Nueva nota», «Volver al lienzo», «Guardar», «Exportar contexto», «No se pudo guardar»); sin eslóganes ni certeza atribuida a la IA; los errores dicen qué pasó y qué hacer sin culpar al usuario; el autosave no muestra confirmaciones redundantes y nunca anuncia «Guardado» antes de confirmar SQLite.
- **Accesibilidad:** objetivos táctiles 44 (`touchTarget`) / 48 en Android (`touchTargetAndroid`); `accessibilityLabel`/`role`/`state` y `accessibilityLiveRegion` para estado; alternativas visibles a arrastrar/pellizcar (mover con flechas, tocar destino, lista accesible); `Reduce Motion` con `useReducedMotion`; nada depende solo del color; hápticas opcionales y nunca única señal; no desactivar escalado de texto; foco visible y restaurado al cerrar modales.
## God files y refactor planificado
| Archivo | Líneas | Problema | Destino |
|---|---|---|---|
| `src/app/index.tsx` | 1676 | Pantalla, cámara, gestos, conexiones, sugerencias, importación y 10 hojas en un archivo | `features/canvas/screen/` + hooks; ruta de 3 líneas |
| `src/app/nota/[id].tsx` | 1093 | Autosave, historial, medios, adjuntos, etiquetas y visor juntos | `features/editor/screen/` + hooks |
| `src/app/boceto/[id].tsx` | 1243 | Gestos, persistencia, instrumentos, paneles numéricos y export | `features/sketch/screen/` + hooks |
| `src/infrastructure/db/repository.ts` | 1317 | ~55 funciones y 9 tablas en un módulo | `db/repository/` con fachada `index.ts` |
| `src/domain/contextPack.ts` | 845 | Construcción, humanización y validación/importación mezcladas | `domain/context-pack/` con fachada `contextPack.ts` |
| `src/features/canvas/layout.ts` | 689 | Composición, cámara, conectores y enrutado juntos | `canvas/geometry/*` con fachada `layout.ts` |
| `spatial.ts` (557), `EdgesLayer.tsx` (550), `domain/geometry.ts` (676), `domain/markdown.ts` (664) | — | Segunda ronda si crecen | Submódulos por tema dentro de su carpeta |
**Destinos concretos (misma API pública, fachadas con re-export)**
- `index.tsx` → `src/app/index.tsx` re-exporta `CanvasScreen` desde `features/canvas/screen/CanvasScreen.tsx`. Hooks: `useCanvasCamera` (cámara, zoom, fit, persistencia), `useCanvasGraph` (workspaces, carga/refresh, notas/aristas), `useNoteDrag`, `useNoteSelection` (selección, mover, borrar), `useConnectionDraft` (punto de conexión, arrastre, finalizar), `useRelationPopover`, `useSuggestionsFlow`, `useCanvasImport`, `useCanvasSheets`. Componentes: `CanvasViewport`, `OverviewEdges`, `CanvasTopBar`, `SelectionBar`, `MovePad`, `SuggestionCard`, `BusyOverlay`, `NoteContextMenu`, `CanvasMenuSheet`, `CanvasSheets` (agrupa Workspace/Search/Outline/Export/Connect/Connections). `styles.ts` propio.
- `nota/[id].tsx` → `src/app/nota/[id].tsx` re-exporta `NoteEditorScreen` desde `features/editor/screen/NoteEditorScreen.tsx`. Hooks: `useNoteAutosave` (debounce, flush, estado, draft), `useNoteDocumentHistory` (undo/redo, agrupación, selección), `useNoteMedia` (adjuntos, imágenes/archivos, retirada/recuperación/purga, ancho), `useNoteBackGuard` (Android/back, AppState), `useNoteTags` (búsqueda de etiquetas, enlaces). Componentes: `NoteHeader`, `EditorBanners`, `EditorBody`, `RetainedMediaSheet`, `NoteMenuSheet`, `ImageViewerModal`, más `styles.ts`.
- `boceto/[id].tsx` → `src/app/boceto/[id].tsx` re-exporta `SketchEditorScreen` desde `features/sketch/screen/SketchEditorScreen.tsx`. Hooks: `useSketchPersistence` (debounce/flush/error), `useSketchHistory` (undo/redo), `useSketchGestures` (pan/zoom/tinta/borrador), `useSketchInstruments` (regla, compás, selección y formularios numéricos), `useSketchExport` (PNG/SVG). Componentes: `SketchStage`, `SketchHeader`, `RulerPanel`, `CompassPanel`, `ElementPanel`, `NumField`, `ExportPreview`.
- `repository.ts` → `db/repository/index.ts` re-exporta todo (los consumidores no cambian): `rows.ts` (tipos de fila y mappers), `settings.ts`, `workspaces.ts` (workspaces + cámara), `notes.ts` (notas, placements, `loadWorkspaceGraph`, `countNotes`), `search.ts` (`searchNotes`, `listWritingCandidates`), `edges.ts`, `suggestions.ts`, `attachments.ts`, `sketches.ts`, `restore.ts` (`restorePackData`). Todos usan `withWriteTransaction` desde `../database`.
- `contextPack.ts` → `domain/context-pack/` con `contextPack.ts` como fachada: `types.ts` (constantes, interfaces, `PackScope`), `errors.ts` (`ContextPackBuildError`, `PackAbortError`, abort), `paths.ts` (`isSafePackId/Path/EntryPath`, `safeExtension`), `collector.ts` (`createPackFileCollector`, `preflightPackSize`, `preflightContextPack`, `PACK_LIMITS`), `build.ts` (`buildContextPack`, `humanizeMediaTokens`), `validate.ts` (`validateContextPack`, `ParsedContextPack`).
- `layout.ts` → `features/canvas/geometry/` con `layout.ts` como fachada: `types.ts` (`Rect`, `Point`), `camera.ts` (zoom, fit, centrado, `findFreeSpot`, `edgeBounds`), `nodes.ts` (alturas/rect), `connectors.ts` (`naturalGeometry`, `edgePathD`, flechas, etiquetas, muestreo), `routing.ts` (`routeEdge`, `roundedPolylinePath`, `sourceArrowBase`, obstáculos).
**Reglas del refactor:** un archivo objetivo a la vez; mover código sin cambiar comportamiento ni firmas; conservar cada export actual mediante fachada (no romper imports de tests ni consumidores); extraer primero helpers puros con pruebas, luego hooks, luego JSX; mantener typecheck, lint y `npm test` en verde en cada paso; sin dependencias nuevas; no mezclar cambios de diseño con el split.
## ¿Dónde pongo el código nuevo?
| Necesidad | Ubicación |
|---|---|
| Regla, parser, cálculo, texto, grafo, geometría, token, Context Pack | `src/domain/<tema>.ts` (TS puro, sin RN) |
| Caso de uso que combina BD + archivos + dominio | `src/application/<tema>.ts` |
| Migración, tabla, consulta SQL, transacción | `src/infrastructure/db/schema.ts` / `database.ts` / submódulo de `repository.ts` |
| Archivo local, ruta de adjunto/sketch | `src/infrastructure/files/fileStore.ts` |
| ZIP, exportar, compartir, importar paquete | `src/infrastructure/export/` |
| Color, espaciado, tipografía, movimiento, háptica | `src/design/tokens.ts` (+ `theme.ts` / `haptics.ts`; añadir contraste a `design-contrast.test.ts`) |
| Primitiva UI reutilizable y accesible | `src/components/` |
| UI o lógica de una capacidad concreta | `src/features/<cap>/`; lógica pura en `*Presentation.ts`/`*Policy.ts`, hooks en `use*.ts` |
| Hook compartido entre features | `src/hooks/` |
| Pantalla o composición de ruta | `src/app/...` delgada + `features/<cap>/screen/` |
| Prueba unitaria de lógica pura | `tests/unit/<área>.test.ts` (`bun test`); benchmark en `tests/benchmarks/` |
| Nota operativa de plataforma/QA | `docs/` |
