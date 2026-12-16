# Quality gates de Margen — experiencia espacial

No confundir ausencia de controles con calidad. Una modificación de diseño debe demostrar que preserva el contenido, la interacción y la memoria espacial. No declarar métricas sin ejecución y evidencia.

## Escenarios de aceptación

| Escenario | Criterio verificable |
|---|---|
| Inicio vacío | Una hoja blanca, selector de espacio y acceso a acciones; sin barra de navegación ni adornos. |
| Composición | Capturas con una palabra, frase, párrafo, encabezado explícito, código, imagen y boceto; verificar jerarquía, alineación y ausencia de recortes accidentales. |
| Zoom | El centro de cada nota no se mueve al alternar nivel de detalle; evaluar legibilidad, histéresis y densidad cerca de los umbrales. |
| Conectar | Pulsar prolongadamente, arrastrar desde el punto visible y soltar; no abrir un formulario intermedio. Tocar la ruta realmente dibujada selecciona esa relación. |
| Mapa denso | 20 notas conectadas a una idea, obstáculos, cruces, rutas fuera de viewport y movimiento; revisar distribución de puertos y estabilidad. |
| Documento | Texto → imagen → texto → boceto → texto; editar, insertar entre bloques, redimensionar y verificar orden tras cerrar y reabrir. |
| Export/import | Comparar texto exacto, orden, tamaños y contenido de archivos tras exportar e importar. Verificar también paquetes antiguos. |
| Historial | Deshacer/rehacer texto, formato, escala y, cuando exista soporte, inserción/borrado multimedia. No simular undo de una operación irreversible. |
| Dibujo | Lápiz, cancelación de gesto, regla trasladable, compás cruzando 360°, zoom, edición y restauración de elementos. |
| Accesibilidad | VoiceOver, TalkBack, texto ampliado, teclado externo, alternativa sin arrastre, tamaño táctil 44 iOS/48 Android. |
| Modo oscuro | Contraste de texto, controles, conectores, media y bocetos; colores originales del documento no se modifican. |
| Movimiento | Interrumpir pan, pinch y transiciones. Reduce Motion desactiva movimientos no esenciales. |

## Evidencia requerida para cada PR visual

- Capturas reales antes/después, misma nota, dispositivo, tema, tamaño de letra y zoom.
- Video corto de las interacciones afectadas; incluir al menos un caso de cancelación.
- Resultado de npm ci, npm run typecheck, npm run lint y npm test desde margen/.
- Para rendimiento: dispositivo/OS, corpus, versión, warm/cold, número de iteraciones, p50/p95, jank y memoria. Objetivo inicial: 16.7 ms/frame, no promesa de cumplimiento.
- Para integridad: pruebas de regresión y caso de restauración real. Cualquier pérdida de datos bloquea merge.

## Backlog técnico explícito

1. P0: editor nativo WYSIWYG, selección/IME y round-trip completo; evaluación de dependencias compatible con Expo SDK fijado.
2. P0: modelo de operaciones documentales con undo/redo de medios y retención segura de archivos.
3. P0: motor de rutas con asignación de puertos y geometría compartida, detección de cruces y transición de ruta sin saltos.
4. P1: zoom con histéresis, representación legible y preview vectorial de sketches en el lienzo.
5. P1: recuperar incrementalmente notas/aristas por viewport desde SQLite; evitar carga completa de grafos grandes.
6. P1: instrumentación de tinta y gestos, validación de modos claro/oscuro y accesibilidad.
7. P1: corpus 1k/10k/100k/1M, pruebas de memoria, consultas, arranque y exportación. No afirmar soporte a millones de notas sin medición.

IA contextual queda fuera de esta etapa. El diseño se evalúa sobre la experiencia actual, no sobre funcionalidades futuras.

## Retención de medios (SQLite V2)
- Insertar, retirar, redimensionar y mover son cambios reversibles durante la sesión del editor. El historial no se conserva al cerrar la nota.
- Una retirada conserva el archivo y registra su ausencia junto con el cuerpo de la nota. No se vuelve a insertar automáticamente al refrescar o reabrir.
- Medios retirados: recuperación explícita al final de la nota o eliminación definitiva con confirmación. La eliminación definitiva borra el archivo y reinicia el historial de la nota. No hay limpieza automática de medios retirados.
- Los paquetes de contexto contienen el documento activo, no los medios retirados ni el historial. No son una copia de seguridad integral del dispositivo.
- QA obligatorio: migración desde V1, interrupción durante guardado, undo antes del debounce, redo, cerrar/reabrir, modo fuente, retirada de boceto, recuperación y exportación sin medios retirados.

## Historial de operaciones (sesión)
- Una operación registra un reemplazo contiguo del Markdown canónico y sus selecciones antes/después. Deshacer y rehacer no pasan por un renderizador.
- Se agrupan inserciones contiguas y borrados adyacentes del mismo tipo durante escritura (intervalo entre ellos de hasta 700 ms). Formato, inserción/retirada/recuperación/movimiento/escala de medios y recuperación de tokens pendientes crean pasos independientes. Una pausa, pérdida de foco o deshacer/rehacer cierra la agrupación.
- Máximo 100 grupos y presupuesto blando de 2 millones de unidades UTF-16 en los fragmentos almacenados: el último cambio se conserva aunque supere el presupuesto. No representa memoria medida. No se guardan 100 copias completas del documento; un cambio extenso aún puede abarcar gran parte de él.
- Si el origen no coincide con la versión conocida, se invalida el historial para no aplicar deltas a un documento diferente. El cierre de nota y purga de medios reinician el historial.
- En eventos de escritura la selección posterior se infiere del final del reemplazo; los eventos nativos y las secuencias IME pueden producir selecciones o agrupamientos distintos de los esperados. Aún no se certifica IME ni historial entre sesiones.

## P0 WYSIWYG: evaluación de dependencia (2026-12-15)
Candidato para una prueba aislada: `react-native-enriched-markdown@1.2.0`. Expo 58 / React Native 0.88.2 encajan en la matriz publicada; esto no demuestra compilación ni comportamiento en nuestros dispositivos. Es un componente nativo no incluido en Expo Go, y su editor serializa Markdown desde un estado nativo no controlado; las posiciones del texto visible no equivalen a offsets de Markdown. No admite edición de código en línea, bloques de código, tablas ni listas de tareas. No sustituir el editor de Margen directamente ni transformar los tokens `adjunto://` en imágenes gestionadas por otra librería.

Antes de adoptar:
1. Rama experimental, instalación mediante `npx expo install react-native-enriched-markdown@1.2.0` y development builds separados iOS/Android; mantener sin dependencia el editor actual hasta validar.
2. Corpus: texto vacío, énfasis y listas, Markdown escapado, espacios finales, CRLF/LF, código inline/fences, tablas, enlaces, notas RTL, Unicode compuesto, tokens de imagen/archivo/boceto y documentos importados. Abrir/cerrar sin editar debe preservar todos los bytes. Editar una región debe dejar intactas todas las demás.
3. Selección bidireccional offsets visuales ↔ Markdown; cursor en símbolos repetidos, selección de palabras con formato y cambios de bloque. Imitar la barra de formato con comandos nativos, no inyectar marcadores en offsets visuales.
4. Mantener fragmentos incompatibles en modo fuente o renderización nativa existente; nunca guardar una representación que descarte sintaxis. Validar composición IME (teclados ES/EN, CJK, acentos, autocorrección, dictado), selección, pegado y undo/redo. Evitar dos historiales en competencia: definir una autoridad para el documento y conversión de operaciones.
5. Verificar persistencia/reinicio, exportación, modo oscuro, VoiceOver/TalkBack, teclado físico, rendimiento y regresiones de media. Si una prueba de integridad falla, NO-GO para merge.
6. Fuentes: https://docs.expo.dev/guides/editing-richtext/ · https://docs.swmansion.com/enriched-markdown/misc/compatibility/ · https://docs.swmansion.com/enriched-markdown/introduction/supported-features/ · https://docs.swmansion.com/enriched-markdown/react-native/api-reference/enriched-markdown-text-input/ · https://docs.swmansion.com/enriched-markdown/react-native/basics/installation/

## Interfaz contextual del editor
- Una fila de instrumentos: escritura, formato o medio seleccionado. Formato sustituye la fila de escritura; lectura y papel sin foco no muestran herramientas. Deshacer/rehacer están al alcance en el encabezado cuando existe historial.
- Selección de medio no añade filas al flujo del documento. Acciones de abrir, mover, continuar y retirar viven en la misma barra; redimensionamiento sigue en el objeto. La barra tiene salida siempre visible y desplazamiento horizontal cuando no caben los controles. Objetivos táctiles 44/48 y etiquetas accesibles.
- QA nativo: documento mixto en 320/360/430 dp y tablet, fuente ampliada, teclado visible/oculto, formato, selección/deselección, cambios de tamaño, undo/redo, TalkBack/VoiceOver. Verificar que la selección no cambia el tamaño ni la posición relativa de bloques; el viewport puede reducirse cuando aparece la barra. No se afirma WYSIWYG.

- El bloque activo y la vista de lectura comparten el espaciado de flujo; encabezados aislados conservan su escala y código aislado conserva monoespaciado al editar. El Markdown del bloque activo sigue visible. Los medios conservan su identidad React al cambiar el foco entre bloques. Verificar transiciones y altura en dispositivo (no se garantiza igualdad píxel a píxel).

## Instrumentos de dibujo: superficie compacta
- Encabezado fuera del área táctil de tinta, controles sin círculos de contorno. Fila directa de seis instrumentos, zoom accesible al desplazar la fila y ajuste de vista fijo. Selección por icono, indicador y estado accesible. No añadir paleta fuera del modo de boceto.
- Regla y compás muestran medida, ajuste numérico opcional y confirmación en la misma fila cuando el ancho lo permite; valores y ayuda solo al solicitarse. Selección de geometría no expande automáticamente el formulario. Los controles pueden envolver con texto ampliado. Mantener errores visibles y todos los valores editables.
- La geometría de ajuste y zoom usa la región de dibujo real, sin volver a descontar el encabezado. Los paths de tinta y geometría confirmadas se calculan al cambiar los datos, no en cada actualización del trazo vivo. No afirmar latencia nativa medida.
- QA: 320/360/430 dp, orientación horizontal, teclado de valores, escala de texto, cambio de herramienta sin trazo activo, cancelar/confirmar, centro de zoom, errores de guardado, lector de pantalla y exportación sin controles. Comparar captura de regla/compás cerrado y abierto.

## Búsqueda espacial
- Acceso directo en el encabezado del lienzo, sin barra nueva; deshabilitado durante selección, movimiento y conexión. Resultado editorial con extracto cercano a una coincidencia y acción independiente de localizar. Centrar y señalar temporalmente el nodo sin abrirlo. Mantener la opción de abrir nota y recuperar su ubicación. Rechazar resultados de otro workspace, invalidar respuestas al cambiar consulta durante debounce y deduplicar páginas sin alterar offset SQL. QA: escritura rápida, borrar, cerrar/reabrir, paginación, nota eliminada, cambio de espacio, texto ampliado, lector de pantalla y cámara a zoom bajo. Búsqueda sigue siendo textual local, sin embeddings.

## Estado verificado final (2026-12-16, cierre de identidad y conectores)

Comprobaciones ejecutadas desde `margen/` en Windows, sin build nativo ni dispositivo físico (sustituyen al corte anterior de la misma fecha):

- `npm test` (`bun test tests/unit`): **895 pruebas en 66 archivos, 0 fallos** (10 411 aserciones).
- `npm run typecheck` (`tsc --noEmit`): **0 errores** (salida vacía, código 0).
- `npm run lint` (`expo lint`): **0 errores; 0 advertencias**.
- `npx expo-doctor`: **20/20** comprobaciones sin avisos.
- Exportación de bundles Metro/Hermes en `dist/verification/`: `metadata.json`, bundles `_expo/static/js/ios/*.hbc` y `_expo/static/js/android/*.hbc` y assets (36 archivos, ~11 MB). Confirma que ambos bundles compilan; no es un build nativo. Los APK previos de `dist/` no se recompilaron en esta ronda.
- Benchmarks de dominio: [`BENCHMARKS.md`](BENCHMARKS.md) (escritorio, datos sintéticos; no mide SQLite, render ni dispositivo).
- Resolución de hallazgos de auditoría respecto al código actual: [`AUDIT_RESOLUTION.md`](AUDIT_RESOLUTION.md) (lectura estática, sin dispositivo).

### Implementado y cubierto por pruebas automáticas

- Núcleo y persistencia: schema v4 (migraciones, FTS5 + `notes_fts_map`, `note_tags`), integridad referencial/cascadas, planes de consulta, mappers y repositorio (`bun:sqlite` en memoria), `filePolicy` y round-trip del Context Pack.
- Editor: formato en vivo, comandos `/`, rangos/anclas, historial por deltas, medios, borrador, toolbar, plantillas (catálogo de 8 e `insertTemplate`), `noteTools` (fecha/estadísticas/iconos) y utilidades de conocimiento (`noteStats`, `buildTagIndex`, `extractBacklinks`, `findDuplicates`, `outlineFromBody`).
- Lienzo y herramientas: `arrangeInGrid`/`gridColumnsForViewport`, layout/spatial/rutas/puertos, composición editorial, popovers, `toolsPresentation` (resumen, etiquetas, duplicados, plantillas, formato es-ES) y contrato estático de `ToolsSheet`.
- Boceto: geometría, regla/compás, `sketchTools` (medir, transportador, cuadrícula/snap), `LiveInkStore`, viewport/exportación, presentación y revisión atómica.
- Shell y plataforma: `app.json` (splash claro/oscuro, permisos bloqueados, backup, plugins, assets de marca), arranque idempotente, `ErrorBoundary`, `usePreventRemove` condicional en nota/boceto, `useHardwareBack`, anuncios `useAnnounce`, hápticas seguras con mapeo Android (`recovery-haptics`).
- Splits de arquitectura completados: `features/canvas/screen/*`, `features/editor/screen/*` y `features/sketch/screen/*`; `infrastructure/db/repositories/*` tras la fachada `repository.ts`; rutas delgadas; kit de diálogos/menús en `components/` (incluido diálogo anidado dentro de `ModalSurface` vía `dialogHost`) sin usos de `Alert.alert` en `src/`; kit compartido (`Checkbox`, `RadioRow`, `ChoiceChip`, `SectionLabel`, `StatTile`, `FloatingPanel`, `BusyOverlay`, `useAnnounce`).
- **Design e identidad (esta ronda):**
  - *Conectores* (`connector-visual.test.ts`, `port-allocation.test.ts`, `canvas-layout.test.ts`): puertos distribuidos por cara (16–32 u, margen 18, ancho útil con >6), controles de curva 24–110 u (`controlDistance`), enrutado con holgura 14 u y radio 12 u, trazo 1.25/2 px con opacidad base 0.9 (0.82 compacto, 0.86 denso con ≥80 rutas), chevron abierto 10.5 × 4.8 u con retroceso 0.8 u y marcador +0.35, puntos sólidos de 2.75 u sin contorno y semántica por tipo (simétrica: ambos extremos; dirigida simple: solo origen; referencia mutua: ninguno).
  - *Sugerencia local* (`graph-suggestions.test.ts`, `redesign.test.ts`): línea discontinua azul con punta abierta y punto en el origen, píldora y panel «Sugerencia local», aviso «Motor local por palabras clave · revisa antes de conectar», anuncio accesible honesto; sin lenguaje de IA ni certeza.
  - *Lentes de pensamiento* (`lens-presentation.test.ts`): `evaluateLens` puro con Explorar/Preguntar/Relacionar/Recordar/Enfocar; solo énfasis (notas `highlight`/`muted`, aristas azul 1.5 px o atenuadas 0.18), sin mover notas/cámara/selección ni desmontar nodos; `LensPill`/`LensSheet` con `radiogroup`, 44/48, pista con «Salir», un anuncio con `useAnnounceChange`, atrás/Escape sale primero de la lente; en `overview` se desactiva el énfasis visual.
  - *Desprender pensamiento* (`detach-thought.test.ts`): `buildDetachedThought` y `detachedPlacement` (48 u a la derecha, ancho 272), `DetachActionBar` sobre la selección y acción equivalente en `NoteMenuSheet`; la fuente no cambia, la nota hija enlaza con `nota://` y el toast «Pensamiento desprendido.» ofrece «Deshacer»; sin tabla de anotaciones (esquema v4).
  - *Naturalezas de nota* (`note-natures.test.ts`): `detectNoteNature`/`composeNote` con `question` (marca `?`), `quote` (cursiva, peso 500, sin tracking, papel) y `list` (peso 500); precedencia cita > lista > pregunta; código y medios siempre estándar; `NoteNode` aplica marca, cursiva y filete y anuncia «Pregunta.»/«Cita.». Brecha conocida: `comp.surface` aún no se consume en `NoteNode`.
  - *Continuidad de apertura* (`enter-transition.test.ts`): `useCanvasActions.openNote` pasa `originX/Y/W/H`; `parseOriginRect`/`originTransform`/`enterTransformAt`/`enterOpacityAt` con `ENTER_DURATION_MS = 220` y opacidad 0.4→1; `EnteringPage` no bloquea foco, teclado ni primer carácter; Reduce Motion y origen inválido muestran directo.
  - *Movimiento M3* (`motion-tokens.test.ts`): `src/design/motion.ts` con `timingConfig`/`motionTiming`/`motionSpring`/`springConfig` y tokens `motionCurves`/`motionDurations`/`springs` (`mass: 1`); Reduce Motion cae a 1 ms lineal; adoptado en `ModalSurface`, `Toast` e `ImageViewer`.

### Requiere verificación en dispositivo/nativo (no certificado aquí)

- Builds reales iOS/Android (development build/release): splash claro/oscuro, arranque, `ErrorBoundary` forzado, permisos de fotos, manifiesto fusionado/ATS, `allowBackup`/D2D/iCloud, esquema `margen://`, icono adaptativo y assets de marca en launcher/splash.
- Diálogo anidado sobre hoja en iOS (no debe fallar la presentación de modales), cierre de hoja antes de picker/navegación, teclado en hojas y en el boceto, y `usePreventRemove` con swipe-back iOS / predictive back Android 13+.
- VoiceOver/TalkBack: anuncios `useAnnounce`, navegador accesible de elementos del boceto, acciones del menú contextual anclado, foco/restauración al cerrar modales, Dynamic Type hasta 200 %, teclado externo, áreas seguras, rotación y anchos 320/360/430 dp + tablet.
- Hápticas reales: Taptic Engine en iOS, `performAndroidHapticsAsync`/`AndroidHaptics` en Android y respeto al ajuste del sistema con feedback táctil desactivado (incluida la caída a generadores clásicos si falta una constante).
- Gestos: pan/pinch/arrastre de nota, arrastre de conexión con vista previa en hilo de UI, swipe-back iOS, predictive back Android, lápiz/presión, palm rejection, regla/compás, medir/transportador/cuadrícula, limpiar con deshacer, IME/teclado visible.
- Herramientas: hub de herramientas y hojas (Etiquetas, Plantillas, Duplicados, Más conectadas) a texto grande y 320 dp; duplicar nota (editor y lienzo) con y sin medios; alinear en cuadrícula en espacios grandes; localizar desde búsqueda/lista/herramientas con «Volver»; copiar Markdown y portapapeles; compartir/exportar/importar con archivos reales.
- Rendimiento real: frame time/jank de pan/zoom y conexión, SQLite de extremo a extremo, apertura/guardado, memoria/batería, tinta/borrador y export/import; el benchmark es de dominio en escritorio y no certifica 60 fps ni 1M de notas.
- Identidad: contraste real del atenuado de lentes (notas `subtle`, aristas a 0.18) en claro/oscuro y con texto ampliado; anuncio único al cambiar lente y salida con atrás; foco/lector en `LensSheet`, `DetachActionBar`, `NoteMenuSheet` y toast «Deshacer»; animación de apertura interrumpida y con Reduce Motion; hápticas del desprender; en `overview` comprobar que la lente no altera la escena.
- Evidencia visual antes/después en iPhone y Android, modo oscuro, video de interacciones con cancelación y pruebas manuales de retirada/recuperación de medios y migraciones desde builds previos.
