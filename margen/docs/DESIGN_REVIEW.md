# Revisión de diseño — Margen

Fecha: 2026-12-16 · Auditoría de solo lectura contra `DESIGN.md` y `goal.txt`.
Alcance: `src/design/tokens.ts`, `src/design/theme.ts`, `src/components/*`, `src/features/*/screen/*`, hojas de search/outline/export/workspaces/graph, editor y sketch. Sin cambios de código.

## Veredicto

**Lo que ya está a nivel del listón:** superficies planas (sin sombras, gradientes, blur ni cristal en `src/`); notas de papel con `noteSurface`/`noteHairline`, sin borde de control (`NoteNode.tsx:230-231`); composición editorial de 5 clases que deja fragmentos y medios sueltos sobre la página (`composition.ts:270-309`); editor que parece página en blanco: una sola columna de 720, 24 de margen, cuerpo 17/26 y toda la chrome oculta al leer o perder foco (`toolbarPolicy.ts:4-11`, `NoteEditorBody.tsx:96`); una sola fila contextual y una sola barra de escritura; azul reservado a foco, enlaces, selección y sugerencia IA, con motivo textual y tono honesto (`CanvasOverlaysHost.tsx:84-90`); kit modal coherente con `ModalSurface`, Reduce Motion y áreas seguras; voz breve, en tú, sin eslóganes.

**Brecha principal:** el sistema de tokens todavía se rompe en las pantallas. Cada hoja reinventa fila, checkbox, radio, chip, sección, banner y estado vacío con medidas y radios distintos (4/5/6/8/10/12/16/20/22). El resultado no es ruido decorativo, sino **inconsistencia de retícula y densidad**: el lienzo se siente editorial y calmado; las hojas, el sketch y algunos estados de error se sienten como una app distinta. Los tres mayores riesgos concretos son el encabezado del editor en 320 dp, los estados deshabilitados con opacidad global y la falta de un kit compartido de controles.

## Evaluación por criterio

| Criterio | Estado | Evidencia |
|---|---|---|
| Contenido > controles · revelación progresiva | Bueno en lienzo/editor; mejorable en sketch y menús | `CanvasTopBar.tsx:34-48` (espacios solo si >1); `EditorFooterBar.tsx:59`; `SketchToolsBar.tsx:115-141` muestra 11 herramientas + zoom; `CanvasMenuSheet.tsx:35-69` tiene 11 filas con descripción |
| Jerarquía y tipografía | Buena base, roles dispersos | `tokens.ts:133-148`; pero hay overrides `fontSize` en 14 sitios y `canvasHint` (`tokens.ts:147`) sin uso |
| Monocromo + acento restringido | Cumple | `tokens.ts:39-91`; acento solo en selección/enlace/IA/guía (`EdgesLayer.tsx:481-520`, `SketchStage.tsx:285`) |
| Hairlines y superficies | Cumple en general | Popovers usan `controlBorder` 1 px (`CanvasOverlays.tsx:55,288`), más pesado que hojas (`ModalSurface.tsx:317`)/notas |
| Estados pressed/selected/disabled | Inconsistente | Pressed anulado en la barra superior del lienzo; disabled con `opacity:0.45` en 2 sitios; activos con 2–3 señales simultáneas |
| Overlays coherentes canvas/editor/sketch | Parcial | Mismo tipo de relación se elige de 3 formas (`RelationPopover.tsx:81-109`, `ConnectSheet.tsx:211-249`, `ConnectionsSheet.tsx:251-283`); 5 componentes de cabecera distintos |
| Motion | Disciplinada | 120–200 ms con `useReducedMotion` en `ModalSurface.tsx:75-114`, `ImageViewer.tsx:36-60`, `_layout.tsx:109-116`; sin animación decorativa |
| Voz y tono | Buena, con sinónimos sueltos | «No se guardó» / «No se pudo guardar» / «Sin guardar»; «Volver» / «Volver al lienzo» |
| Pantallas pequeñas / tablet / oscuro / safe areas | Pendiente | Ver «Bugs probables» |

## Hallazgos concretos

**Tokens, tipografía, espaciado y radios**
- `EditorBanners.tsx:41` (radio 10), `CanvasOverlaysHost.tsx:169-181` (10/12), `WorkspaceSheet.tsx:382-395` (12), `CanvasOverlays.tsx:289-316` (12/16/22), `SearchSheet.tsx:185` (6), `SketchToolsBar.tsx:211-221` (6): deberían salir solo de `radius` (`tokens.ts:103-111`); si se quiere tarjeta flotante, añadir `radius.card = 12` y usarlo.
- Overrides de `fontSize`/`lineHeight` fuera de tokens: `CanvasOverlaysHost.tsx:60` (16 en vez de `canvasHint`), `:73` (21), `EditorLoading.tsx:19` (20), `OutlineSheet.tsx:135,165` (15/16), `ConnectionsSheet.tsx:237` (16), `SearchSheet.tsx:51` (lineHeight 20), `EditorToolbar.tsx:78` (17), `SketchPrecisionPanel.tsx:363` (16), `EdgesLayer.tsx:516,531-538` (12/10.5, uppercase inline).
- Espaciado literal fuera de la retícula 4: `EditorBanners.tsx:40-41` (10/10/12/16), `CanvasOverlaysHost.tsx:174-181` (6/10/12/20/24), `ExportSheet.tsx:515-534` (6/8/10/12), `WorkspaceSheet.tsx:390-395` (14/10), `WritingBar.tsx:158`, `NoteNode.tsx:313-323`, `ModalSurface.tsx:333` (56), `EditorHeader.tsx:68` / `SketchHeader.tsx:108` (52).
- `NoteEditorBody.tsx:43,96` usa 720/24/24 literales existiendo `layout.maxReadingColumn` y `layout.editorPadding`; `SketchToolsBar.tsx:201` repite 720; `WritingBar.tsx:155` sí usa `layout`.
- Ancho de columna: el editor cumple 720; los paneles de sketch (`SketchPrecisionPanel.tsx:71-81`, `SketchElementPanel.tsx:41-50`) no tienen `maxWidth`, así que en tablet se estiran de borde a borde.

**Densidad y control**
- `SketchToolsBar.tsx:122-165`: 11 herramientas + cuadrícula/medir/transportador + −/+ + ajustar en un scroller horizontal con indicador visible. Contradice la fila compacta con secundarias plegadas (`DESIGN.md:545`).
- `NoteMenuSheet.tsx:72`: «Formato de texto» no tiene icono; el texto queda a la izquierda mientras el resto de filas se alinean tras el icono de 22+12.
- `CanvasMenuSheet.tsx:66-67`: «Zoom actual: X %» repetido en Alejar y Acercar; 11 filas con descripción hacen la hoja larga y administrativa.
- `CanvasOverlaysHost.tsx:79-153`: sugerencia, mover y selección son tres tarjetas flotantes distintas con el mismo lenguaje; comparten patrón pero no componente.
- `CanvasOverlaysHost.tsx:156-161` y `nota/[id].tsx:102-109`: overlay de trabajo duplicado con estilos distintos (radio 12, padding 24/20 vs 24/12).
- `useCanvasActions.ts:377-386`: las estadísticas de nota se muestran como párrafo corrido dentro de un aviso; pide una hoja o fila de tiles etiquetados (`palabras`, `caracteres`, `lectura`, `tokens`, `conexiones`).

**Bugs probables**
- **Pressed muerto en barra superior:** `CanvasTopBar.tsx:56,65` pasa `style={{backgroundColor:c.canvas}}` a `IconButton`; `buttons.tsx:95-109` lo aplica después del fondo `pressed`, así que Buscar y Menú no muestran feedback al pulsar. Usar `variant="canvas"` (ya existe) y quitar el estilo inline, o invertir el orden en `IconButton`.
- **Desborde en 320 dp Android:** `EditorHeader.tsx:44-58,68-69` con undo/redo = 4×48 + slot fijo 88 + padding 32 + gaps 24 = 336 px. Quitar el ancho fijo del slot (o reservar solo con texto) y ocultar undo/redo tras `<360` o con `numberOfLines`/título ausente.
- **Safe areas horizontales:** `CanvasOverlaysHost.tsx:171,175` y `CanvasOverlays.tsx:304` solo usan `paddingHorizontal: 20`; en paisaje con notch las tarjetas inferiores y el hint pueden quedar bajo el recorte. Aplicar `paddingLeft: Math.max(insets.left, 20)`/derecho, como ya hacen `SketchToolsBar.tsx:109-110` y `ModalSurface.tsx:238,280-281`.
- **Toast a altura fija:** `Toast.tsx:165` usa `bottom + 78` tanto en lienzo (sin barra) como en editor/sketch; en lienzo flota innecesariamente alto y en paisaje compite con las tarjetas de mover/selección.
- **Safe area inferior del editor:** `NoteEditorBody.tsx:43` suma `insetsBottom` además del padding de la barra contextual; con teclado oculto y toolbar visible puede duplicar aire inferior; unificar con `bottomInset` que ya calcula `useEditorKeyboard`.
- **Texto ampliado:** `EditorToolbar.tsx:78` y `MarkdownPreview.tsx:75` desactivan `allowFontScaling`; `spanStyle.ts:8` oculta delimitadores con `fontSize: 1`; `PopoverRow` (`CanvasOverlays.tsx:103`) y varios `numberOfLines=1` truncan etiquetas de acción con texto grande. `RowAction`/botones sí permiten wrap: mantener ese patrón.
- **Modo oscuro:** los tokens cubren casi todo; `SketchPreview.tsx:30-33` solo usa hex fijos para exportar PNG (correcto); las hojas y `EdgesLayer` usan `c.canvas` para etiquetas. El riesgo real son las opacidades `0.45` (`CanvasOverlays.tsx:302`, `ExportSheet.tsx:535`) que bajan el contraste de texto deshabilitado por debajo de lo que ya garantizan `disabledText`/`disabledIcon`.
- **ExportSheet en 360/320:** `ExportSheet.tsx:462-479` pone dos botones con icono lado a lado (`flex:1`); con texto al 200 % quedan muy justos. Aplicar el apilado condicional de `ConfirmDialog.tsx:41-43` (`width < 360`).
- **Relación en hoja:** `RelationPopover.tsx:33-34,152-162` fija 264×354 y chips de 48 %; en 320 funciona, pero el mismo selector de tipo en `ConnectionsSheet` envuelve libre y en `ConnectSheet` es lista vertical. Un solo `EdgeTypeControl` eliminaría la divergencia.

## 10 mejoras de mayor impacto

| # | Archivo:línea | Antes → Después |
|---|---|---|
| 1 | `canvas/screen/CanvasTopBar.tsx:56,65` + `components/buttons.tsx:101-108` | `style={{backgroundColor:c.canvas}}` anula pressed y el borde `canvas` → usar `variant="canvas"`, borrar el inline y dejar que el estado de pulsado se aplique al final. |
| 2 | `editor/screen/EditorHeader.tsx:44-58,68-69` | Slot fijo de 88 px + 4 botones desbordan en 320 Android → estado sin ancho reservado (absoluto o condicional) y undo/redo plegados en pantallas estrechas; `insets.top` ya lo pone la ruta, mantener. |
| 3 | `components/CanvasOverlays.tsx:302` · `export/ExportSheet.tsx:535` | `opacity: 0.45` sobre filas con texto → usar `c.disabledText`/`c.disabledIcon` y fondo `c.subtle`; cumple `DESIGN.md:163`. |
| 4 | `outline/OutlineSheet.tsx:124-127,201` · `export/ExportSheet.tsx:361-363,522` · `graph/ConnectSheet.tsx:211-249,369-376` · `workspaces/WorkspaceSheet.tsx:248-336,380-389` · `canvas/RelationPopover.tsx:81-109` | Checkbox 22/5, radios 18/20 y chips 44/48 con tres estilos → crear `Checkbox`, `RadioRow`, `ChoiceChip` y `SectionLabel` en `components/`; unificar 22×22 radio 6 y caja táctil 44/48. |
| 5 | `design/tokens.ts:103-111,133-148` + focos listados arriba | Radios 10/12/16/22 y `fontSize` ad hoc → añadir `radius.card=12`/`radius.pill=999`, usar `canvasHint`, `caption`, `label`, `rowLabel`; prohibir overrides de `fontSize` salvo tokens nuevos; añadir un test que grep-ee literales de radio/tamaño en `features/`. |
| 6 | `editor/EditorToolbar.tsx:104-123` · `editor/WritingBar.tsx:143-159` | Toolbar de ancho completo con inner 720; WritingBar de 720 centrado con hairline que se corta en tablet y radio 8 en iOS/12 en Android → extraer `ContextBar` (superficie full-bleed + columna 720) y un solo radio; eliminar la rama `ios ? control : lg`. |
| 7 | `sketch/screen/SketchToolsBar.tsx:115-141,199-224` | 11 herramientas + zoom visibles y scrollbar → fijar las 6 base + ajustar; mover medir/transportador/cuadrícula a un control «Más»/panel de precisión; eliminar `showsHorizontalScrollIndicator` si cabe o dejarlo solo cuando desborde. |
| 8 | `canvas/screen/CanvasOverlaysHost.tsx:79-181` · `canvas/CanvasOverlays.tsx:263-316` · `app/nota/[id].tsx:102-109` · `components/Toast.tsx:165` | Cinco tarjetas flotantes y overlay de trabajo duplicados, insets horizontales ignorados y toast a +78 → `FloatingPanel`, `BusyOverlay` y `BottomHint` compartidos con insets laterales; toast con offset por contexto (`insets.bottom + 12` en lienzo). |
| 9 | `sketch/screen/SketchPrecisionPanel.tsx:25-86,349-367` · `sketch/screen/SketchElementPanel.tsx:41-51,144-153` | `NumField` y `PanelShell` duplicados y sin columna máxima → `SketchPanel` con `maxWidth: layout.maxReadingColumn` y `NumberField` basado en `TextField` (foco visible, label token); un solo bloque de estilos. |
| 10 | `canvas/screen/useCanvasActions.ts:377-386` · `editor/screen/EditorHeader.tsx:38` · `editor/screen/EditorBanners.tsx:22` · `sketch/screen/SketchHeader.tsx:36` · `sketch/screen/SketchEditorScreen.tsx:276` · `editor/screen/EditorLoading.tsx:25` · `canvas/screen/CanvasMenuSheet.tsx:66-67` | Estadísticas como párrafo y 4 sinónimos de guardado/volver → hoja/fila de 5 tiles (`StatTile`) con `noteStats`; copia única: «No se guardó», «Volver al lienzo»; descripción de zoom solo en una fila o un control segmentado −/+. |

## Notas de implementación para la próxima ola

- Priorizar 1–3 (bugs de estado/desborde) y 4–5 (kit + tokens): desbloquean casi todo lo demás sin tocar comportamiento.
- No introducir nuevos colores ni sombras; todos los estados pueden resolverse con los tokens actuales (`disabledText`, `disabledIcon`, `subtle`, `controlBorder`).
- Mantener `NoteNode`/`composition.ts` intactos: son la parte más lograda y cumplen «el contenido decide la forma».
- Al compartir componentes, conservar `accessibilityRole`, `accessibilityState`, `accessibilityLiveRegion` y objetivos 44/48 que hoy ya están bien resueltos en cada pieza; moverlos al componente común, no duplicarlos.

## Verificación

- `npm run typecheck`: limpio (0 errores).
- `bun test tests/unit/design-contrast.test.ts tests/unit/redesign.test.ts`: 42 pruebas, 0 fallos.
- No se ejecutaron capturas en dispositivo/emulador ni pruebas visuales; los hallazgos de 320 dp/tablet/oscuro son análisis de código, no evidencia de dispositivo.
