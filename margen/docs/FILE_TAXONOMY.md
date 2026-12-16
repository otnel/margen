# Taxonomía de archivos — Margen
Estado: 2026-12-16 (final, sincronizado tras la ola de identidad, movimiento y conectores). Inventario completo: **163 archivos en `src/`**, **68 en `tests/`** (66 unitarios + 2 de soporte) y **36 en `docs/`** (15 documentos + 5 de investigación + 16 scripts de orquestación). Una línea por archivo con propósito y exportaciones clave. Si aparece un archivo nuevo en `src/`, pertenece a la capa de su carpeta y sigue `docs/ARCHITECTURE.md`.

## Rutas (`src/app/`) — 4
- `src/app/_layout.tsx` — Stack raíz sin tabs; arranque idempotente (BD, directorios, espacio por defecto), splash en `finally`, tema, `ToastProvider`/`DialogProvider`; `RootLayout` (default), `ErrorBoundary`.
- `src/app/index.tsx` — Re-exporta `features/canvas/screen/CanvasScreen` (`export { default }`).
- `src/app/nota/[id].tsx` — 167 l; composición de la pantalla de nota con hooks/componentes de `features/editor/screen` y hojas `SearchSheet`/`ConnectSheet`; `default NoteEditorScreen`.
- `src/app/boceto/[id].tsx` — Re-exporta `features/sketch/screen/SketchEditorScreen` (`export { default }`).

## Hooks (`src/hooks/`) — 2
- `src/hooks/useAnnounce.ts` — Anuncios accesibles iOS/Android con deduplicación temporal; `useAnnounce`, `useAnnounceChange`.
- `src/hooks/useHardwareBack.ts` — Botón/gesto atrás solo en Android, consciente de foco y `enabled`; `HardwareBackHandler`, `useHardwareBack`.

## Aplicación (`src/application/`) — 1
- `src/application/attachments.ts` — Casos de uso de adjuntos y bocetos (archivo + BD); `addPickedAttachment`, `removeAttachment`, `createSketchForNote`, `loadSketchForEdit`, `persistSketch`, `sketchSourceJson`, `defaultSketchName`, `MAX_ATTACHMENT_BYTES`, `SKETCH_MIME`, `PickedFile`.

## Dominio (`src/domain/`) — 16 (TS puro, sin React/RN/Expo)
- `src/domain/types.ts` — Entidades e invariantes: `Workspace`, `Note`, `Placement`/`NoteWithPlacement`, `CameraState`, `Edge`/`EdgeType`/`EDGE_TYPE_VALUES`, `Suggestion`, `Attachment`, `SketchMeta`, `Stroke`, `GeometryElement` (segmento/círculo/arco), `SketchDocument`.
- `src/domain/ids.ts` — `newId(prefix)` con identificadores estables.
- `src/domain/text.ts` — `normalizeText`, `stripMarkdownInline`, `deriveSummary`, `deriveTitle`, `truncate`, `estimateTokens`, `formatBytes`, `formatDateTime`, `NoteSummary`.
- `src/domain/markdown.ts` — Parser seguro y formato: `parseMarkdown`, `parseInline`, `inlineTokens`, `applyMarkdownFormat`, `applyLinkFormat`, `toggleLinePrefix`, `isSafeHttpUrl`, `MarkdownBlock`, `InlineSpan`, `MarkdownFormatAction`, `FormatResult`.
- `src/domain/knowledge.ts` — Enlaces internos y conocimiento: `noteLinks`, `noteLink`, `remapNoteLinks`, `canvasEdges`, `noteStats`, `buildTagIndex`, `extractBacklinks`, `findDuplicates`, `outlineFromBody`; tipos `CanvasEdge`, `NoteStats`, `TagIndexEntry`, `Backlink`, `DuplicatePair`, `OutlineHeading`.
- `src/domain/graph.ts` — Relaciones y deduplicación: `EDGE_TYPE_INFO`, `EDGE_TYPE_ORDER`, `canonicalEdgeEndpoints`, `edgeDedupKey`, `createEdge`, `edgeLinks`, `otherEnd`, `isConnected`, `edgesForNote`, `connectionCounts`, `describeEdge`, `isEdgeType`.
- `src/domain/suggestions.ts` — Motor local determinista: `SUGGESTION_ENGINE`, `MAX_SUGGESTIONS`, `extractTerms`, `scoreTerms`, `generateSuggestions`, `buildSuggestionReason`, `draftToSuggestion`.
- `src/domain/mediaTokens.ts` — Tokens `adjunto://`: `MEDIA_TOKEN_LINE_RE`, `parseMediaToken`, `mediaToken`, `findMediaRanges`, `referencedAttachmentIds`, `insertMediaTokenAt`, `removeAttachmentToken`, `updateMediaTokenWidth`, `appendMissingAttachmentTokens`, `remapMediaReferences`, `stripMediaTokens`, `restoreLegacyMediaLinks`, `scanDocumentLines`, `visitDocumentLines`.
- `src/domain/documentOperations.ts` — Undo/redo por deltas: `DocumentOperationHistory`, `documentChange`, `applyDocumentChange`, `DocumentChange`, `DocumentSelection`.
- `src/domain/documentHistory.ts` — Estado de adjuntos en el documento: `nextAttachmentDocumentState`, `pendingAttachmentTokens`.
- `src/domain/geometry.ts` — Geometría pura (676 l): `Point`/`Bounds`, segmentos/círculos/arcos, validación y `sanitizeElement`, hit-test, snapping de punto/ángulo/cuadrícula, `RulerGuide`, `CompassGuide`, `elementPath`, `elementBounds`, `moveElement`, `duplicateElement`, `elementLabel`.
- `src/domain/sketch.ts` — Modelo, validación y SVG del boceto: `createEmptySketch`, `createStroke`, `validateSketchDocument`, `buildStrokePath`, `eraseAt`, `sketchBounds`, `sketchToSvg`, `sketchSummary`, `decodeStoredSketch`, `SKETCH_FORMAT_VERSION`.
- `src/domain/sketchRevision.ts` — `commitSketchRevision`: incremento atómico de revisión del boceto con almacenamiento inyectado.
- `src/domain/templates.ts` — 8 plantillas de nota (`NOTE_TEMPLATES`: idea, reunión, diario, tarea, lectura, pregunta, proyecto, decisión), `templateBody`, `insertTemplate` (inserción en selección respetando saltos).
- `src/domain/contextPack.ts` — Context Pack v1 (863 l): constantes/errores, `buildContextPack`, `humanizeMediaTokens`, `preflightContextPack`, `preflightPackSize`, `createPackFileCollector`, `validateContextPack`, `isSafePackPath`, `PackManifest`, `PACK_LIMITS`, `CONTEXT_PACK_SCHEMA`, `PackAbortError`.
- `src/domain/sha256.ts` — SHA-256 puro: `utf8Encode`, `sha256Bytes`, `bytesToHex`, `sha256Hex`.

## Diseño (`src/design/`) — 4
- `src/design/tokens.ts` — Fuente única visual derivada de `DESIGN.md`: `ColorTokens`, `lightColors`, `darkColors`, `spacing`, `radius`, `touchTarget` (44), `touchTargetAndroid` (48), `controlPressedOpacity`, `motion`, `motionCurves`, `motionDurations`, `springs`, `reducedMotionDuration` (1 ms), `iconSizes`, `iconStroke`, `typography`, `layout`, `nodeMetrics`; tipos de movimiento `MotionCurve`, `MotionCurveName`, `MotionTimingKind`, `SpringKind`, `SpringSize`.
- `src/design/theme.ts` — `Theme`, `buildTheme`, `useTheme` (claro/oscuro según sistema); re-exporta tokens.
- `src/design/haptics.ts` — Hápticas seguras: `selection`, `impactLight`, `impactMedium`, `success`, `warning`, `error`, `setHapticsEnabled`, `hapticsEnabled`. iOS con generadores UIKit; Android con `performAndroidHapticsAsync` + `AndroidHaptics` (`Segment_Tick`, `Clock_Tick`, `Context_Click`, `Confirm`, `Reject`) y caída a generadores clásicos; no-op ante error o módulo ausente.
- `src/design/motion.ts` — Helpers worklet-safe de movimiento M3 sobre Reanimated 4 con Reduce Motion → 1 ms lineal: `timingConfig`, `timingConfigFor`, `springConfig`, `motionTiming`, `motionSpring`; re-exporta tipos `MotionCurve`, `MotionTimingKind`, `SpringKind`, `SpringSize`, `MotionTimingOptions`, `MotionSpringOptions`.

## Componentes (`src/components/`) — 21
- `src/components/Dialog.tsx` — `DialogProvider`, `useDialog` (`confirm`/`notice`); diálogo raíz que se incrusta en la `ModalSurface` anfitriona si existe; re-exporta `ConfirmDialog`.
- `src/components/ConfirmDialog.tsx` — `ConfirmDialog`, `ConfirmDialogProps`: confirmación/aviso controlado con carga y error en línea.
- `src/components/CenteredModal.tsx` — `CenteredModal`: diálogo modal centrado accesible sobre `ModalSurface`.
- `src/components/ModalSurface.tsx` — Superficie modal animada compartida (sheet/dialog, Reanimated, Reduce Motion, `dismissible`, `onHidden`, `embedded`, `hostsDialogs`, foco restaurable); `ModalVariant`, `ModalSurfaceProps`, `ModalSurface`.
- `src/components/dialogHost.ts` — Registro de superficies modales activas y contexto del diálogo anfitrión; `createSurfaceId`, `registerSurface`, `unregisterSurface`, `subscribeSurfaces`, `useHasActiveSurface`, `useIsTopSurface`, `DialogHostContext`, `useDialogHost`.
- `src/components/Sheet.tsx` — `Sheet`: hoja inferior accesible con título, scroll, footer, gesto de arrastre y `onHidden`.
- `src/components/ActionMenu.tsx` — `ActionMenu`, `ActionMenuItem`, `ActionMenuProps`: hoja de acciones con filas grandes y divisores finos.
- `src/components/ModalHeader.tsx` — `ModalHeader`, `ModalHeaderProps`: cabecera compartida por hojas y diálogos.
- `src/components/Toast.tsx` — `ToastProvider`, `useToast`, `ToastOptions`: avisos discretos no bloqueantes con acción opcional (WCAG 2.2.1).
- `src/components/TextField.tsx` — `TextField`: campo de texto con `label`, `helper` y `error` accesibles.
- `src/components/Checkbox.tsx` — `Checkbox`, `CheckboxProps`: casilla 22×22 con caja táctil 44/48 y semántica propia.
- `src/components/RadioRow.tsx` — `RadioRow`, `RadioRowProps`: fila de opción única con punto de radio y descripción opcional.
- `src/components/ChoiceChip.tsx` — `ChoiceChip`, `ChoiceChipProps`: chip de elección 44/48 con check y estado accesible.
- `src/components/SectionLabel.tsx` — `SectionLabel`, `SectionLabelProps`: rótulo de sección en mayúsculas pequeñas con encabezado semántico.
- `src/components/StatTile.tsx` — `StatTile`, `StatTileProps`: tile editorial de estadística (etiqueta, valor, pista).
- `src/components/FloatingPanel.tsx` — `FloatingPanel`, `FloatingPanelProps`: tarjeta flotante del lienzo con borde fino, radio de tarjeta y safe areas.
- `src/components/BusyOverlay.tsx` — `BusyOverlay`, `BusyOverlayProps`: velo de trabajo en curso con semántica `progressbar` y anuncio.
- `src/components/buttons.tsx` — `IconButton` (variantes incl. `canvas`), `Button` (primary/secondary/ghost/danger/…), `RowAction` (fila con icono, descripción, destructivo, `hideDivider`).
- `src/components/Icon.tsx` — `Icon`, `IconName` (~60 iconos SVG de trazo 1.7, incluidos `measure`, `protractor`, `grid`, `template`, `duplicate`, `backlink`, `stats`, `zoom-reset`, `align`, `select-all`, `settings`, `calendar`).
- `src/components/ErrorBoundary.tsx` — `ErrorBoundary`, `ErrorRecoverySurface`, `ErrorBoundaryProps`, `ErrorRecoverySurfaceProps`, `ErrorBoundaryFallbackProps`: recuperación de render y reintento sin borrar datos.
- `src/components/interaction.ts` — `useFocusRing`, `focusRingStyle`, `withAlpha`: foco visible y alfa segura en componentes.

## Features (`src/features/`) — 97
### canvas — 29 (`src/features/canvas/`)
- `src/features/canvas/NoteNode.tsx` — 420 l; `NoteNode` memoizado: hoja editorial (composición, zoom semántico, gestos, selección, altura medida, `lensState` de énfasis, naturaleza `?`/cita/lista); usa `editor/spanStyle`.
- `src/features/canvas/EdgesLayer.tsx` — 799 l; capa SVG + Reanimated de conectores confirmados/sugeridos: lotes por color/grosor/opacidad, puntos sólidos (`dotPathD`), marcadores (flecha abierta de 10.5 × 4.8 u, barra de contradicción), píldora de tipo, «Sugerencia local» y atenuación de lente; `EdgesLayer`.
- `src/features/canvas/CanvasOverlays.tsx` — `AnchoredPopover`, `PopoverRow`, `ConnectionHandle` (gesto de arrastre con shared values de vista previa y `onActivate` accesible), `HintChip`.
- `src/features/canvas/RelationPopover.tsx` — `RelationPopover`, `RelationPopoverState`: control contextual de tipo/dirección/quitar con `ChoiceChip`.
- `src/features/canvas/CanvasSketchPreview.tsx` — `CanvasSketchPreview`: miniatura SVG memoizada del boceto en el nodo; carga vía `application/attachments`.
- `src/features/canvas/arrange.ts` — `ARRANGE_GRID_GAP`, `ArrangeGridOptions`, `gridColumnsForViewport`, `arrangeInGrid`: colocación pura en filas/columnas sin solapes.
- `src/features/canvas/composition.ts` — 439 l; `NoteCompositionKind`, `NoteNature` (`standard`/`question`/`quote`/`list`), `NoteRenderLevel`, `detectNoteNature`, `canvasText`, `composeNote` (naturaleza, `marker`, `italicTitle`/`italicExcerpt`, `surface`), `NoteComposition`, `NoteCompositionInput` (cachés por objeto y contenido).
- `src/features/canvas/layout.ts` — 884 l; `Rect`/`Point`, zoom y cámara (`clampZoom`, `computeFitCamera`, `findFreeSpot`, `cameraCenteredOnNote`), nodos (`estimateNodeHeight`, `rectForNote`), conectores (`naturalGeometry`, `controlDistance` 24–110 u, `edgePathD`, `edgeArrowD`, `arrowPathFromBase`, `contradictionPath`, `routeEdge`, `edgeBounds`, `edgeLabelPoint`), constantes `CONNECTOR_STROKE_WIDTH` 1.25, `CONNECTOR_HIGHLIGHT_STROKE_WIDTH` 2, `CONNECTOR_BASE_OPACITY` 0.9, `CONNECTOR_DOT_RADIUS` 2.75, `CONNECTOR_DOT_STROKE_WIDTH` 0, `CONNECTOR_ARROW_LENGTH` 10.5, `CONNECTOR_ARROW_HALF_WIDTH` 4.8, `CONNECTOR_ARROW_PULL` 0.8, `connectorMarkerStrokeWidth`, `connectorVisual`, `connectorEndpoints`, `connectorDotEndpoints`, `dotPathD`, `sourceArrowBase`.
- `src/features/canvas/spatial.ts` — 673 l; índice espacial y zoom semántico (`detailLevel`, `stableDetailLevel`, `indexNotes`, `queryNotes`, `groupNotes`, `groupConnections`, `allocateConnectorPorts`, `buildCanvasRoutes`, `RouteCache`, `hitCanvasRoutes`, `referenceTarget`, `EDGE_HIT_TOLERANCE_SCREEN`, `screenToleranceToWorld`).
- `src/features/canvas/cameraMatrix.ts` — `useCameraMatrix`: matriz de cámara con shared values de Reanimated.
- `src/features/canvas/popover.ts` — `placePopover`, `PopoverRect`, `PopoverMargins`: colocación de popovers anclados.
- `src/features/canvas/screen/CanvasScreen.tsx` — 394 l; pantalla del lienzo: compone estado, cámara, sesión, acciones, escena, conexiones, gestos, lente (`LensSheet`, anuncios) y atrás/Escape; `default CanvasScreen`.
- `src/features/canvas/screen/CanvasStage.tsx` — Viewport interactivo: fondo de gestos, `EdgesLayer` con `previewX/Y` y lente, grupos de resumen, notas con `lensState`, `ConnectionHandle`, punto de conexión.
- `src/features/canvas/screen/CanvasTopBar.tsx` — Accesos discretos: `LensPill` (lente activa y recuento), espacio activo, búsqueda y menú.
- `src/features/canvas/screen/CanvasOverlaysHost.tsx` — 477 l; estados vacío/carga/error, panel de sugerencia local («Sugerencia local», motivo, «Motor local por palabras clave · revisa antes de conectar»), pista de lente con «Salir», mover, selección y trabajo en curso con `FloatingPanel`/`BusyOverlay`; anuncios.
- `src/features/canvas/screen/LensControl.tsx` — 207 l; `LensPill`/`LensPillProps`, `LensSheet`/`LensSheetProps`, `lensCountLabel`, `lensPillLabel`, `LensPillResult`, `LensSheetResult`: píldora accesible y hoja `radiogroup` de lentes con `RadioRow` y «Mostrar todo».
- `src/features/canvas/screen/CanvasMenuSheet.tsx` — Hoja «Acciones del lienzo»: crear nota/boceto, espacios, buscar, herramientas, lista de notas, selección, **Alinear en cuadrícula**, exportar/importar, zoom −/+/ajustar/**100 %** con zoom actual.
- `src/features/canvas/screen/CanvasSheets.tsx` — Contenedor de hojas del lienzo (espacios, búsqueda, herramientas, lista, exportación, conectar, conexiones, estadísticas de nota) con sus callbacks.
- `src/features/canvas/screen/NoteContextMenu.tsx` — Menú anclado principal («Conectar», «Seleccionar», «Más…») y secundario (conectar buscando, conexiones, copiar referencia, **Duplicar nota**, crear nota enlazada, **Ver estadísticas**, mover, exportar, sugerir, eliminar).
- `src/features/canvas/screen/NoteStatsSheet.tsx` — `NoteStatsSheet`, `NoteStatsSheetProps`: hoja «Estadísticas de la nota» con 6 tiles (palabras, caracteres, lectura, tokens, conexiones y etiquetas).
- `src/features/canvas/screen/constants.ts` — `MOVE_STEP`, `DEFAULT_NOTE_WIDTH`, `DETAIL_MIN_ZOOM`, `DETAIL_ENTRY_ZOOM`, `MAX_RENDERED_NODES`, `LOCATED_HIGHLIGHT_MS`.
- `src/features/canvas/screen/types.ts` — Tipos de UI: `SheetName`, `NoteMenuState`, `SuggestionFlowState`, `ConnectModeState`, `ConnectDragState`, `ConnectState`, `ExportConfigState`.
- `src/features/canvas/screen/useCanvasState.ts` — Estado transitorio del lienzo (selección, menús, conexión, hojas, estadísticas, **lente** `explorar` por defecto) y refs compartidas; `useCanvasState` (devuelve `resetTransient`).
- `src/features/canvas/screen/useCanvasCamera.ts` — Cámara: shared values, snapshot JS, animación/aplicación, zoom, encuadre, centrado, persistencia por espacio y nivel de detalle; `RenderCamera`, `CanvasCamera`, `useCanvasCamera`.
- `src/features/canvas/screen/useCanvasSession.ts` — Sesión de datos: espacios, carga con secuencia monotónica, refresco con revisión de grafo e importación; `LoadWorkspaceResult`, `CanvasSession`, `useCanvasSession`.
- `src/features/canvas/screen/useCanvasScene.ts` — 372 l; derivados de render: índice espacial, presupuesto de nodos, rutas con caché, grupos overview, anclas de popovers, nota enfocada y `lensResult` (`evaluateLens`); `useCanvasScene`, `CanvasScene`.
- `src/features/canvas/screen/useCanvasConnections.ts` — Conexiones: punto de conexión, arrastre con `previewX/Y` en hilo de UI, detección gruesa de destino, alta/baja de aristas, popover de relación y flujo de sugerencias; `useCanvasConnections`, `CanvasConnections`.
- `src/features/canvas/screen/useCanvasGestures.ts` — Gestos: pan, pinch, tap en vacío, pulsación larga, arrastre de notas y altura medida; tolerancia de toque de conexión con `EDGE_HIT_TOLERANCE_SCREEN / camZ`; `useCanvasGestures`, `CanvasGestures`.
- `src/features/canvas/screen/useCanvasActions.ts` — 740 l; acciones: abrir/crear/duplicar nota (**`openNote` pasa `originX/Y/W/H` para la transición de entrada**), crear enlazada, copiar referencia, **localizar** desde búsqueda/lista/herramientas (centrar, resaltar y «Volver»), estadísticas, nueva nota con plantilla, exportar/importar, eliminar, **alinear en cuadrícula**, **zoom 100 %**; `useCanvasActions`, `CanvasActions`.

### editor — 38 (18 en `src/features/editor/` + 20 en `screen/`)
- `src/features/editor/InlineMarkdownEditor.tsx` — Editor nativo con formato en vivo; `InlineEditorHandle`, `InlineMarkdownEditor`.
- `src/features/editor/EditorToolbar.tsx` — `EditorToolbar`: fila contextual única de formato y medios.
- `src/features/editor/WritingBar.tsx` — `WritingBar`: sugerencias `/`, `@`, `#` en una fila desplazable; carga candidatas con debounce y anuncia.
- `src/features/editor/MarkdownPreview.tsx` — `MarkdownPreview`, `MarkdownPreviewProps`, `OpenLink`: lectura segura sin HTML/scripts, tareas con `Checkbox` y medios.
- `src/features/editor/NativeMediaBlock.tsx` — `NativeMediaBlock`: imagen/boceto/archivo en el flujo con selección y redimensión; usa `fileStore` y `SketchPreview`.
- `src/features/editor/liveMarkdown.ts` — `LiveSpan`, `liveMarkdown`, `continueList`: estilos en vivo sin perder la fuente.
- `src/features/editor/commands.ts` — Comandos `/`: `commands`, `writingTrigger`, `runCommand`, `writingChoices`, `filterChoices`, `summarize`, `tagChoices`, `Trigger`, `Choice`, `Candidate`.
- `src/features/editor/sourceRanges.ts` — `SourceRange`, `markdownRanges`, `replaceSourceRange`, `rangeFromAnchors`, `paragraphInsertion`, `shouldStartUndoGroup`.
- `src/features/editor/spanStyle.ts` — `spanStyle(span, theme)` → `TextStyle`.
- `src/features/editor/documentPresentation.ts` — `monoFontFamily`, `headingMetrics`, `documentBlockGap`.
- `src/features/editor/toolbarPolicy.ts` — `editorToolbarMode`, `EditorToolbarMode` (`hidden`/`writing`/`format`/`media`).
- `src/features/editor/draftPolicy.ts` — `shouldDiscardDraft`.
- `src/features/editor/mediaInteraction.ts` — `resizeMediaScale`, `moveMediaBlock`, `MediaMoveDirection`.
- `src/features/editor/editorFlow.ts` — `FlowBlock`, `buildFlow`: bloques de flujo estables para el documento.
- `src/features/editor/anchorRecovery.ts` — `EditorAnchors`, `AnchorResolution`, `anchorsForRange`, `editableTextRanges`, `blockRangeAt`, `resolveAnchorBlock`.
- `src/features/editor/markdownCache.ts` — Caché LRU de 200 entradas: `parseMarkdownCached`, `markdownCacheSize`, `clearMarkdownCache`, `MARKDOWN_PARSE_CACHE_LIMIT`.
- `src/features/editor/caretTracking.ts` — 23 l; `CaretSelection`, `caretAfterTextChange(previous, next)`: posición UTF-16 tras un cambio de texto sin evento de selección (pegar, borrar, escribir, emojis).
- `src/features/editor/detachThought.ts` — 69 l; dominio puro de «Desprender pensamiento»: `DetachedThought`, `buildDetachedThought` (fragmento + `— Desprendido de [Título](nota://id)`), `detachedPlacement` (48 u a la derecha, ancho 272); no modifica la fuente.
- `src/features/editor/screen/EditorHeader.tsx` — Cabecera del editor: volver, estado de guardado, deshacer/rehacer y menú; `EditorHeader`, `EditorHeaderProps`.
- `src/features/editor/screen/EditorLoading.tsx` — Estado inicial de carga o error recuperable; `EditorLoading`.
- `src/features/editor/screen/EditorBanners.tsx` — Errores persistentes y accionables de guardado/medios; `EditorBanners`.
- `src/features/editor/screen/NoteEditorBody.tsx` — Superficie de lectura/edición: vista previa, bloques en vivo o Markdown completo; `EditorInputHandle`, `EditorInputRef`, `NoteEditorBodyProps`, `NoteEditorBody`.
- `src/features/editor/screen/EditorFooterBar.tsx` — 135 l; fila contextual única: `WritingBar`, `EditorToolbar` o `DetachActionBar` (píldora «Desprender en nota nueva» cuando hay selección en edición en vivo).
- `src/features/editor/screen/DetachActionBar.tsx` — 141 l; `DetachActionBar`, `DetachActionBarProps`, `selectedFragment`, `selectionPreview`: píldora no modal con vista previa silenciosa y acción accesible «Desprender en nota nueva» (44/48, estado ocupado «Desprendiendo…»).
- `src/features/editor/screen/enterTransition.ts` — 147 l; `OriginRect`, `ScreenFrame`, `OriginTransform`, `ENTER_DURATION_MS` (220), `ENTER_MIN_OPACITY` (0.4), `ORIGIN_*`, `parseOriginRect`, `originTransform`, `enterTransformAt`, `enterOpacityAt`: matemática pura de continuidad lienzo → editor.
- `src/features/editor/screen/RelationLink.tsx` — `RelationLink`, `RelationLinkProps`: enlace «Relacionar pensamientos →» al final del contenido en edición en vivo (44/48).
- `src/features/editor/screen/NoteMenuSheet.tsx` — Hoja «Nota» (edición, insertar, herramientas, documento; incluye «Desprender selección en nota nueva» si hay selección), hoja «Plantillas» y «Medios retirados»; `EditorSheetName`, `NoteMenuSheetProps`, `NoteMenuSheet`.
- `src/features/editor/screen/NoteInfoSheet.tsx` — Estadísticas de nota y enlaces entrantes (`extractBacklinks`, carga del grafo, abrir nota); `NoteInfoSheetProps`, `NoteInfoSheet`.
- `src/features/editor/screen/NoteOutlineSheet.tsx` — Esquema de la nota por encabezados con sangría y nivel accesible; `NoteOutlineSheetProps`, `NoteOutlineSheet`.
- `src/features/editor/screen/ImageViewer.tsx` — Visor de imagen a pantalla completa con fundido breve, Reduce Motion y safe area; `ImageViewerProps`, `ImageViewer`.
- `src/features/editor/screen/noteTools.ts` — Helpers de presentación: `templateIcon`, `formatSpanishDate`, `formatStatCount`.
- `src/features/editor/screen/sheetTransition.ts` — `SHEET_DISMISS_DELAY_MS`, `afterSheetClose`: espera la salida de la hoja antes de otra superficie nativa.
- `src/features/editor/screen/useEditorUiState.ts` — Estado de modos/superficies (vista previa, fuente, hojas, etiqueta, formato); `EditorUiState`, `useEditorUiState`.
- `src/features/editor/screen/useEditorKeyboard.ts` — Altura de teclado e inset inferior por plataforma; `useEditorKeyboard`.
- `src/features/editor/screen/useNoteDocument.ts` — 647 l; carga, borrador durable, autosave con worker, historial undo/redo, salida segura con `usePreventRemove`/`useHardwareBack`; `SaveState`, `TextSelection`, `UseNoteDocumentOptions`, `NoteDocumentApi`, `useNoteDocument`.
- `src/features/editor/screen/useNoteMedia.ts` — 525 l; adjuntos, bocetos en caché, inserción/retirada/recuperación de medios, vista previa y compartir; `UseNoteMediaOptions`, `NoteMediaApi`, `useNoteMedia`.
- `src/features/editor/screen/useWritingTrigger.ts` — Clave estable de `WritingBar`, cierre persistente y resolución del disparador; `DismissedTrigger`, `WritingTriggerView`, `writingBarKey`, `dismissedSnapshot`, `isSameTrigger`, `resolveWritingTrigger`, `useWritingTrigger`.
- `src/features/editor/screen/useNoteEditorHandlers.ts` — 503 l; acciones del editor: formato, tareas, referencias, conexiones, modos, **plantillas**, **insertar fecha**, **copiar Markdown**, **duplicar nota**, **desprender selección** (`detachSelection` con toast «Pensamiento desprendido.» y «Deshacer») y borrado; `UseNoteEditorHandlersOptions`, `NoteEditorHandlers`, `useNoteEditorHandlers`.

### lenses — 1 (`src/features/lenses/`)
- `src/features/lenses/lensPresentation.ts` — 258 l; lentes de pensamiento puras: `LensId` (`explorar`/`preguntar`/`relacionar`/`recordar`/`enfocar`), `LENS_ORDER`, `LENS_META`, `LensInput`, `LensResult`, `evaluateLens` (preguntas abiertas sin código, notas conectadas, antiguas ≥7 días con respaldo del cuarto más antiguo, selección y vecinos; solo conjuntos de IDs resaltados, pista y recuento), `lensActiveOn`.

### export / graph / outline / search / workspaces — 8
- `src/features/export/ExportSheet.tsx` — 612 l; alcance, vista previa, progreso y confirmación de exportación (ZIP/Markdown/copiar); `ExportSheet` (props internas).
- `src/features/graph/ConnectSheet.tsx` — Búsqueda de nota destino para conectar; `ConnectSheet`.
- `src/features/graph/ConnectionsSheet.tsx` — Lista de conexiones con tipo, dirección y acciones (quitar/invertir); `ConnectionsSheet`.
- `src/features/outline/OutlineSheet.tsx` — Lista accesible paginada de notas y conexiones con selección, abrir/localizar y quitar arista; `OutlineSheet`.
- `src/features/outline/outlinePresentation.ts` — `OUTLINE_PAGE_SIZE`, `OUTLINE_EDGE_PAGE_SIZE`, `OutlineEntry`, `buildOutlineEntries`, `buildTitleMap`, `sortNotesByTitle`, `nextPagedCount`, `formatConnectionCount`, `noteRowAccessibilityLabel`, `edgeRemovalConfirmMessage`, `edgeRemovalErrorMessage`, `edgeRefreshErrorMessage`.
- `src/features/search/SearchSheet.tsx` — Búsqueda paginada FTS/LIKE estable mientras se teclea, con `initialTag`, abrir y **localizar**; `SearchSheet`.
- `src/features/search/searchPresentation.ts` — `appendUniqueResults`, `searchRequestIsCurrent`, `formatSearchResultCount`, `SearchPage`, `SearchResultsState`, `emptySearchResults`, `applySearchPage`, `applySearchFailure`, `searchExcerpt`.
- `src/features/workspaces/WorkspaceSheet.tsx` — Crear, cambiar, renombrar y eliminar espacios con confirmación; `WorkspaceSheet`.

### sketch — 19 (3 en `src/features/sketch/` + 16 en `screen/`)
- `src/features/sketch/SketchPreview.tsx` — Miniatura vectorial fiel de tinta + geometría, con `viewBox` de exportación; `SketchPreview`.
- `src/features/sketch/sketchPresentation.ts` — `SketchTool`, `SketchAuxTool`, `SketchInstrument`, `sketchToolOrder`, `sketchAuxToolOrder`, `sketchToolMeta`, `sketchAuxToolMeta`, `sketchInstrumentMeta`, `sketchElementName`, `sketchElementNames`, `sketchScaleLabel`, `fitSketchViewport`, `zoomSketchViewport`, `MIN_SKETCH_SCALE`, `MAX_SKETCH_SCALE`, `SketchViewState`.
- `src/features/sketch/sketchTools.ts` — Medición, transportador y cuadrícula: `Measurement`, `measureBetween`, `measureSegment`, `measureElement`, `ProtractorMeasurement`, `measureAngle`, `pointAtAngle`, `protractorArcParams`, `GridLines`, `gridLinePositions`, `gridLines`, `SnapRequest`, `SnapOutcome`, `snapDrawingPoint`, `formatMeasurement`, `formatAngle`.
- `src/features/sketch/screen/SketchEditorScreen.tsx` — 575 l; pantalla del boceto: carga, herramientas, paneles, limpiar con confirmación, exportación, guarda atrás y cuadrícula; `SketchEditorScreen` (default).
- `src/features/sketch/screen/SketchElementPanel.tsx` — Panel de selección geométrica con navegador accesible de elementos («Anterior»/«Siguiente»/lista), duplicar/eliminar y campos de precisión; `SketchElementPanel`.
- `src/features/sketch/screen/SketchHeader.tsx` — Cabecera del boceto: volver, deshacer/rehacer, exportar, limpiar; `SketchHeader`, `SketchSaveBanner`.
- `src/features/sketch/screen/SketchPrecisionPanel.tsx` — Superficie y campos numéricos compartidos; `NumField`, `SketchPanelShell`, `SketchPanelScroll`, `RulerPanel`, `CompassPanel`, `MeasurePanel`, `ProtractorPanel`.
- `src/features/sketch/screen/SketchStage.tsx` — Lienzo SVG: capa de tinta viva aislada, cuadrícula, trazos, geometría, guías (regla, compás, medir, transportador) y acciones accesibles de selección; `SketchStage`.
- `src/features/sketch/screen/SketchToolsBar.tsx` — Barra de instrumentos: seis herramientas base, zoom y ajustar; hoja «Más instrumentos» con Medir, Transportador y Cuadrícula (switch); anuncios y acciones de accesibilidad en zoom; `SketchToolsBar`.
- `src/features/sketch/screen/liveInk.ts` — `LiveInkSnapshot`, `liveStrokeWidth`, `LiveInkStore`: trazo vivo mutable con ruta incremental O(1).
- `src/features/sketch/screen/sketchExport.ts` — `SketchExportLayout`, `sketchExportLayout`, `sketchExportSvg`.
- `src/features/sketch/screen/sketchScreenTypes.ts` — `SketchEditorTool`, `SaveState`, `DEFAULT_GRID_SIZE`, `SKETCH_INK`, `MAX_HISTORY`, `RulerForm`, `CompassForm`, `ElementForm`, `RulerPreview`, `ProtractorState`, `EMPTY_PROTRACTOR`, `paramValue`, `fmt`, `parseNum`, `angleDegOf`, `elementToForm`, `elementFromForm`, `rulerFormFromGuide`, `compassFormFromGuide`.
- `src/features/sketch/screen/sketchViewport.ts` — `fitBoundsViewport`: centra y ajusta un área de contenido en el viewport visible.
- `src/features/sketch/screen/useSketchBackGuard.ts` — Salida segura del boceto: limpio deja el pop nativo; con cambios vacía la cola y mantiene la pantalla si falla; `UseSketchBackGuardOptions`, `SketchBackGuardApi`, `useSketchBackGuard`.
- `src/features/sketch/screen/useSketchDocument.ts` — Carga, historial y persistencia serializada con agrupación de escrituras; `UseSketchDocumentOptions`, `SketchDocumentApi`, `useSketchDocument`.
- `src/features/sketch/screen/useSketchExport.ts` — Exportación PNG/SVG con vista oculta y límites anti-cuelgue; `SketchExportJob`, `SketchExportApi`, `SKETCH_EXPORT_PREVIEW_TIMEOUT_MS`, `useSketchExport`.
- `src/features/sketch/screen/useSketchGestures.ts` — 728 l; máquina de gestos táctiles/lápiz: tinta, borrador, selección y arrastre de geometría, regla, compás, medición, transportador, pan/pinch y snapping; `UseSketchGesturesOptions`, `SketchGesturesApi`, `useSketchGestures`.
- `src/features/sketch/screen/useSketchInstruments.ts` — Guías de regla/compás, selección geométrica, edición numérica y arco del transportador; `UseSketchInstrumentsOptions`, `SketchInstrumentsApi`, `useSketchInstruments`.
- `src/features/sketch/screen/useSketchViewport.ts` — Vista pan/zoom, medición del área de dibujo y ajuste al contenido; `SketchViewportApi`, `useSketchViewport`.

### tools — 2 (`src/features/tools/`)
- `src/features/tools/ToolsSheet.tsx` — 397 l; hoja «Herramientas»: Resumen (tiles, lectura, medios), Etiquetas (chips → búsqueda), Plantillas (→ nueva nota), Duplicados (5 + «Mostrar más», abrir/localizar) y Más conectadas (abrir/localizar); `ToolsSheet`, `ToolsSheetProps`.
- `src/features/tools/toolsPresentation.ts` — 365 l; modelo puro: `buildWorkspaceToolsSummary`, `buildToolsTags`, `buildToolsDuplicates`, `buildToolsTemplates`, `buildToolsHub`, `buildToolsStats`, `formatSimilarityPercent`, `templateIconName`, `formatToolsNumber`, `pluralize`, `formatNoteCount`, `formatWordCount`, `formatConnectionCount`, `formatTagCount`, `formatMediaNoteCount`, `formatReadingTime`, `TOOLS_TOP_NOTES` (3), `TOOLS_TOP_TAGS` (12), `TOOLS_VISIBLE_DUPLICATES` (5), tipos `ToolsHub`, `WorkspaceToolsSummary`, `ToolsNoteEntry`, `ToolsTagEntry`, `ToolsTemplateEntry`, `ToolsDuplicateEntry`, `ToolsStatEntry`.

## Infraestructura (`src/infrastructure/`) — 18
### DB (`src/infrastructure/db/`)
- `src/infrastructure/db/database.ts` — Apertura única, migraciones `user_version` (v4), transacción de escritura serializada (`withWriteTransaction`, `runWrite`), FTS/etiquetas (`replaceNoteFts`, `replaceNoteTags`), verificación/backfill y helpers (`getDb`, `initDatabase`, `isFtsAvailable`, `hasFtsTable`, `isNoteTagsReady`).
- `src/infrastructure/db/schema.ts` — Esquema SQLite v4: `SCHEMA_VERSION` (4), `FTS_INDEX_VERSION` ('4'), `NOTE_TAGS_INDEX_VERSION` ('3'), `SCHEMA_V1_SQL`…`SCHEMA_V4_SQL`, `FTS_SQL`, `tagRowsForBody`, `normalizeTagKey`, `normalizeTagPrefix`, `tagPrefixUpperBound`, `ftsIndexCountsMatch`, `buildFtsMatchQuery`, `buildAnyTermFtsQuery`, `buildLikePattern`, `GRAPH_NOTE_SELECT`, `tagGraphSearchQuery`, `tagCandidatesQuery`.
- `src/infrastructure/db/repository.ts` — 74 l; fachada pública que re-exporta `db/repositories/*` (settings, workspaces/cámara, notas/placements, grafo, búsqueda, aristas, sugerencias, adjuntos, bocetos, restauración).
- `src/infrastructure/db/repositories/internal.ts` — Filas tipadas, mappers (`mapWorkspace`, `mapNote`, `mapGraphNote`, `mapEdge`, `mapSuggestion`, `mapAttachment`, `sketchGeometryParams`, `nowIso`).
- `src/infrastructure/db/repositories/settings.ts` — Ajustes clave/valor: `getSetting`, `setSetting`.
- `src/infrastructure/db/repositories/workspaces.ts` — Espacios y cámara: `listWorkspaces`, `getWorkspace`, `createWorkspace`, `ensureDefaultWorkspace`, `renameWorkspace`, `deleteWorkspace`, `getCamera`, `saveCamera`.
- `src/infrastructure/db/repositories/graph.ts` — `WorkspaceGraph`, `loadWorkspaceGraph`: carga notas con placement y aristas de un espacio.
- `src/infrastructure/db/repositories/notes.ts` — Notas y placements: `getNote`, `getNoteWithPlacement`, `noteExists`, `saveNote`, `updatePlacement`, `deleteNote`, `countNotes`; `SaveNoteInput`, `PlacementPatch`, `NoteWithPlacementRecord`.
- `src/infrastructure/db/repositories/search.ts` — Búsqueda y candidatas: `SearchPage`, `TagCandidate`, `searchNotes`, `listWritingCandidates`, `listTagCandidates`.
- `src/infrastructure/db/repositories/edges.ts` — Aristas: `listEdges`, `addEdge`, `updateEdgeRelation`, `updateEdge`, `removeEdge`.
- `src/infrastructure/db/repositories/suggestions.ts` — Sugerencias locales: `listSuggestions`, `listPendingSuggestions`, `createSuggestionsForNote`, `setSuggestionStatus`.
- `src/infrastructure/db/repositories/attachments.ts` — Adjuntos: `listAttachments`, `getAttachment`, `insertAttachment`, `updateAttachmentMeta`, `deleteAttachment`, `listAllAttachmentsForWorkspace`.
- `src/infrastructure/db/repositories/sketches.ts` — Bocetos y geometría: `StoredSketch`, `insertSketchAttachment`, `getSketchRecord`, `saveSketchElements`.
- `src/infrastructure/db/repositories/restore.ts` — Restauración transaccional de Context Pack: `RestoreAttachmentInput`, `RestorePackInput`, `restorePackData`.
### Archivos (`src/infrastructure/files/`)
- `src/infrastructure/files/filePolicy.ts` — Reglas puras: límites (25 MB, margen 4 MB), rutas seguras e IDs, MIME/extensiones, `sanitizeFileName`, `uniqueFileName`, `attachmentSizeError`, `hasEnoughDiskSpace`, `formatBytes`, `createAbortError`, `throwIfAborted`.
- `src/infrastructure/files/fileStore.ts` — Almacenamiento privado (`expo-file-system`): `ensureAppDirs`, `relativeToUri`, lectura/escritura atómica (`.part`), `deleteRelativeFile(s)`, `deleteWorkspaceDir`, `cleanupTempFiles`, `copyPickedFile`, `availableDiskSpace`, `attachmentRelativePath`, `sketchSourceRelativePath`, `writeCacheExportFile`.
### Exportación (`src/infrastructure/export/`)
- `src/infrastructure/export/zipService.ts` — ZIP acotado con `fflate`: `zipPackFiles`, `unzipPackBytes`, `MAX_PACK_ZIP_BYTES`, `MAX_PACK_COMPRESSION_RATIO`.
- `src/infrastructure/export/packService.ts` — Orquestación export/import con progreso y cancelación: `gatherPackNotes`, `buildExport`, `shareContextPackZip`, `shareMarkdown`, `copyMarkdownToClipboard`, `importContextPack`, `sketchPreviewSvg`; `ExportRequest`, `ExportResult`, `ImportResult`, `PackOperationOptions`.

## Pruebas (`tests/`) — 68
### Soporte
- `tests/helpers/db.ts` — `openTestDatabase` con `bun:sqlite` en memoria, `DEFAULT_TIMESTAMP`, fixtures `addWorkspace`, `addNote`, `addAttachment`, `addSketch`, `addTag`, `countRows`, `schemaNames`.
- `tests/benchmarks/spatial.ts` — Benchmark manual de índice espacial, resumen y rutas (no es test unitario; cifras en `docs/BENCHMARKS.md`).
### `tests/unit/` (66 archivos)
- `tests/unit/arrange.test.ts` — `arrangeInGrid` (filas/columnas, huecos, orden, sin solapes) y `gridColumnsForViewport`.
- `tests/unit/canvas-layout.test.ts` — Cámara, rectángulos de nodo, altura medida, colocación libre, flechas/enrutado, `sourceArrowBase` y composición.
- `tests/unit/canvas-performance.test.ts` — Presupuestos de rutas, `RouteCache`, renderizado progresivo y agrupación densa.
- `tests/unit/caret-tracking.test.ts` — `caretAfterTextChange`: escribir, insertar en medio, borrar, pegar/reemplazar, offsets UTF-16 con emojis y texto repetido, sin cambios.
- `tests/unit/connector-visual.test.ts` — 268 l; chevron abierto 10.5 × 4.8 con retroceso 0.8, marcador +0.35, tangentes natural/dirigida, `controlDistance` 24–110 y crecimiento lateral, punto sólido de radio 2.75 sin contorno (`dotPathD`), `connectorDotEndpoints` por tipo (simétrica/dirigida/mutua) y `routeEdge` con holgura 14.
- `tests/unit/contextPack.test.ts` — Construcción, manifiesto, validación, rutas seguras, límites y round-trip ZIP del Context Pack.
- `tests/unit/design-contrast.test.ts` — Tokens de diseño y contraste WCAG en claro y oscuro (incluye comprobaciones de config/tema).
- `tests/unit/detach-thought.test.ts` — 157 l; `buildDetachedThought` (fragmento, normalización CRLF/CR, Markdown/emojis, título saneado, `nota://`, arista dirigida y remapeo, valla sin cerrar) y `detachedPlacement` (48 u a la derecha, ancho 272, finitos).
- `tests/unit/enter-transition.test.ts` — 200 l; `parseOriginRect` (válidos, rechazos, acotación), `originTransform` (escala/traslación, invariantes, degenerados), `enterTransformAt`/`enterOpacityAt` (progreso 0/1, interpolación, acotación).
- `tests/unit/db-fts.test.ts` — Semántica FTS5 (configuración, prefijos, diacríticos) y constructores de consulta.
- `tests/unit/db-integrity.test.ts` — Claves foráneas, borrado explícito, tabla `note_tags` y restricciones del esquema.
- `tests/unit/db-perf.test.ts` — Esquema v4 (mapa de rowids FTS), planes de consulta del grafo y adjuntos por nota.
- `tests/unit/db-queries-extra.test.ts` — Consultas de sugerencias y aristas sin barridos completos; comprobaciones indexadas de pares.
- `tests/unit/db-repository-helpers.test.ts` — Mappers de `repositories/internal.ts` y parámetros geométricos.
- `tests/unit/db-schema.test.ts` — Migraciones v3, integridad referencial/cascadas, etiquetas y consultas puras.
- `tests/unit/db-search-extra.test.ts` — Normalización de prefijos de etiqueta, candidatas de etiqueta y bordes de búsqueda.
- `tests/unit/document-history.test.ts` — Persistencia de `document_state` (`pending`/`active`/`detached`) y restauración con undo.
- `tests/unit/document-media.test.ts` — Tokens de medios, cercas/CRLF, resumen/Markdown y Context Pack con medios.
- `tests/unit/document-operations.test.ts` — Deltas exactos, agrupación de escritura, backspace/forward delete y tenedor de redo.
- `tests/unit/document-presentation.test.ts` — `headingMetrics` y `documentBlockGap` (jerarquía y ritmo de lectura).
- `tests/unit/draft-policy.test.ts` — Descarte seguro de borradores vacíos.
- `tests/unit/editor-anchors.test.ts` — Claves estables de flujo y recuperación de anclas tras undo o edición externa.
- `tests/unit/editor-toolbar.test.ts` — Precedencia de modos de la barra contextual del editor.
- `tests/unit/extra-composition-cache.test.ts` — Caché de composición de notas y de texto enriquecido del lienzo.
- `tests/unit/extra-coverage-final.test.ts` — Cobertura de bordes: `noteTools` (fecha/estadísticas/iconos), límites de `insertTemplate`, rutas/extensiones/espacios de `filePolicy`, claves heredadas en `isEdgeType`, `gridLines`, comandos `/` límite, `toolsPresentation` y opciones de `arrangeInGrid`.
- `tests/unit/extra-draft-policy.test.ts` — Bordes extra de `shouldDiscardDraft`.
- `tests/unit/extra-draft-toolbar.test.ts` — Matriz de precedencia de `editorToolbarMode`.
- `tests/unit/extra-final-domain.test.ts` — Barrido de regresión: grafo, SHA-256, plantillas, `sketchTools` (medir/transportador/cuadrícula/snap), composición y geometría.
- `tests/unit/extra-footer-writing-trigger.test.ts` — Clave estable de la barra de escritura y cierre persistente del disparador.
- `tests/unit/extra-history-attachments.test.ts` — Matriz de estados de adjuntos y filtrado de tokens pendientes.
- `tests/unit/extra-history-changes.test.ts` — Ramas de `documentChange` y validación/bordes de `applyDocumentChange`.
- `tests/unit/extra-history-session.test.ts` — Sesión de historial: estado inicial, selección, agrupación, tope, presupuesto y tenedores de redo.
- `tests/unit/extra-media-tokens.test.ts` — Límites de parseo de tokens, `findMediaRanges` con cercas/CRLF/UTF-16, `stripMediaTokens` y escaneo de líneas.
- `tests/unit/extra-ranges-source.test.ts` — `markdownRanges`, `replaceSourceRange`, `paragraphInsertion` y `rangeFromAnchors`.
- `tests/unit/extra-refactor-canvas-internal.test.ts` — Regresiones del split de lienzo: zoom, niveles de detalle, composición y helpers internos.
- `tests/unit/extra-refactor-editor-pure.test.ts` — Regresiones del split del editor: `editorFlow`, `documentPresentation`, `markdownCache`, `commands` y helpers puros.
- `tests/unit/extra-refactor-sketch-export-viewport.test.ts` — `fitBoundsViewport`, `sketchExportLayout`/`sketchExportSvg`, `fitSketchViewport` y bounds.
- `tests/unit/extra-refactor-sketch-pure.test.ts` — `LiveInkStore`, `liveStrokeWidth`, geometría y helpers puros del boceto.
- `tests/unit/files-policy.test.ts` — `sanitizeFileName`, rutas/IDs seguros, extensiones/MIME, tamaños y espacio disponible.
- `tests/unit/files-policy-fixes.test.ts` — Truncado sin partir pares sustitutos ni marcas combinantes, nombres reservados de Windows, promoción KB/MB, normalización de `-0` y conservación de negativos.
- `tests/unit/formatting-regressions.test.ts` — Regresiones de formato Markdown, texto, `summarize` y sugerencias.
- `tests/unit/geometry-sketch.test.ts` — Geometría de instrumentos, regla/compás, snapping, trazos y decodificación/SVG.
- `tests/unit/graph-suggestions.test.ts` — Canonicalización/deduplicación de aristas y motor local de sugerencias.
- `tests/unit/instrument-gestures.test.ts` — Gestos de regla/compás y helpers de medir, transportador y cuadrícula.
- `tests/unit/knowledge-utilities.test.ts` — `noteStats`, `buildTagIndex`, `extractBacklinks`, `findDuplicates` y `outlineFromBody`.
- `tests/unit/lens-presentation.test.ts` — 445 l; `LENS_ORDER`/`LENS_META`, `evaluateLens` en las cinco lentes (preguntas sin falsos positivos de código, relacionadas, antiguas ≥7 días con respaldo del cuarto más antiguo, enfoque con selección/vecinos), grafo vacío, determinismo e inmutabilidad y `lensActiveOn`.
- `tests/unit/markdown-ranges.test.ts` — Rangos visuales sin pérdida, CRLF y tenedores de undo.
- `tests/unit/media-interaction.test.ts` — Redimensión directa, reordenado de medios conservando separadores/ancho y límites.
- `tests/unit/motion-tokens.test.ts` — 164 l; escala de duración existente, `motionDurations`, curvas M3 (`motionCurves`) finitas y espaciales con rebote permitido, `springs` con `mass: 1` y ratios ζ≈0.9/1.0, valores concretos.
- `tests/unit/note-natures.test.ts` — 190 l; `detectNoteNature`/`composeNote`: estándar sin cambios, pregunta por `?` final o callout, cita en papel/cursiva/peso 500/sin tracking, precedencia cita > lista > pregunta, lista/tareas, código y medios siempre estándar, caché de composición.
- `tests/unit/outline-presentation.test.ts` — Entradas, orden, paginación, mensajes y etiquetas accesibles de la lista.
- `tests/unit/port-allocation.test.ts` — 286 l; `allocateConnectorPorts` (5 anclajes distintos, determinismo, >6 ancho útil, caras verticales), `buildCanvasRoutes`/`routeEdge` con offsets, controles 24–110, puntos sobre extremos reales sin muestras, círculo sólido de radio 2.75, `connectorVisual` (1.25/2 px, opacidad compacto/denso), tolerancia de pantalla 24–32 dp, holgura 14 y radio 12.
- `tests/unit/recovery-config.test.ts` — Salvaguardas de `app.json`: splash claro/oscuro, permisos, backup, orientación, plugins y assets.
- `tests/unit/recovery-haptics.test.ts` — API háptica segura, mapeo Android, degradación a no-op y fallback.
- `tests/unit/recovery-shell.test.ts` — Arranque idempotente del layout, `ErrorBoundary`, contrato de `usePreventRemove`/`useHardwareBack`.
- `tests/unit/redesign.test.ts` — Popovers, puertos/rutas/hit-test, composición editorial y zoom semántico.
- `tests/unit/search-presentation.test.ts` — Resultados estables, invalidación de consultas, paginación, extracto y conteo.
- `tests/unit/sha256.test.ts` — SHA-256 y UTF-8 frente a vectores conocidos.
- `tests/unit/sketch-presentation.test.ts` — `fitSketchViewport`, zoom, orden de herramientas, nombres de elementos y metadatos.
- `tests/unit/sketch-revision.test.ts` — Revisión atómica de bocetos y fallos de transacción/confirmación.
- `tests/unit/spatial-canvas.test.ts` — Índice espacial, agrupación overview, puertos, hit-test de rutas y etiquetas de arista.
- `tests/unit/templates.test.ts` — Catálogo de 8 plantillas, Markdown resultante e `insertTemplate`.
- `tests/unit/text-markdown.test.ts` — Texto normalizado/títulos y parser Markdown seguro.
- `tests/unit/tools-presentation.test.ts` — Resumen del espacio, etiquetas, duplicados, plantillas, formato es-ES y pluralización.
- `tests/unit/tools-sheet.test.ts` — Contrato estático de `ToolsSheet`: `Sheet` compartido, secciones, callbacks, kit y accesibilidad.
- `tests/unit/writing.test.ts` — Formato en vivo, comandos `/`, enlaces internos, aristas del lienzo, historial, `routeEdge`/`sourceArrowBase` y sugerencias.

## Documentación (`docs/`) — 15 documentos + 5 de investigación + 16 scripts
- `docs/ARCHITECTURE.md` — Capas, reglas de dependencia, splits, archivos grandes, convenciones y guía «¿Dónde pongo el código nuevo?».
- `docs/FILE_TAXONOMY.md` — Este inventario.
- `docs/DESIGN_QUALITY_GATES.md` — Escenarios de aceptación, evidencia por PR, retención de medios, historial y estado verificado final.
- `docs/DESIGN_EXCELLENCE.md` — Checklist implementado/parcial/verificar dispositivo de la especificación de excelencia.
- `docs/IDENTITY_EXPLORATION.md` — Exploración de identidad (margen interactivo, desprender, lentes, naturalezas, constelaciones, continuidad) y estado implementado vs pendiente.
- `docs/RESEARCH_GUIDELINES.md` — Síntesis operativa R1–R20 de la investigación y checklist de aceptación.
- `docs/AGENT_WORKFLOW.md` — Organización del trabajo por olas y reglas de orquestación.
- `docs/BENCHMARKS.md` — Cifras y metodología del benchmark de dominio (escritorio, sintético).
- `docs/PLATFORM_NOTES.md` — Notas de plataforma Expo/RN/Android/iOS.
- `docs/FINAL_REVIEW.md` — Revisión final adversarial histórica (cifras de su corte; no actualizada en esta ola).
- `docs/ACCESSIBILITY_AUDIT.md`, `docs/PERFORMANCE_AUDIT.md`, `docs/DESIGN_REVIEW.md`, `docs/PLATFORM_AUDIT.md`, `docs/AUDIT_RESOLUTION.md` — Auditorías y su contraste con el código (documentos históricos de su corte).
- `docs/research/apple-hig.md` — Apple HIG aplicada a Margen (gestos, menús, sheets, hápticas, accesibilidad).
- `docs/research/material-android.md` — Material 3 y convenciones Android (muelles, edge-to-edge, hápticas, atrás).
- `docs/research/wcag-accessibility.md` — WCAG 2.2 AA / WCAG2ICT y patrones móviles (contraste, foco, objetivos, movimiento).
- `docs/research/rn-expo-smoothness.md` — Suavidad/rendimiento RN/Expo (hilos, worklets, SVG, listas, SQLite).
- `docs/research/spatial-note-ux.md` — Canvas espacial, composición, lentes e inteligencia silenciosa (Freeform, Miro, FigJam…).
- `docs/workflows/burst.js`, `connectors.js`, `design.js`, `features.js`, `final.js`, `fix.js`, `fix2.js`, `foundation.js`, `identity1.js`, `identity2.js`, `micro1.js`, `micro2.js`, `micro3.js`, `polish.js`, `research.js`, `vertical.js` — Scripts de orquestación de agentes por ola (no código de la app ni parte del build).
