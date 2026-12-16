# Arquitectura — Margen
Estado: 2026-12-16 (final). Fuentes: `../DESIGN.md` (Technical Architecture), `AGENTS.md`, `README.md`, `docs/FILE_TAXONOMY.md` y el árbol `src/` + `tests/`.
App local-first Expo SDK 58 / React Native 0.88 / TypeScript strict, sin backend, cuenta ni telemetría. Persistencia: SQLite (`expo-sqlite`, WAL, FTS5 con respaldo LIKE, esquema v4) + archivos privados (`expo-file-system`). Rutas: Expo Router en `src/app/` (sin tabs ni navbar). Alias `@/*` → `src/*` (`tsconfig.json`). No añadir dependencias sin justificarlo.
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
| Dominio | `src/domain/` | Modelos, reglas, parsers, conocimiento/utilidades (`knowledge.ts`: estadísticas, etiquetas, backlinks, duplicados, esquema), plantillas (`templates.ts`), geometría, bocetos, Context Pack. TS puro, sin React/RN/Expo. | Solo `domain/` |
| Diseño | `src/design/` | Tokens de `DESIGN.md` (fuente única visual), tema claro/oscuro, hápticas seguras (`haptics.ts`: iOS con generadores UIKit; Android con `performAndroidHapticsAsync`/`AndroidHaptics` y caída a generadores clásicos; no-op si falla). | Tokens; `theme` importa RN; `haptics` importa `expo-haptics` con degradación |
| Componentes | `src/components/` | Primitivas accesibles, kit de diálogos/menús y kit compartido: `DialogProvider`/`useDialog`, `ConfirmDialog`, `CenteredModal`, `ModalSurface` (con `embedded`/`hostsDialogs`), `dialogHost`, `Sheet`, `ActionMenu`, `ModalHeader`, `Toast`, `TextField`, `Checkbox`, `RadioRow`, `ChoiceChip`, `SectionLabel`, `StatTile`, `FloatingPanel`, `BusyOverlay`, `Button`/`IconButton`/`RowAction`, `Icon`, `ErrorBoundary`, `interaction` (foco/anillo/alfa web). | `design/`, RN/Expo; no conoce dominio, infraestructura ni features |
| Aplicación | `src/application/` | Casos de uso que coordinan dominio + infraestructura (adjuntos y bocetos). | `domain/`, `infrastructure/` |
| Infraestructura | `src/infrastructure/` | Adaptadores: SQLite (`db/schema.ts`, `db/database.ts`, fachada `db/repository.ts` + `db/repositories/*`), archivos (`files/fileStore.ts`, `files/filePolicy.ts`), ZIP/export/import (`export/`). | `domain/`; `db/` entre sí; `export/` puede usar `db/` y `files/`; `filePolicy.ts` es puro |
| Features | `src/features/<cap>/` | UI y lógica de una capacidad (`canvas`, `editor`, `sketch`, `tools`, `graph`, `search`, `outline`, `export`, `workspaces`). `screen/` agrupa pantalla, hooks y componentes de la pantalla. Helpers puros `*Presentation`/`*Policy`/`layout`/`spatial`/`composition`/`arrange`/`commands`/`liveMarkdown`/`editorFlow`/`anchorRecovery`/`markdownCache`/`sketchTools`/`noteTools` sin RN. | `design/`, `components/`, `hooks/`, `domain/`, `application/`; `infrastructure/` solo deuda conocida; otro feature únicamente por su módulo público |
| Hooks | `src/hooks/` | Hooks React transversales sin dueño de feature: `useHardwareBack` (atrás Android) y `useAnnounce` (`useAnnounce`/`useAnnounceChange` para VoiceOver/TalkBack). | RN/Expo y `design/` si aplica |
| Rutas | `src/app/` | Pantallas Expo Router: `_layout.tsx` (arranque, proveedores `ToastProvider`/`DialogProvider`, ErrorBoundary), `index.tsx` (re-exporta `CanvasScreen`), `nota/[id].tsx` (167 l; compone hooks/componentes de `features/editor/screen` y las hojas `SearchSheet`/`ConnectSheet`), `boceto/[id].tsx` (re-exporta `SketchEditorScreen`). | Cualquier capa inferior |
| Pruebas | `tests/unit/` | `bun test` sobre 57 archivos (773 pruebas): dominio, presentación, layout, tokens, archivos, herramientas y DB con `bun:sqlite` + `tests/helpers/db.ts` (schema, FTS, integridad, mappers). Imports relativos `../../src/...`. | `src/` sin RN (más `bun:sqlite` y lecturas de `app.json`/fuentes en tests de config y contrato) |
**Reglas**
- `domain/` nunca importa React, React Native, Expo ni capas superiores; es lo único que debe poder ejecutarse en `bun test` sin mocks (los tests de DB prueban SQL y helpers puros con `bun:sqlite`).
- Las features no importan `src/app/`; un feature puede importar otro solo por su módulo público (hoy: `canvas/NoteNode → editor/spanStyle`, `editor/NativeMediaBlock → sketch/SketchPreview`, `canvas/screen/CanvasSheets → hojas de workspaces/search/outline/export/graph/tools`, `canvas/screen/NoteStatsSheet → features/tools/toolsPresentation`, `canvas/CanvasSketchPreview → application/attachments`).
- Rutas delgadas: `index.tsx` y `boceto/[id].tsx` solo re-exportan el componente de `features/*/screen/`; `nota/[id].tsx` (167 l) conserva la composición usando hooks/componentes de `features/editor/screen/` y hojas de search/graph. Si se extrae la composición, el destino es `features/editor/screen/NoteEditorScreen.tsx` y la ruta queda en una línea.
- `components/` no conoce dominio, infraestructura ni features; recibe props y tokens. Los diálogos propios viven aquí (`DialogProvider`/`useDialog` con `confirm`/`notice`); no usar `Alert.alert` del sistema. Los diálogos anidados se renderizan dentro de la `ModalSurface` activa (`dialogHost.ts` + `embedded`) para evitar dos `Modal` nativos simultáneos en iOS.
- **Deuda conocida:** varios hooks de pantalla, componentes y hojas consultan `infrastructure/` directamente en lugar de pasar siempre por `application/`: `canvas/screen/useCanvasSession` (`repository`, `export/packService`, `fileStore`), `useCanvasActions`/`useCanvasConnections`/`useCanvasGestures`/`useCanvasCamera` (`repository`, `fileStore`), `editor/screen/useNoteDocument`/`useNoteMedia`/`useNoteEditorHandlers` (`repository`, `fileStore`), `editor/screen/NoteInfoSheet` (`repository`), `editor/screen/ImageViewer`/`editor/NativeMediaBlock` (`fileStore`), `editor/WritingBar` (`repository`), `sketch/screen/useSketchDocument` (`repository`), y las hojas `SearchSheet`, `OutlineSheet`, `ExportSheet`, `ConnectSheet`, `ConnectionsSheet`, `WorkspaceSheet`. Al tocar esas zonas, mover el acceso a datos a `application/` o a callbacks pasados por la pantalla. `app/_layout.tsx` usa `repository`/`fileStore` para el bootstrap (aceptado como arranque).
- Escrituras SQLite: siempre por `withWriteTransaction`/`runWrite` (`db/database.ts`), nunca transacciones anidadas. Guardar primero, indexar después. `db/repository.ts` es la fachada pública; los consumidores no importan `db/repositories/*` salvo tests. `notes_fts_map` (v4) permite borrar FTS por `rowid`; `note_tags` (v3) indexa etiquetas para sugerencias y búsqueda.
## Convenciones
- **Nombres:** componentes y pantallas en `PascalCase.tsx`; hooks `useX.ts`; helpers puros en `camelCase.ts` (`*Presentation.ts`, `*Policy.ts`, `composition.ts`, `layout.ts`, `spatial.ts`, `arrange.ts`, `knowledge.ts`, `templates.ts`, `noteTools.ts`); adaptadores `*Service.ts`; rutas en minúsculas (`nota/[id].tsx`). Exports nombrados; `export default` solo en pantallas de ruta o en el componente que re-exporta la ruta. Identificadores y APIs en inglés; comentarios y textos de UI en español.
- **Puro vs React:** toda fórmula, parser, validación, proyección de estado o texto va en `domain/` o en un módulo `.ts` sin RN que pueda importar `bun test`; los `.tsx` solo renderizan e interactúan. Las features separan `*Presentation`/`*Policy` (datos derivados, paginación, etiquetas) de su `*.tsx` y de los hooks `screen/use*.ts`.
- **Tokens:** `const theme = useTheme(); const c = theme.colors;` y `theme.spacing`, `theme.radius`, `theme.touchTarget`, `theme.motion`, `theme.typography`, `theme.iconSizes`, `theme.iconStroke`, `theme.layout`. Nunca literales de color/tamaño en componentes; cualquier cambio de color se valida en `tests/unit/design-contrast.test.ts` (WCAG, claro y oscuro).
- **Aislamiento por workspace:** cada consulta del repositorio recibe `workspaceId` y filtra por `workspace_id`; enlaces, etiquetas, búsqueda, sugerencias, medios y exportación se limitan al espacio activo (`domain/knowledge.ts` excluye destinos ajenos/borrados/self; `remapNoteLinks`/`remapMediaReferences` al importar). Restaurar un paquete crea un espacio nuevo. El workspace es separación lógica, no cifrado.
- **Texto de UI (español, tú, sin voseo):** etiquetas cortas y descriptivas («Nueva nota», «Volver al lienzo», «Guardar», «Exportar contexto», «No se guardó»); sin eslóganes ni certeza atribuida a la IA; los errores dicen qué pasó y qué hacer sin culpar al usuario; el autosave no muestra confirmaciones redundantes y nunca anuncia «Guardado» antes de confirmar SQLite.
- **Accesibilidad:** objetivos táctiles 44 (`touchTarget`) / 48 en Android (`touchTargetAndroid`); `accessibilityLabel`/`role`/`state` y `accessibilityLiveRegion` para estado; anuncios iOS/Android con `hooks/useAnnounce`; alternativas visibles a arrastrar/pellizcar (mover con flechas, tocar destino, lista accesible, navegador de elementos del boceto); `Reduce Motion` con `useReducedMotion`; nada depende solo del color; hápticas opcionales (`design/haptics.ts`, degradación a no-op) y nunca única señal; no desactivar escalado de texto; foco visible y restaurado al cerrar modales.
## Estado del split y archivos grandes
Splits ya realizados (misma API pública mediante fachadas o re-exports):
| Antes | Estado actual |
|---|---|
| `src/app/index.tsx` (1676 l) | `src/app/index.tsx` (1 l) re-exporta `CanvasScreen` (`features/canvas/screen/CanvasScreen.tsx`, 253 l). Hooks: `useCanvasState`, `useCanvasCamera`, `useCanvasSession`, `useCanvasActions`, `useCanvasScene`, `useCanvasConnections`, `useCanvasGestures`. Componentes: `CanvasStage`, `CanvasTopBar`, `CanvasOverlaysHost`, `CanvasMenuSheet`, `CanvasSheets`, `NoteContextMenu`, `NoteStatsSheet`; `constants.ts`, `types.ts`; helper puro `arrange.ts`. |
| `src/app/boceto/[id].tsx` (1243 l) | `src/app/boceto/[id].tsx` (1 l) re-exporta `SketchEditorScreen` (`features/sketch/screen/SketchEditorScreen.tsx`, 575 l). Hooks: `useSketchDocument`, `useSketchGestures`, `useSketchViewport`, `useSketchInstruments`, `useSketchExport`, `useSketchBackGuard`. Componentes: `SketchStage`, `SketchHeader`, `SketchToolsBar`, `SketchPrecisionPanel` (regla, compás, medir, transportador), `SketchElementPanel` (selección + navegador accesible). Helpers: `liveInk.ts`, `sketchExport.ts`, `sketchScreenTypes.ts`, `sketchViewport.ts`; puros `sketchPresentation.ts` y `sketchTools.ts`. |
| `src/app/nota/[id].tsx` (1093 l) | `src/app/nota/[id].tsx` (167 l) compone hooks/componentes de `features/editor/screen/`: `useNoteDocument`, `useNoteMedia`, `useEditorUiState`, `useEditorKeyboard`, `useWritingTrigger`, `useNoteEditorHandlers`; `EditorHeader`, `EditorBanners`, `EditorLoading`, `NoteEditorBody`, `EditorFooterBar`, `NoteMenuSheet`, `NoteInfoSheet`, `NoteOutlineSheet`, `ImageViewer`. Helpers en `features/editor/`: `anchorRecovery.ts`, `editorFlow.ts`, `markdownCache.ts`, `commands.ts`, `liveMarkdown.ts`, `sourceRanges.ts`, `spanStyle.ts`, `documentPresentation.ts`, `toolbarPolicy.ts`, `draftPolicy.ts`, `mediaInteraction.ts`; `screen/noteTools.ts` y `screen/sheetTransition.ts`. |
| `src/infrastructure/db/repository.ts` (1317 l) | `repository.ts` (74 l) es fachada que re-exporta `db/repositories/*`: `internal.ts` (filas, mappers), `settings.ts`, `workspaces.ts` (+ cámara), `graph.ts` (`loadWorkspaceGraph`), `notes.ts` (notas, placements, `countNotes`), `search.ts` (`searchNotes`, `listWritingCandidates`, `listTagCandidates`), `edges.ts`, `suggestions.ts`, `attachments.ts`, `sketches.ts`, `restore.ts` (`restorePackData`). Todos usan `withWriteTransaction`/`runWrite` desde `../database`. |
| `domain/knowledge.ts` | Enlaces internos y aristas derivadas (`noteLinks`, `noteLink`, `remapNoteLinks`, `canvasEdges`) + utilidades puras conectadas a UI: `noteStats`, `buildTagIndex`, `extractBacklinks`, `findDuplicates`, `outlineFromBody`. |
| `domain/templates.ts` | Catálogo de 8 plantillas (`NOTE_TEMPLATES`: idea, reunión, diario, tarea, lectura, pregunta, proyecto, decisión), `templateBody`, `insertTemplate`; se insertan desde `NoteMenuSheet` y crean nota desde `ToolsSheet`. |
| `infrastructure/files/filePolicy.ts` | Reglas puras de nombres, rutas relativas, MIME/extensiones, tamaños y espacio disponible; `fileStore.ts` usa la política para operaciones de disco. |
| `components/` | Kit de diálogos/menús (`Dialog.tsx`, `ConfirmDialog.tsx`, `CenteredModal.tsx`, `ModalSurface.tsx`, `dialogHost.ts`, `Sheet.tsx`, `ActionMenu.tsx`, `ModalHeader.tsx`, `Toast.tsx`, `TextField.tsx`) y kit compartido (`Checkbox.tsx`, `RadioRow.tsx`, `ChoiceChip.tsx`, `SectionLabel.tsx`, `StatTile.tsx`, `FloatingPanel.tsx`, `BusyOverlay.tsx`, `buttons.tsx`, `Icon.tsx`, `ErrorBoundary.tsx`, `interaction.ts`). |
| `features/tools/` | Nuevo centro de herramientas: `ToolsSheet.tsx` (Resumen, Etiquetas, Plantillas, Duplicados, Más conectadas) y `toolsPresentation.ts` (helpers puros y formato es-ES). |
| `hooks/` | `useHardwareBack.ts` y `useAnnounce.ts` (`useAnnounce`, `useAnnounceChange`). |

Archivos todavía grandes (candidatos a nueva ronda cuando crezcan):
| Archivo | Líneas | Nota |
|---|---:|---|
| `src/domain/contextPack.ts` | 863 | Construcción, humanización y validación/importación mezcladas; destino `domain/context-pack/` con fachada. |
| `src/features/canvas/layout.ts` | 741 | Cámara, nodos, conectores y enrutado; destino `canvas/geometry/*` con fachada. |
| `src/features/sketch/screen/useSketchGestures.ts` | 728 | Pan/zoom/tinta/borrador/medición; extraer por gesto si crece. |
| `src/domain/markdown.ts` | 692 | Parser seguro y formato; dividir por parser inline/bloque si crece. |
| `src/features/canvas/EdgesLayer.tsx` | 684 | Capa SVG + Reanimated de conectores; extraer subcomponentes si crece. |
| `src/domain/geometry.ts` | 676 | Geometría de instrumentos; estable, dividir por tema si crece. |
| `src/features/canvas/screen/useCanvasActions.ts` | 671 | Acciones de lienzo; extraer duplicado/cuadrícula/exportación si crece. |
| `src/features/editor/screen/useNoteDocument.ts` | 641 | Autosave, historial y guardado de salida; extraer sub-hooks si crece. |
| `src/features/canvas/spatial.ts` | 623 | Índice espacial, zoom semántico y rutas; dividir por responsabilidad si crece. |
| `src/features/export/ExportSheet.tsx` | 612 | Selección y vista previa de exportación; extraer lista/selección si crece. |
| `src/features/sketch/screen/SketchEditorScreen.tsx` | 575 | Composición del editor; extraer paneles si crece. |
| `src/features/editor/screen/useNoteMedia.ts` | 523 | Adjuntos, medios y retirada/purga. |
**Reglas para nuevos splits:** un archivo objetivo a la vez; mover código sin cambiar comportamiento ni firmas; conservar cada export actual mediante fachada/re-export (no romper imports de tests ni consumidores); extraer primero helpers puros con pruebas, luego hooks, luego JSX; mantener typecheck, lint y `npm test` en verde en cada paso; sin dependencias nuevas; no mezclar cambios de diseño con el split.
## ¿Dónde pongo el código nuevo?
| Necesidad | Ubicación |
|---|---|
| Regla, parser, cálculo, texto, grafo, conocimiento, plantilla, geometría, token, Context Pack | `src/domain/<tema>.ts` (TS puro, sin RN) |
| Caso de uso que combina BD + archivos + dominio | `src/application/<tema>.ts` |
| Migración, tabla, consulta SQL, transacción | `src/infrastructure/db/schema.ts` / `database.ts` / submódulo en `db/repositories/` re-exportado desde `db/repository.ts` |
| Archivo local, ruta de adjunto/sketch, política de nombres | `src/infrastructure/files/fileStore.ts` / `filePolicy.ts` |
| ZIP, exportar, compartir, importar paquete | `src/infrastructure/export/` |
| Color, espaciado, tipografía, movimiento, háptica | `src/design/tokens.ts` (+ `theme.ts` / `haptics.ts`; añadir contraste a `design-contrast.test.ts`) |
| Primitiva UI reutilizable y accesible | `src/components/` (kit compartido; tokens; 44/48) |
| Confirmaciones/avisos propios | `useDialog()` (`confirm`/`notice`) y `Toast`; no `Alert.alert`; desde una hoja, diálogo anidado automático |
| Anuncio accesible iOS/Android | `useAnnounce()` / `useAnnounceChange()` (`src/hooks/useAnnounce.ts`) |
| UI o lógica de una capacidad concreta | `src/features/<cap>/`; lógica pura en `*Presentation.ts`/`*Policy.ts`, hooks en `use*.ts` (de pantalla en `screen/`) |
| Centro de herramientas del espacio | `src/features/tools/` (`ToolsSheet.tsx`, `toolsPresentation.ts`) |
| Hook compartido entre features | `src/hooks/` |
| Pantalla o composición de ruta | `src/app/...` delgada (re-export) + `features/<cap>/screen/` |
| Prueba unitaria de lógica pura | `tests/unit/<área>.test.ts` (`bun test`); benchmark en `tests/benchmarks/` |
| Nota operativa de plataforma/QA/arquitectura | `docs/` |
| Script de orquestación de agentes (no app) | `docs/workflows/*.js` |
