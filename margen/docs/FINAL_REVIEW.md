# Revisión final adversarial — Margen

Fecha: 2026-12-16 · Alcance: `git diff 8cd78f8..HEAD` (220 archivos, +38 440 / −6 957) en `margen/`. Revisión estática de solo lectura de `src/` y `tests/`; no se modificó código.

## Veredicto

**No cerrar todavía sin corregir los puntos P1/P2.** La base es sólida (typecheck limpio; `bun test tests/unit` con 773 pruebas / 57 archivos en verde; sin `as any` ni `@ts-ignore` en `src/`; sin ciclos de importación evidentes), y las piezas nuevas de DB/FTS, undo de boceto, export y herramientas están bien cubiertas por pruebas. Sin embargo, la oleada final introdujo regresiones concretas de interacción y datos:

- una hoja ocupada puede quedar **desplazada fuera de pantalla** por el gesto de arrastre (Exportar/Conectar);
- **duplicar desde el lienzo** una nota con medios crea tokens `adjunto://` colgantes y puede bloquear la exportación del espacio;
- la transición entre hojas sigue **apilando `Modal` nativos**, justo lo que `sheetTransition.ts`/`dialogHost.ts` intentan evitar en iOS;
- el disparador de escritura **oculta la barra de formato** y tiene un falso negativo por mirar 2 caracteres;
- regresiones de accesibilidad en `StatusBar`, `useAnnounceChange` y `ChoiceChip` (radio→botón).

## Hallazgos confirmados (priorizados)

### P1 — 1. Arrastrar una hoja ocupada la deja atascada fuera de pantalla
**Dónde:** `src/components/ModalSurface.tsx:276-300` (gesto `pan`, `onEnd` en `284-292`, `runOnJS(onClose)()` en `288`), `src/components/Sheet.tsx:5-33` (no reenvía `dismissible`), `src/features/export/ExportSheet.tsx:210-213,318`, `src/features/graph/ConnectSheet.tsx:219`.

`ModalSurface` ejecuta `onClose()` al superar 96 px o 900 de velocidad, pero **no reinicia `dragY`**. `ExportSheet.handleClose()` y el `onClose` de `ConnectSheet` son no-op mientras `busy`/`busyRef` está activo, y `Sheet` ni siquiera acepta `dismissible`. Escenario: iniciar exportación (o guardar una conexión), arrastrar el asa hacia abajo → la hoja queda trasladada `dragY` px (posiblemente fuera de pantalla) y la animación de salida nunca ocurre porque `visible` sigue en `true`; el botón «Cancelar» de la exportación, el progreso, el error o el botón «Reintentar» quedan inaccesibles. El backdrop sigue capturando toques, pero solo cerrará (perdiendo el resultado) cuando el estado deje de estar ocupado.

**Arreglo:** añadir `dismissible?: boolean` a `Sheet` y reenviarlo a `ModalSurface`; pasar `dismissible={!busy}` en `ExportSheet` y `dismissible={!!busyId}` en `ConnectSheet`. Como defensa extra en `ModalSurface.pan.onEnd`, resetear `dragY` con animación si el padre no oculta la superficie (p. ej. comprobar `visible` tras un tick) o solo disparar `onClose` si la superficie es realmente descartable.

### P1 — 2. Duplicar nota desde el lienzo copia tokens de medios sin copiar adjuntos
**Dónde:** `src/features/canvas/screen/useCanvasActions.ts:430-474` (guardado en `446-451`), frente al guard correcto del editor en `src/features/editor/screen/useNoteEditorHandlers.ts:278-281`; consecuencia en `src/domain/contextPack.ts:522` y `src/features/editor/InlineMarkdownEditor.tsx:218-220`.

`duplicateNote` del lienzo escribe `body: original.body` en una nota nueva sin comprobar `referencedAttachmentIds(original.body)` ni clonar adjuntos. Los tokens `![margen](adjunto://att_…)` de la copia apuntan a adjuntos cuyo `note_id` sigue siendo la nota original: la copia muestra «Medio no disponible» (no hay `attachments` para la nueva nota), y `buildContextPack` lanza `La nota contiene un medio no disponible; corrige la referencia antes de exportar.` al exportar cualquier alcance que incluya la copia (incluso todo el espacio). Si se elimina la original, los tokens quedan colgantes.

**Arreglo:** aplicar el mismo guard que el editor (`if (referencedAttachmentIds(original.body).size > 0) { showToast('Las notas con medios adjuntos todavía no se pueden duplicar.'); return; }`) antes de `saveNote`; alternativamente clonar adjuntos/archivos y remapear tokens con `remapMediaReferences`.

### P1/P2 — 3. Las transiciones hoja→hoja vuelven a presentar dos `Modal` nativos a la vez
**Dónde:** `src/components/ModalSurface.tsx:127-170,468-482` (la salida mantiene `mounted=true` y `<Modal visible={mounted}>` durante `motion.feedback = 120 ms`), `src/features/editor/screen/sheetTransition.ts:1-17` y `src/components/ModalSurface.tsx:82-87` (la propia documentación dice que iOS rechaza/presenta mal dos modales simultáneos). Rutas concretas:
- Editor: `NoteMenuSheet.tsx:91` (menú) → `225` (plantillas) o `244` (medios retirados); `useNoteEditorHandlers.ts:215-217` (`setSheet('templates'|'note-info'|'outline')`) mientras `NoteMenuSheet`, `NoteOutlineSheet` (`NoteOutlineSheet.tsx:26`) y `NoteInfoSheet` (`NoteInfoSheet.tsx:80`) mantienen su `ModalSurface` anterior montado.
- Lienzo: `useCanvasActions.ts:168-177` (`gotoSheet`) desde `CanvasMenuSheet.tsx:43` (siempre montado en `CanvasScreen.tsx:225`) hacia Espacios/Buscar/Herramientas/Lista; `useCanvasActions.ts:562-565` (`exportWorkspace`) hacia Exportar. El menú sigue con `mounted=true` 120 ms mientras la nueva hoja monta otro `<Modal visible>` en el mismo commit.
- Confirmaciones: `DialogProvider` considera anfitriona cualquier superficie registrada mientras está montada, incluso si `visible=false` y está saliendo; un `confirm()` en esa ventana se incrusta en una superficie a punto de desmontarse (`ModalSurface.tsx:138-142,202-217`; `Dialog.tsx:151-164`).

**Arreglo:** unificar las transiciones en un solo anfitrión modal por pantalla (un `ModalSurface` cuyo contenido cambia) o pasar las aperturas por una cola que espere `onHidden`/`afterSheetClose` de la hoja actual antes de montar la siguiente (igual que ya se hace en `requestDeleteNote`, `purgeMedia`, `openConnect`, `duplicateNote` y la confirmación de limpiar boceto). Registrar como anfitriona solo la superficie realmente visible.

### P2 — 4. «Importar paquete» en el lienzo lanza el selector nativo antes de cerrar el menú
**Dónde:** `src/features/canvas/screen/useCanvasSession.ts:264-271` (`setSheet(null)` seguido de inmediato de `DocumentPicker.getDocumentAsync`), en contraste con `src/features/editor/screen/useNoteMedia.ts:235-248,278-291,433-449` y la regla de `sheetTransition.ts`.

El `DocumentPicker` es un UIViewController/actividad nativa y se abre mientras el `Modal` de `CanvasMenuSheet` sigue montado durante su animación de salida (120 ms), exactamente el caso que `afterSheetClose` evita en el editor. En iOS puede fallar la presentación o competir con la dismissal del modal. El mismo patrón ocurre en navegaciones del lienzo tras cerrar hoja (`createNoteFromMenu`, `createSketch`, `createNoteFromTemplate`, `openNote` desde Lista/Búsqueda/Herramientas en `useCanvasActions.ts:53-135,239-253,424,476-539`): conviene verificar en dispositivo o esperar a `onHidden`.

**Arreglo:** hacer que `importPack` espere el cierre real de la hoja (capturar `hadSheet`/`onHidden` o usar `afterSheetClose`) antes de `DocumentPicker.getDocumentAsync`; idealmente centralizar `await afterSheetClose` en `CanvasSheet`/acciones que abren UI nativa o navegan.

### P2 — 5. La barra de formato no aparece si hay un disparador de escritura activo
**Dónde:** `src/app/nota/[id].tsx:58-61` (`enabled` no excluye `formatOpen`), `src/features/editor/screen/EditorFooterBar.tsx:57-75` (`if (trigger) return WritingBar` antes de `EditorToolbar`), `src/features/editor/screen/useNoteEditorHandlers.ts:185-189` (`openFormat` conserva cuerpo/cursor), prioridad de atrás en `src/app/nota/[id].tsx:82-83` (`formatOpen` antes que `trigger`).

Escenario: escribir `hola /re` (WritingBar visible) → abrir menú de nota → «Formato de texto». `openFormat` cierra la hoja, enfoca el editor y marca `formatOpen=true`, pero el cursor sigue tras `/re`, el disparador sigue activo y `EditorFooterBar` devuelve `WritingBar` en lugar de `EditorToolbar`; el usuario nunca ve las herramientas de formato y el primer atrás físico consume `formatOpen` invisible (`nota/[id].tsx:82`). Ocurre siempre que el foco del editor se conserva al cerrar la hoja; también puede ocurrir con `selectedMedia` si `inputFocused` sigue true en modo fuente.

**Arreglo:** dar precedencia a `formatOpen`/`selectedMedia` sobre `trigger` en `EditorFooterBar` (o excluir `ui.formatOpen` de `enabled` en `useWritingTrigger`), y alinear la prioridad de atrás con lo que se pinta.

### P2 — 6. `writingTrigger` pierde disparadores ante puntuación seguida de letra
**Dónde:** `src/features/editor/commands.ts:28`: `if (/[\p{L}\p{M}\p{N}_-]/u.test(body.slice(end, end + 2))) return null;`.

El cambio de `end + 1` a `end + 2` (introducido en `6a43fb3`) hace que el test mire también el segundo carácter. Con `body = 'hola /res,mundo'` y cursor en `9` (tras `res`), `slice(9, 11) === ',m'` coincide con `m` y devuelve `null`; en cambio `'hola /res, mundo'` o al final de línea sí lo detecta. Cualquier puntuación seguida inmediatamente de letra (`,x`, `.x`, `)x`, etc.) suprime el menú al colocar el cursor tras un disparador existente. Verificado con `bun -e` sobre el módulo actual.

**Arreglo:** inspeccionar solo el siguiente punto de código, no dos unidades UTF‑16: p. ej.
```ts
const next = body.slice(end);
const codePoint = next.codePointAt(0);
const nextChar = codePoint === undefined ? '' : String.fromCodePoint(codePoint);
if (/[\p{L}\p{M}\p{N}_-]/u.test(nextChar)) return null;
```
(Así se sigue cubriendo un par sustituto sin capturar el carácter posterior). Añadir caso de prueba para `/res,mundo` con cursor antes de la coma.

### P2 — 7. La barra de estado se fuerza a iconos claros en modo claro sobre hojas
**Dónde:** `src/components/ModalSurface.tsx:365` (`<StatusBar style="light" />`), `src/design/tokens.ts:62` (`scrimSoft: rgba(23,23,23,0.24)`), `src/design/tokens.ts:89-90` (oscuro).

En tema claro, una hoja (`variant="sheet"`) usa `scrimSoft` (24 % negro sobre `#F7F7F7` ≈ `#C1C1C1`) en toda la pantalla, incluido el área de estado (`statusBarTranslucent`). Forzar `light` pinta los iconos blancos sobre gris claro (contraste ≈ 1.8:1), ilegibles; el `StatusBar` raíz de `_layout.tsx:104` sí usaba el esquema. Un `ConfirmDialog` con `scrimStrong` (72 %) sí necesita iconos claros, así que la corrección depende de variante/esquema.

**Arreglo:** `style={isSheet && theme.scheme === 'light' ? 'dark' : 'light'}` (o derivar de la luminosidad real del scrim); verificar en iOS/Android con hoja y diálogo en ambos temas.

### P2 — 8. `useAnnounceChange` no vuelve a anunciar el mismo mensaje tras un `null`
**Dónde:** `src/hooks/useAnnounce.ts:35-42`.

`previous.current` solo se actualiza cuando `message` es verdadero (`if (!message || message === previous.current) return;`). Secuencia `A → null → A`: en el segundo `A`, `message === previous.current` sigue siendo true y no se anuncia. Afecta a contadores de selección del lienzo (`1 seleccionada` repetido tras salir y volver a seleccionar), errores de guardado idénticos tras resolver y reproducirse, sugerencias, etc.

**Arreglo:**
```ts
useEffect(() => {
  if (message === previous.current) return;
  previous.current = message;
  if (message) announce(message);
}, [message, announce]);
```

### P2 — 9. Regresión semántica en `ChoiceChip`: opciones de radio expuestas como botones
**Dónde:** `src/components/ChoiceChip.tsx:45-49` (`accessibilityRole="button"`, `accessibilityState={{ selected, disabled }}`), usado en `src/features/canvas/RelationPopover.tsx:122-134` dentro de `accessibilityRole="radiogroup"` y en `src/features/graph/ConnectionsSheet.tsx:253-263`, donde además se eliminó el `radiogroup` y la descripción/hint accesible que tenía el `Pressable` anterior (`git show 6a43fb3 -- .../ConnectionsSheet.tsx`).

Un lector de pantalla anuncia ahora «botón, seleccionado» en lugar de «radio, marcado/desmarcado» dentro de un grupo de tipo de relación; en `ConnectionsSheet` ni siquiera hay grupo. También se perdió la descripción del tipo de relación en la etiqueta accesible de `RelationPopover`.

**Arreglo:** extender `ChoiceChip` con `role?: 'radio' | 'button'` y un `description?: string` que componga la etiqueta accesible (`${label}. ${description}`) y `accessibilityState={{ checked: selected, disabled }}` cuando sea radio; mantener `radiogroup` en `ConnectionsSheet` y pasar `role="radio"`/descripción en ambos usos.

### P3 — 10. Propiedades opcionales nuevas sin cablear
- `SketchStage.onClearSelection` (`src/features/sketch/screen/SketchStage.tsx:86,126-128,272-275`) nunca se pasa desde `SketchEditorScreen.tsx:506-524`; por tanto la acción accesible «Quitar selección» no se anuncia ni existe, aunque el resto de la navegación accesible de elementos sí está conectada (`SketchElementPanel` `elements`/`onSelectElement`).
- `NativeMediaBlock.onRemove` (`src/features/editor/NativeMediaBlock.tsx:23,54-60`) no se pasa desde `useNoteMedia.renderMedia` (`src/features/editor/screen/useNoteMedia.ts:463-478`), así que la acción accesible «Retirar medio» no aparece en los medios del editor (solo existe la herramienta visual de la barra).

**Arreglo:** pasar `onClearSelection={clearSelection}` desde `SketchEditorScreen` y `onRemove={() => detachMedia(att)}` desde `renderMedia`.

### P3 — 11. Un boceto nuevo abierto desde una nota se anuncia como «Volver al lienzo»
**Dónde:** `src/features/editor/screen/useNoteMedia.ts:451-460` (no envía `from`/`origen`), `src/features/sketch/screen/SketchEditorScreen.tsx:348-351`: con `isNew=true` y `originParam` ausente, `fromNote` es `false` → etiqueta «Volver al lienzo» e icono `chevron-down` en iOS, aunque la navegación vuelve a la nota. `openAttachment` (boceto existente, `useNoteMedia.ts:390`) sí cae por la heurística `!isNew` en «Volver a la nota».

**Arreglo:** añadir `from: 'nota'` en ambos `router.push` de `useNoteMedia` (y `from: 'lienzo'` explícito en `createSketch` de `useCanvasActions.ts:125-134` si se quiere robustez).

### P3 — 12. Sugerencias de etiqueta vacías/incompletas durante el backfill de arranque
**Dónde:** `src/features/editor/WritingBar.tsx:110-114` consulta `listTagCandidates` sin condición; `src/infrastructure/db/repositories/search.ts:55-64` lee `note_tags` directamente sin comprobar `isNoteTagsReady()` (a diferencia de `searchNotes` en la línea 134); `src/infrastructure/db/database.ts:364-371,406-415` programa `backfillNoteTags` en segundo plano y este se ejecuta como una única tarea dentro de `writeQueue`.

Tras actualizar una base existente, mientras corre el backfill (o si falla y se reintenta al siguiente inicio) escribir `#` devuelve lista vacía/incompleta; además, por estar encolado en `writeQueue`, los guardados del usuario esperan a que termine todo el recorrido de notas. No hay pérdida de datos; es una ventana de funcionalidad degradada y latencia de arranque en espacios grandes.

**Arreglo:** en `listTagCandidates`, si `!isNoteTagsReady()` usar un respaldo acotado (o devolver vacío solo si se documenta) y exponer el estado a la barra; opcionalmente trocear el backfill cediendo entre lotes (`setTimeout`/microtask) en lugar de una única tarea monótona, o mantenerlo pero documentar el bloqueo de escrituras.

### P3 — 13. Carrera al descartar una sugerencia mientras se acepta/rechaza
**Dónde:** `src/features/canvas/screen/useCanvasConnections.ts:306-339` captura `flow = suggestionFlowRef.current` antes de `await setSuggestionStatus(...)` y después escribe `nextFlow` con los elementos restantes sin comprobar si el flujo fue descartado/cambiado mientras tanto. `CanvasScreen.tsx:69` (atrás físico) permite `setSuggestionFlow(null)` aunque `suggestBusy` esté activo (el botón visual sí se deshabilita).

Si el usuario pulsa atrás durante la escritura de estado, la tarjeta de sugerencia puede reaparecer con el resto de elementos al resolverse la promesa. **Arreglo:** guardar un token/identidad del flujo (`suggestionSeqRef`) o comprobar `suggestionFlowRef.current === flow` antes de aplicar `nextFlow`; si ya no coincide, no reescribir el estado.

## Riesgos no verificables sin dispositivo

- **Presentación de modales en iOS** (hallazgos 3 y 4): confirmar en dispositivo la animación hoja→hoja (menú→plantillas/lista/estadísticas/espacios), el picker de importación desde el menú del lienzo y las navegaciones que ocurren mientras la hoja sale. También el caso de confirmación abierta sobre una hoja que se está cerrando (p. ej. cambio de espacio desde `WorkspaceSheet`).
- **Gesto atrás predictivo Android 13+** con `usePreventRemove` solo-dirty y las cadenas de prioridad de editor/boceto (incluido el conflicto `formatOpen`/`trigger` si se corrige en el orden de renders).
- **Selector de fotos/documentos y hoja de compartir** tras `afterSheetClose` (220 ms): validar en iOS con animaciones lentas/Reduce Motion y en Android con ventanas asíncronas; `ImageViewer` y `ExportSheet` presentan `shareAsync` sin cierre previo de su propio modal (depende del comportamiento de `expo-sharing` sobre el VC superior).
- **Captura de exportación del boceto** (`captureRef` + vista oculta): tiempos reales de `onPreviewReady`/`captureRef`, timeout de 10 s y `captureRef` sobre `ref` en React 19 / view-shot 6.1.1.
- **FTS5 y SQLite**: `FTS_SQL` puede fallar en builds sin FTS5 (cae a LIKE, que no normaliza mayúsculas no ASCII); el backfill/reparación de arranque debe medirse con bases grandes por el bloqueo de `writeQueue`. Verificar migración v3→v4 real con datos y `user_version=4` tras interrupción.
- **Hápticas Android**: `performAndroidHapticsAsync` con constantes (`Segment_Tick`, etc.) según versión de Android; el fallback clásico ignora el ajuste del sistema.
- **Accesibilidad real**: VoiceOver/TalkBack sobre `ModalSurface` (foco inicial/restauración), `AnchoredPopover` no modal, `ChoiceChip`/radio, nuevas listas de elementos del boceto, Dynamic Type 200 %, áreas seguras en horizontal y foco visible con teclado externo.
- **Estado de barra de estado**: comprobar el contraste real de iconos en iOS/Android con hoja abierta en tema claro/oscuro tras el arreglo propuesto.

## Qué se comprobó

- **Comandos:** `git -C .. diff --stat 8cd78f8..HEAD` (220 archivos, +38 440 / −6 957); `npm run typecheck` limpio; `npm test` → **773 pass / 0 fail**, 9060 `expect()`, 57 archivos (el conteo subió respecto a la ejecución inicial de 750/56 porque otro agente añadió pruebas durante la revisión). Verificación puntual con `bun -e` de `writingTrigger('hola /res,mundo', …)` → `null`.
- **Revisión de código (archivos actuales, no solo diff):**
  - `components/`: `ModalSurface`, `dialogHost`, `Dialog`, `ConfirmDialog`, `Sheet`, `CenteredModal`, `Toast`, `BusyOverlay`, `FloatingPanel`, `TextField`, `Checkbox`, `RadioRow`, `ChoiceChip`, `StatTile`, `SectionLabel`, `ModalHeader`, `buttons`, `interaction`, `ErrorBoundary`, `Icon`.
  - `canvas/screen/*`: sesión/seq de espacio, cámara, escena/rutas, acciones (duplicar, alinear, plantillas, eliminar, localizar, stats), conexiones (preview UI-thread, sugerencias, arreglo), gestos, overlays, sheets, menú, stats; `CanvasOverlays`, `EdgesLayer`, `NoteNode`, `RelationPopover`, `layout`, `spatial`, `arrange`.
  - `editor/screen/*`: `useNoteDocument` (bloqueo solo sucio, cola de guardado, historial, borrador, borrado), `useNoteEditorHandlers` (enlaces, plantillas, duplicar, back), `useNoteMedia`, `useWritingTrigger`, `useEditorKeyboard`, `useEditorUiState`, `EditorHeader/Banners/FooterBar/Loading`, `NoteEditorBody`, `NoteMenuSheet/Info/Outline`, `ImageViewer`; `InlineMarkdownEditor`, `MarkdownPreview`, `WritingBar`, `commands`, `liveMarkdown`, `documentOperations`, `anchorRecovery`, `sourceRanges`, `NativeMediaBlock`, `EditorToolbar`.
  - `sketch/screen/*`: `useSketchDocument` (limpiar + deshacer, drain de persistencia, descarte), `useSketchBackGuard`, `useSketchExport` (timeouts de preview/captura/share), `useSketchGestures` (lote de borrador/movimiento, cancelación), `useSketchInstruments`, `useSketchViewport`, `SketchEditorScreen/Header/Stage/ToolsBar/ElementPanel/PrecisionPanel`, `liveInk`, `SketchPreview`.
  - `infrastructure/db/*`: migración v4 y apertura/lectura WAL, `replaceNoteFts`/`replaceNoteTags`/mapa FTS/reparación incremental, `saveNote` y estados de medios, `deleteNote`, espacio/`deleteWorkspace`, `searchNotes` (FTS/tag/LIKE), `listTagCandidates`, sugerencias, aristas, restauración de paquetes, bocetos.
  - `features/tools/*`, `features/export/*`, `packService`, `application/attachments`, `fileStore/filePolicy`, `features/graph/*`, `features/search/*`, `features/outline/*`, `hooks/*`.
- **Búsquedas:** sin `TODO/FIXME/HACK/@ts-ignore/as any` en `src/`; sin ciclos de importación evidentes entre capas (los tipos de vuelta se importan con `import type`/se borran en tiempo de ejecución). Las pruebas existentes no cubren los gestos de arrastre de `ModalSurface`, el duplicado de medios desde el lienzo ni `writingTrigger` ante `,letra`.
