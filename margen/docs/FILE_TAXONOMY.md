# Taxonomía de archivos — Margen
Estado: 2026-12-16. Una línea por archivo con propósito y exportaciones clave. El árbol cambia con trabajo concurrente: si aparece un archivo nuevo en `src/`, pertenece a la capa de su carpeta y sigue `docs/ARCHITECTURE.md`.
## Rutas (`src/app/`)
- `_layout.tsx` — Stack raíz sin tabs; arranque idempotente (BD, directorios, espacio por defecto), splash, tema, `ErrorBoundary` de Expo Router; `default RootLayout`, `ErrorBoundary`.
- `index.tsx` — (1676 l, god) Lienzo espacial: cámara/gestos, nodos, conectores, selección, menús contextuales, sugerencias, importación y hojas; `default CanvasScreen`.
- `nota/[id].tsx` — (1093 l, god) Editor de nota: autosave, undo/redo, Markdown en vivo/fuente/vista previa, medios, adjuntos, etiquetas; `default NoteEditorScreen`.
- `boceto/[id].tsx` — (1243 l, god) Editor de sketch: tinta, regla/compás, edición numérica de geometría, undo/redo, export PNG/SVG; `default SketchEditorScreen`.
## Hooks (`src/hooks/`)
- `useHardwareBack.ts` — `useHardwareBack(handler, enabled)`: botón/gesto atrás solo en Android, consciente de foco; `HardwareBackHandler`.
## Aplicación (`src/application/`)
- `attachments.ts` — Casos de uso de adjuntos y bocetos (archivo + BD): `addPickedAttachment`, `removeAttachment`, `createSketchForNote`, `loadSketchForEdit`, `persistSketch`, `sketchSourceJson`, `defaultSketchName`, `MAX_ATTACHMENT_BYTES`, `SKETCH_MIME`, `PickedFile`.
## Dominio (`src/domain/`) — TS puro, sin React/RN/Expo
- `types.ts` — Entidades e invariantes: `Workspace`, `Note`, `Placement`/`NoteWithPlacement`, `CameraState`, `Edge`/`EDGE_TYPE_VALUES`, `Suggestion`, `Attachment`, `SketchMeta`, `Stroke`, `GeometryElement`, `SketchDocument`.
- `ids.ts` — `newId(prefix)` con identificadores estables.
- `text.ts` — `normalizeText`, `stripMarkdownInline`, `deriveSummary`, `deriveTitle`, `truncate`, `estimateTokens`, `formatBytes`, `formatDateTime`, `NoteSummary`.
- `markdown.ts` — Parser seguro y formato: `parseMarkdown`, `parseInline`, `inlineTokens`, `applyMarkdownFormat`, `applyLinkFormat`, `toggleLinePrefix`, `isSafeHttpUrl`, `MarkdownBlock`, `InlineSpan`.
- `knowledge.ts` — Enlaces internos entre notas y aristas derivadas: `noteLinks`, `noteLink`, `remapNoteLinks`, `canvasEdges`, `CanvasEdge`.
- `graph.ts` — Tipos de relación y deduplicación: `EDGE_TYPE_INFO`, `EDGE_TYPE_ORDER`, `canonicalEdgeEndpoints`, `edgeDedupKey`, `createEdge`, `edgesForNote`, `connectionCounts`, `describeEdge`, `isEdgeType`.
- `suggestions.ts` — Motor local determinista: `SUGGESTION_ENGINE`, `MAX_SUGGESTIONS`, `extractTerms`, `scoreTerms`, `generateSuggestions`, `buildSuggestionReason`, `draftToSuggestion`.
- `mediaTokens.ts` — Tokens `adjunto://` en el cuerpo: `MEDIA_TOKEN_LINE_RE`, `parseMediaToken`, `mediaToken`, `findMediaRanges`, `insertMediaTokenAt`, `removeAttachmentToken`, `updateMediaTokenWidth`, `appendMissingAttachmentTokens`, `remapMediaReferences`, `stripMediaTokens`, `restoreLegacyMediaLinks`.
- `documentOperations.ts` — Undo/redo por deltas: `DocumentOperationHistory`, `documentChange`, `applyDocumentChange`, `DocumentChange`, `DocumentSelection`.
- `documentHistory.ts` — Estado de adjuntos en el documento: `nextAttachmentDocumentState`, `pendingAttachmentTokens`.
- `geometry.ts` — (676 l) Geometría pura: `Point`/`Bounds`, segmentos/círculos/arcos, validación y `sanitizeElement`, hit-test, snapping de ángulo/cuadrícula, `RulerGuide`, `CompassGuide`, `elementPath`, `elementBounds`.
- `sketch.ts` — Modelo y render del sketch: `createEmptySketch`, `createStroke`, `validateSketchDocument`, `buildStrokePath`, `eraseAt`, `sketchBounds`, `sketchToSvg`, `sketchSummary`, `decodeStoredSketch`, `SKETCH_FORMAT_VERSION`.
- `sketchRevision.ts` — `commitSketchRevision`: incremento atómico de revisión del boceto.
- `contextPack.ts` — (845 l) Context Pack v1: constantes/errores, `buildContextPack`, `humanizeMediaTokens`, `preflightContextPack`, `createPackFileCollector`, `validateContextPack`, `isSafePackPath`, `PackManifest`, `PACK_LIMITS`, `CONTEXT_PACK_SCHEMA`.
- `sha256.ts` — SHA-256 puro: `utf8Encode`, `sha256Bytes`, `bytesToHex`, `sha256Hex`.
## Infraestructura (`src/infrastructure/`)
- `db/database.ts` — Apertura única, migraciones `user_version`, conexión de escritura serializada (`withWriteTransaction`, `runWrite`), FTS y etiquetas (`replaceNoteFts`, `replaceNoteTags`, `getDb`, `initDatabase`, `isFtsAvailable`, `hasFtsTable`, `isNoteTagsReady`).
- `db/schema.ts` — Esquema SQLite: `SCHEMA_VERSION` (3), `SCHEMA_V1_SQL`, `SCHEMA_V2_SQL`, `SCHEMA_V3_SQL`, `FTS_SQL`, `tagRowsForBody`.
- `db/repository.ts` — (1317 l, god) Repositorio SQLite: settings, workspaces/cámara, notas/placements, búsqueda, edges, sugerencias, adjuntos, sketches/geometría, `restorePackData`.
- `files/fileStore.ts` — Archivos privados (`expo-file-system`): `ensureAppDirs`, `relativeToUri`, read/write/delete bytes/text, `copyPickedFile`, `availableDiskSpace`, `attachmentRelativePath`, `sketchSourceRelativePath`, `writeCacheExportFile`.
- `export/zipService.ts` — ZIP acotado con `fflate`: `zipPackFiles`, `unzipPackBytes`, `MAX_PACK_ZIP_BYTES`, `MAX_PACK_COMPRESSION_RATIO`.
- `export/packService.ts` — Orquestación export/import: `buildExport`, `gatherPackNotes`, `shareContextPackZip`, `shareMarkdown`, `copyMarkdownToClipboard`, `importContextPack`, `sketchPreviewSvg`, `ExportRequest`, `ExportResult`, `ImportResult`.
## Diseño (`src/design/`)
- `tokens.ts` — Fuente única visual derivada de `DESIGN.md`: `ColorTokens`, `lightColors`, `darkColors`, `spacing`, `radius`, `touchTarget` (44), `touchTargetAndroid` (48), `controlPressedOpacity`, `motion`, `iconSizes`, `iconStroke`, `typography`, `layout`, `nodeMetrics`.
- `theme.ts` — `Theme`, `buildTheme`, `useTheme` (claro/oscuro según sistema); re-exporta tokens.
- `haptics.ts` — Hápticas seguras con degradación a no-op: `selection`, `impactLight`, `impactMedium`, `success`, `warning`, `error`, `setHapticsEnabled`, `hapticsEnabled`.
## Componentes (`src/components/`)
- `Icon.tsx` — `Icon`, `IconName`: iconos SVG de trazo 1.7.
- `buttons.tsx` — `IconButton`, `Button` (variantes primary/secondary), `RowAction`.
- `Sheet.tsx` — Hoja inferior accesible (título, scroll, footer, testID).
- `CenteredModal.tsx` — Diálogo modal centrado accesible.
- `ModalSurface.tsx` — Superficie modal animada compartida (sheet/dialog, Reanimated, Reduce Motion, `dismissible`, `onHidden`).
- `Dialog.tsx` — `DialogProvider`, `useDialog` (confirm/notice); re-exporta `ConfirmDialog`.
- `ConfirmDialog.tsx` — `ConfirmDialog`, `ConfirmDialogProps`: confirmación/aviso controlado con carga y error en línea.
- `ActionMenu.tsx` — `ActionMenu`, `ActionMenuItem`: hoja de acciones con filas grandes y divisores finos.
- `Toast.tsx` — `ToastProvider`, `useToast`, `ToastOptions`: avisos discretos no bloqueantes.
- `TextField.tsx` — Campo de texto con `label`, `helper` y `error` accesibles.
- `ErrorBoundary.tsx` — `ErrorBoundary`, `ErrorRecoverySurface`: recuperación de render y reintento seguro sin borrar datos.
## Features (`src/features/`)
### canvas
- `NoteNode.tsx` — `NoteNode` memoizado: hoja editorial (composición, zoom semántico, gestos, selección, altura medida).
- `EdgesLayer.tsx` — Capa SVG + Reanimated de conectores confirmados/sugeridos, flechas, etiquetas y arrastre.
- `CanvasOverlays.tsx` — `AnchoredPopover`, `PopoverRow`, `ConnectionHandle`, `HintChip`.
- `RelationPopover.tsx` — `RelationPopover`, `RelationPopoverState`: control contextual de tipo/dirección/quitar.
- `CanvasSketchPreview.tsx` — Miniatura SVG memoizada del sketch en el nodo; carga vía `application/attachments`.
- `composition.ts` — `NoteCompositionKind`, `NoteRenderLevel`, `canvasText`, `composeNote`, `NoteComposition`.
- `layout.ts` — (689 l) `Rect`/`Point`, zoom y cámara (`clampZoom`, `computeFitCamera`, `findFreeSpot`, `cameraCenteredOnNote`), nodos (`estimateNodeHeight`, `rectForNote`), conectores (`naturalGeometry`, `edgePathD`, flechas, `roundedPolylinePath`, `routeEdge`).
- `spatial.ts` — (557 l) Índice espacial y zoom semántico: `detailLevel`, `stableDetailLevel`, `indexNotes`, `queryNotes`, `groupNotes`, `groupConnections`, `allocateConnectorPorts`, `buildCanvasRoutes`, `RouteCache`, `hitCanvasRoutes`.
- `cameraMatrix.ts` — `useCameraMatrix`: matriz de cámara con shared values de Reanimated.
- `popover.ts` — `placePopover`, `PopoverRect`, `PopoverMargins`.
### editor
- `InlineMarkdownEditor.tsx` — Editor nativo con formato en vivo; `InlineMarkdownEditor`, `InlineEditorHandle`.
- `EditorToolbar.tsx` — `EditorToolbar`: fila contextual única para formato y medios.
- `WritingBar.tsx` — `WritingBar`: sugerencias `/`, `@`, `#` en una fila desplazable.
- `MarkdownPreview.tsx` — `MarkdownPreview`, `OpenLink`: lectura segura sin HTML/scripts, tareas y medios.
- `NativeMediaBlock.tsx` — `NativeMediaBlock`: imagen/boceto/archivo en el flujo con selección y redimensión.
- `liveMarkdown.ts` — `LiveSpan`, `liveMarkdown`, `continueList`: estilos en vivo sin perder la fuente.
- `commands.ts` — Comandos `/` en español: `commands`, `writingTrigger`, `runCommand`, `writingChoices`, `filterChoices`, `summarize`, `Trigger`, `Choice`, `Candidate`.
- `sourceRanges.ts` — `markdownRanges`, `replaceSourceRange`, `rangeFromAnchors`, `paragraphInsertion`, `shouldStartUndoGroup`.
- `spanStyle.ts` — `spanStyle(span, theme)` → `TextStyle`.
- `documentPresentation.ts` — `headingMetrics`, `documentBlockGap`.
- `toolbarPolicy.ts` — `editorToolbarMode`, `EditorToolbarMode`.
- `draftPolicy.ts` — `shouldDiscardDraft`.
- `mediaInteraction.ts` — `resizeMediaScale`, `moveMediaBlock`, `MediaMoveDirection`.
### sketch
- `SketchPreview.tsx` — `SketchPreview`: miniatura vectorial fiel de tinta + geometría.
- `SketchToolStrip.tsx` — `SketchToolStrip`: instrumentos (lápiz, borrador, regla, compás, selección, mano) y zoom.
- `sketchPresentation.ts` — `SketchTool`, `SketchAuxTool`, `SketchInstrument`, órdenes y metadatos, `sketchScaleLabel`, `fitSketchViewport`, `zoomSketchViewport`, `MIN_SKETCH_SCALE`, `MAX_SKETCH_SCALE`.
- `sketchTools.ts` — Medidas y snapping: `measureBetween`, `measureSegment`, `measureAngle`, `gridLines`, `snapDrawingPoint`, `formatMeasurement`, `formatAngle`.
### graph / search / outline / export / workspaces
- `graph/ConnectSheet.tsx` — Búsqueda de nota destino para conectar.
- `graph/ConnectionsSheet.tsx` — Lista de conexiones con tipo, dirección y acciones (quitar/invertir).
- `search/SearchSheet.tsx` — Búsqueda paginada FTS/LIKE estable mientras se teclea; `SearchSheetProps`.
- `search/searchPresentation.ts` — `appendUniqueResults`, `searchRequestIsCurrent`, `applySearchPage`, `applySearchFailure`, `emptySearchResults`, `searchExcerpt`, `formatSearchResultCount`.
- `outline/OutlineSheet.tsx` — `OutlineSheet`: lista accesible paginada de notas y conexiones con selección.
- `outline/outlinePresentation.ts` — `buildOutlineEntries`, `buildTitleMap`, `sortNotesByTitle`, `nextPagedCount`, `formatConnectionCount`, `noteRowAccessibilityLabel`.
- `export/ExportSheet.tsx` — Alcance, vista previa, progreso y confirmación de exportación (ZIP/Markdown/copiar).
- `workspaces/WorkspaceSheet.tsx` — Crear, cambiar, renombrar y eliminar espacios.
## Pruebas (`tests/`)
### `tests/unit/` (`bun test tests/unit`)
- `canvas-layout.test.ts` — Cámara, rectángulos de nodo, flechas y enrutado.
- `canvas-performance.test.ts` — Presupuestos de rutas, caché y renderizado progresivo.
- `contextPack.test.ts` — Construcción, manifiesto, validación, seguridad de rutas y límites del paquete.
- `design-contrast.test.ts` — Contraste WCAG y tokens de ambos temas (incluye `app.json` si aplica).
- `document-history.test.ts` / `extra-history-attachments.test.ts` — Estados `pending/active/detached` y tokens pendientes.
- `document-media.test.ts` / `extra-media-tokens.test.ts` — Parseo y transformación de tokens de medios, cercas y CRLF.
- `document-operations.test.ts` / `extra-history-changes.test.ts` / `extra-history-session.test.ts` — Deltas, validación y sesión de `DocumentOperationHistory`.
- `document-presentation.test.ts` — Métricas de encabezados y separación de bloques.
- `draft-policy.test.ts` / `extra-draft-policy.test.ts` — Descarte seguro de borradores vacíos.
- `editor-toolbar.test.ts` / `extra-draft-toolbar.test.ts` — Precedencia de modos de la barra contextual.
- `markdown-ranges.test.ts` / `extra-ranges-source.test.ts` — Rangos visuales sin pérdida, reemplazo y offsets UTF-16.
- `media-interaction.test.ts` — Redimensión y movimiento de medios.
- `outline-presentation.test.ts` — Entradas, orden y paginación de la lista accesible.
- `geometry-sketch.test.ts` — Geometría de instrumentos, regla/compás, snapping, trazos y SVG.
- `graph-suggestions.test.ts` — Canonicalización/deduplicación de aristas y sugerencias locales.
- `instrument-gestures.test.ts` — Manijas y gestos de regla/compás.
- `recovery-config.test.ts` — Salvaguardas de `app.json` (permisos, backup, orientación, splash).
- `recovery-haptics.test.ts` — API háptica segura y no-op sin módulo nativo.
- `recovery-shell.test.ts` — `ErrorBoundary`/recuperación y arranque del layout raíz.
- `redesign.test.ts` — Composición editorial, conectores arquitectónicos y popovers.
- `search-presentation.test.ts` — Resultados estables, paginación e invalidación de consultas.
- `sha256.test.ts` — SHA-256 y UTF-8 frente a vectores conocidos.
- `sketch-presentation.test.ts` — Herramientas, escala y viewport del sketch.
- `sketch-revision.test.ts` — Revisión atómica de bocetos.
- `spatial-canvas.test.ts` — Índice espacial, agrupación overview, puertos y hit-test de rutas.
- `text-markdown.test.ts` — Texto normalizado/títulos y parser Markdown seguro.
- `writing.test.ts` — Formato en vivo, comandos `/`, referencias y sugerencias de escritura.
### `tests/benchmarks/`
- `spatial.ts` — Escenarios/corpus sintéticos para medir rutas e índice espacial (no es test unitario).
