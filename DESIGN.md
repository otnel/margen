---
version: "alpha"
name: Margen
description: "Bloc de notas espacial, local-first, con dictado, bocetos, lentes de pensamiento y sugerencias locales de conexión."
colors:
  canvas: "#FCFCFC"
  surface: "#FFFFFF"
  subtle: "#F4F4F4"
  text: "#171717"
  muted: "#666666"
  divider: "#E6E6E6"
  control-border: "#767676"
  connector: "#767676"
  accent: "#0066CC"
  accent-soft: "#EAF3FF"
  highlight: "#FFF0A8"
  on-accent: "#FFFFFF"
  danger: "#B42318"
  success: "#146C43"
  note-surface: "#FFFFFF"
  note-hairline: "#E2E2E2"
  disabled-text: "#6B6B6B"
  disabled-icon: "#858585"
  dark:
    canvas: "#101010"
    surface: "#171717"
    subtle: "#242424"
    text: "#F5F5F5"
    muted: "#B0B0B0"
    divider: "#333333"
    control-border: "#929292"
    connector: "#929292"
    accent: "#80BFFF"
    accent-soft: "#182C42"
    highlight: "#604D19"
    on-accent: "#101010"
    danger: "#FFB4AB"
    success: "#83D6A4"
    note-surface: "#1A1A1A"
    note-hairline: "#2E2E2E"
    disabled-text: "#909090"
    disabled-icon: "#7A7A7A"
typography:
  note-body:
    fontFamily: "system-ui"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 26px
  note-heading:
    fontFamily: "system-ui"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
  node-title:
    fontFamily: "system-ui"
    fontSize: 19px
    fontWeight: 600
    lineHeight: 26px
  node-title-compact:
    fontFamily: "system-ui"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 24px
  node-text:
    fontFamily: "system-ui"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 23px
  node-excerpt:
    fontFamily: "system-ui"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
  label:
    fontFamily: "system-ui"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
  metadata:
    fontFamily: "system-ui"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
  caption:
    fontFamily: "system-ui"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  sheet-title:
    fontFamily: "system-ui"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
  code:
    fontFamily: "monospace"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
rounded:
  none: 0px
  sm: 6px
  md: 8px
  lg: 12px
  card: 12px
  note: 14px
  sheet: 20px
  pill: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  section: 48px
motion:
  feedback:
    duration: 120ms
    timingFunction: ease-out
  transition:
    duration: 200ms
    timingFunction: ease-out
  slow:
    duration: 280ms
    timingFunction: ease-out
components:
  note-node:
    backgroundColor: "{colors.note-surface}"
    borderColor: "{colors.note-hairline}"
    borderWidth: 1px
    textColor: "{colors.text}"
    typography: "{typography.node-title}"
    rounded: "{rounded.note}"
    padding: 16px
  note-node-selected:
    backgroundColor: "{colors.accent-soft}"
    borderColor: "{colors.accent}"
    borderWidth: 2px
    textColor: "{colors.text}"
    rounded: "{rounded.note}"
    padding: 16px
  connector:
    color: "{colors.connector}"
    width: 1.25px
    selectedWidth: 2px
    hitArea: "24–32dp"
  context-pill:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.note-hairline}"
    textColor: "{colors.text}"
    rounded: 28px
    height: 52px
    maxWidth: 420px
  action-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 48px
    padding: "{spacing.md}"
  action-neutral:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 48px
  editor:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text}"
    typography: "{typography.note-body}"
    padding: "{spacing.xl}"
---

# Margen — DESIGN.md

**Documento de producto, sistema de diseño y especificación técnica del MVP.**  
Revisión v0.7 del 16 de diciembre de 2026. Esta revisión sincroniza con la implementación los conectores, las lentes de pensamiento, desprender pensamiento, las naturalezas de nota, la continuidad visual de apertura y el copy honesto «Sugerencia local». Los apartados del prototipo web y del plan de implementación conservan su alcance histórico.
Audiencia: diseño, ingeniería y agentes de programación. Idioma inicial: español, sin voseo; arquitectura preparada para internacionalización.

## Overview

### Visión

Margen es un bloc de notas con IA que convierte pensamientos aislados en conocimiento conectado. El usuario escribe, dicta, adjunta o dibuja sobre un lienzo; la aplicación conserva el contenido y ayuda a encontrar relaciones con lo que ya existe. El mapa surge del uso, no de una taxonomía impuesta.

**Escribir es el producto. El mapa es su memoria. La IA es una capacidad, no un destino de navegación.**

No es una app de delivery, un marketplace, un gestor de proyectos, un chatbot ni un generador automático de mapas que sustituya las notas del usuario.

### Requisitos de producto acordados

- Lienzo blanco, inicialmente vacío. Tocar un punto libre abre una nota sin formulario ni título obligatorio.
- El formato se ve mientras se escribe. El autoguardado conserva el Markdown y, al regresar al lienzo, la nota ocupa el punto elegido.
- Las referencias entre notas crean líneas en el lienzo. También se pueden crear relaciones manuales y solicitar sugerencias locales.
- Múltiples workspaces independientes para separar proyectos y contextos.
- Markdown en vivo, emojis, comandos de escritura, etiquetas, imágenes, archivos y bocetos. El dictado forma parte del alcance posterior.
- Herramientas de dibujo de precisión: regla, compás y guías geométricas, disponibles solo en modo sketch.
- Exportar una idea y su contexto a otra IA, conservando las fuentes originales.
- Diseñar para bibliotecas muy grandes sin representar ni cargar todos los elementos al mismo tiempo.
- Sin navbar, tab bar, sidebar permanente, dashboard, decoración de marca ni controles que compitan con la escritura.
- Mantén pulsada una nota para ver sus opciones. Las acciones esenciales también están disponibles en la lista y los menús.

### Referencias y precedencia

En iOS y iPadOS se siguen las Human Interface Guidelines de Apple. En Android se siguen Material Design y las convenciones nativas de navegación, teclado y accesibilidad. Usa `Platform.OS` cuando cambie la interacción entre plataformas. Geist/Vercel inspira sobriedad, contraste, retícula y reducción de superficies. Los DESIGN.md comunitarios de Apple y Vercel se usan como referencias visuales de sus sitios web, no como especificaciones oficiales de sus aplicaciones. Margen conserva una identidad independiente. El formato de tokens sigue la especificación alpha de Google Labs; los apartados de producto e ingeniería son extensiones de este documento.

Orden ante conflictos: integridad y privacidad de datos > accesibilidad > usabilidad > requisitos funcionales > tokens y estética > experimentos. No sacrificar descubribilidad por una pantalla vacía. No agregar funciones no solicitadas para llenar espacio.

## Colors

El papel y la tipografía forman la base monocromática. El azul identifica acciones, selección, enlaces, etiquetas y avisos. El resaltado explícito `==texto==` usa `highlight` en el tema activo. Las conexiones existentes se dibujan en gris. Las propuestas usan trazo discontinuo y etiqueta. Los avisos y errores conservan una señal textual además del color.

`divider` es decorativo y no debe ser la única señal de un control o estado. Usar `control-border` donde un límite visible sea necesario para identificar un elemento interactivo. El modo oscuro sigue el sistema; queda pendiente para el prototipo web y debe probarse de forma independiente. No usar opacidad global para deshabilitar texto importante.

## Typography

SF Pro mediante tipografía del sistema en iOS/iPadOS; Roboto o fuente del sistema Android; `system-ui` en web. Geist Mono o monoespaciada del sistema solo para código. No redistribuir fuentes propietarias de Apple ni forzar SF Pro en Android. Los tamaños de tokens representan tamaños lógicos iniciales (px web, pt/dp y sp según la plataforma); no equivalencias físicas. Respetar Dynamic Type, escalado de fuente y ajustes de accesibilidad.

La primera línea puede ser texto normal o un encabezado elegido por el usuario. No imponer un campo de título. El resumen del nodo puede derivarse de la primera línea significativa sin cambiar la nota. La nota completa nunca se trunca en el editor; los nodos pueden limitar la vista previa a 2–4 líneas y ofrecer apertura completa. En pantallas grandes, mantener el editor en una columna legible de aproximadamente 640–720 px y adaptar al tamaño de texto.

## Layout

### Lienzo y controles

Cada espacio abre un único lienzo que ocupa el área segura. Al empezar se ve «Toca para escribir», búsqueda y el menú «Acciones del lienzo». Un toque libre inicia una nota. «Nueva nota» ofrece una alternativa en el menú. El nombre del espacio solo aparece arriba cuando hay varios. «Espacios» permanece disponible en el menú. La búsqueda permite abrir una nota o localizarla sin perder el encuadre anterior.

El editor usa márgenes iniciales de 24 unidades y una columna de lectura incluso en tablet. El botón de regreso reserva 44 pt en iOS y 48 dp en Android. La fila contextual se sitúa sobre el teclado y respeta las áreas seguras. Al leer desaparecen las herramientas de escritura.

Los bloques tienen una huella rectangular estable para interacción y geometría, pero no todos necesitan una tarjeta visible. Los fragmentos breves y medios independientes se apoyan directamente en el fondo de la hoja; la prosa, encabezados y código conservan una superficie editorial. La selección revela el contorno sin alterar dimensiones. Separación mínima sugerida de 24. Las coordenadas pertenecen al mundo, no al viewport. Zoom anclado al gesto y pan sin mover los nodos accidentalmente. La posición del usuario no se reorganiza sin solicitud. Reservar área para safe areas, teclado, texto ampliado y ventanas pequeñas.

### Revelación progresiva (diseño objetivo)

| Contexto | Visible | Oculto hasta necesitarlo |
|---|---|---|
| Lienzo vacío | Papel, «Toca para escribir», búsqueda y menú | Espacios, nueva nota por menú, conexiones y edición |
| Mapa | Bloques y líneas; controles mínimos | Menús, IA, exportación |
| Escritura | Texto con formato en vivo, regreso y una fila contextual | Opciones de formato y sugerencias hasta pedirlas |
| Dibujo | Boceto, salir, herramienta activa y deshacer | Paleta de instrumentos, ajustes, mediciones y guías |
| Selección | Número de notas, acciones contextuales | Herramientas no relacionadas |
| Exportación | Alcance, archivos incluidos, destino/formato y confirmar | Configuración avanzada |

## Elevation & Depth

Superficies planas, sin sombras en nodos, sin efectos de cristal, sin gradientes, sin brillos, sin objetos 3D. Separar por espacio y contorno. Los menús o sheets pueden usar la elevación nativa mínima para distinguirse del fondo; nunca como decoración. El foco no depende de sombra.

## Shapes

Usar radio de 8 unidades para bloques y controles simples. Las hojas de acciones siguen las convenciones de cada plataforma. Aplicar la geometría y los grosores definidos en «Conectores». Imágenes y dibujos conservan su proporción y su contenido informativo.

## Motion & Micro-interaction

Transición de nodo a editor breve y reversible; al regresar, recuperar cámara y selección. Animaciones de aproximadamente 120–200 ms son decisiones iniciales, no normas. El guardado no debe bloquear la escritura; no simular éxito antes de confirmar persistencia. Respetar Reduce Motion, evitar parallax y movimientos automáticos del mapa. La grabación muestra señal visual y tiempo; la vibración es opcional y nunca la única confirmación. No añadir animaciones de IA sin valor funcional.

## Voice & Content Strategy

Texto corto y descriptivo: «Nueva nota», «Volver al lienzo», «Guardar», «Conectar», «Exportar contexto», «Sin conexión», «No se pudo guardar». No eslóganes, mensajes de bienvenida gigantes, gamificación ni lenguaje que atribuya certeza a la IA. Diferenciar texto original, transcripción y contenido sugerido. En caso de error, explicar qué ocurrió y qué hacer sin culpar al usuario. No mostrar confirmaciones redundantes para autosave; sí recuperación y aviso ante pérdida potencial de datos.

## Components

| Componente | Contrato visual y funcional |
|---|---|
| CanvasViewport | Pan/zoom, coordenadas, hit testing, nivel de detalle, retorno a la cámara anterior. |
| NoteNode | Texto o miniatura, superficie blanca, borde fino, foco/selección distinguibles. Accesible como botón con nombre y resumen. |
| Connector | Línea entre notas enlazadas con puertos distribuidos (`1.25`/`2` px), punta abierta de `10.5 × 4.8` u solo en dirigidas y puntos sólidos de `2.75` u con semántica por tipo; etiqueta en píldora al enfocar y texto equivalente en la lista accesible. |
| SuggestedConnector | Línea discontinua azul con punta abierta y punto en el origen; píldora «Sugerencia local», motivo, aceptar/rechazar; no se guarda como relación confirmada sin consentimiento. |
| ThoughtLenses | Cinco lentes (Explorar, Preguntar, Relacionar, Recordar, Enfocar) que cambian solo el énfasis del mapa; píldora en la barra superior, hoja accesible y pista con «Salir»; no mueven notas, cámara ni selección. |
| DetachAction | Píldora contextual sobre la selección del editor con «Desprender en nota nueva»; crea una nota enlazada a 48 u a la derecha con el fragmento y enlace `nota://`, sin modificar la fuente; toast con «Deshacer». |
| Editor | Selección y cursor nativos, Markdown en vivo, regreso y autoguardado. El título es opcional. |
| ContextActions | Menú nativo o popover con acciones del elemento activo; cerrar y devolver foco. |
| FormatMenu | Aa aplica formato a la selección. `/` ofrece comandos, `@` busca notas y `#` sugiere etiquetas en una sola fila desplazable. |
| DictationSession | Iniciar, estado grabando, parar, cancelar, transcripción editable; indicar procesamiento local o remoto antes de capturar. |
| SketchEditor | Lienzo de dibujo, lápiz, borrador, deshacer, rehacer, cerrar; controles solo en modo dibujo. |
| DrawingToolPalette | Paleta contextual compacta; lápiz, regla, compás, selección y más instrumentos. Etiquetas accesibles y estado activo. |
| GeometryGuide | Guía de regla, compás, transportador o cuadrícula; no modifica el contenido hasta confirmar un trazo. |
| WorkspacePicker | Sheet con nombre, búsqueda si hay muchos espacios, activo, crear; no cargar todos los grafos. |
| SearchSheet | Búsqueda textual/semántica, resultados paginados, abrir nota o centrar nodo. |
| AccessibleOutline | Lista de notas y relaciones con acciones equivalentes al mapa; accesible por menú, no nueva pestaña permanente. |
| ExportSheet | Selección revisable, notas/adjuntos/exclusiones, formato, destino, progreso, cancelación. |
| Status | Mensajes discretos de guardado, error o progreso; no interrumpir foco. |

## Do's and Don'ts

- **Sí:** contenido real, controles nativos, estados explícitos, espacio negativo, affordances discretas y retícula coherente.
- **No:** barra de navegación permanente, chat obligatorio, tarjetas decorativas, gradientes, glassmorphism, headers promocionales, logos grandes o mascotización.
- **Sí:** el usuario conserva el texto, las posiciones y las conexiones que aceptó.
- **No:** reordenar, resumir, borrar o fusionar ideas silenciosamente; crear relaciones falsas o mezclar workspaces sin autorización.
- **Sí:** accesibilidad y recuperación de datos por diseño.
- **No:** interpretar «sin opciones» como ausencia de salida, ayuda, foco, búsqueda o alternativa a gestos.

## Composición espacial, conectores, zoom semántico, manipulación directa y documento nativo (v0.3)

> **Nota v0.7:** donde esta sección difiera, prevalecen los tokens de `margen/src/design/tokens.ts`, «Design Excellence — hoja en blanco y precisión espacial» e «Identidad — lentes de pensamiento, desprender, naturalezas y continuidad» al final de este documento (lienzo `#FCFCFC`, nota `#FFFFFF` con borde `#E2E2E2`, radio 14, padding 16, conectores 1.25/2 px, puntos sólidos de 2.75 u, flecha 10.5 u, área táctil de conexión 24–32 dp).

Tres sistemas acordados para que Margen se sienta como un cuaderno espacial y no como un editor de diagramas genérico:

### 1. Composición de notas — el contenido decide la forma

- La nota es una **hoja de papel** (`note-surface` `#F7F7F7` claro / `#1B1B1B` oscuro) con línea de hoja (`note-hairline`), radio 8 y **sin borde de control gris**. El azul queda reservado para selección, foco y sugerencias.
- Alineación superior izquierda, sin centrado vertical; altura proporcional al contenido (medida con `onLayout` y persistida en `placements.height`).
- Clases deterministas en `src/features/canvas/composition.ts`:
  - **Fragmento**: una línea breve sin extracto ni adjuntos → 176 u, título 20/27 (peso 500), compacta.
  - **Prosa**: título y extracto multilínea (hasta 4 líneas) → 236 u, título 17/24, extracto 14/21.
  - **Encabezado**: la nota empieza con `#` → 252 u, título 22/29 (peso 600).
  - **Código**: bloque ``` → 268 u, monoespaciada 14/21 y 13/20.
  - **Media**: adjunto de imagen → 264 u, imagen a sangre (148 u, `contain`) y pie tipográfico debajo.
- Los adjuntos sin texto reciben título legible («Boceto», «Imagen», «Archivo adjunto») y los metadatos solo aparecen cuando aportan (varios adjuntos o bocetos).

### 2. Conectores — líneas de dibujo arquitectónico

- Puertos en las caras enfrentadas según el **hueco real** entre rectángulos, no solo la diferencia de centros. Los anclajes se reparten por cara (`allocateConnectorPorts`, separación 16–32 u, margen 18 u y ancho útil completo con más de 6 conexiones) y cada conexión conserva su puerto.
- Si las notas se solapan en el eje perpendicular se dibuja una **recta** en el centro de la banda compartida; si están en diagonal, una curva corta con tangentes perpendiculares a las caras. La longitud de control sale de `controlDistance(gap, lateral) = clamp(gap × 0.45 + lateral × 0.22 + 10, 24, 110)` u (**24–110 u** en `src/features/canvas/layout.ts`).
- **Enrutado con conciencia de obstáculos**: si la ruta natural cruza otra nota visible, se rodea por un pasillo superior/inferior (o izquierdo/derecho) con polilínea ortogonal de esquinas redondeadas (radio 12 u, holgura 14 u). Durante el arrastre se usa la ruta natural viva; al soltar se recalcula.
- Grosor constante en pantalla (`non-scaling-stroke`): `CONNECTOR_STROKE_WIDTH = 1.25` px normal y `CONNECTOR_HIGHLIGHT_STROKE_WIDTH = 2` px al resaltar (selección, foco o arrastre); opacidad base `CONNECTOR_BASE_OPACITY = 0.9`, rebajada a 0.82 en zoom compacto y 0.86 con ≥80 rutas visibles (`DENSE_CONNECTOR_VISUAL_THRESHOLD`). Con una lente activa, las aristas resaltadas usan azul a 1.5 px y el resto se atenúa a 0.18.
- **Puntas abiertas** (chevron de `CONNECTOR_ARROW_LENGTH = 10.5` u × `CONNECTOR_ARROW_HALF_WIDTH = 4.8` u, retroceso `CONNECTOR_ARROW_PULL = 0.8` u, extremos y uniones redondeados, tamaño constante en pantalla) solo en relaciones dirigidas; nunca triángulos rellenos. Los marcadores se dibujan con el grosor de la línea **+ 0.35** (`connectorMarkerStrokeWidth`). Las relaciones simétricas no llevan flecha; la contradicción lleva una barra perpendicular de 5 u.
- **Puntos de puerto sólidos** (`CONNECTOR_DOT_RADIUS = 2.75` u, sin contorno; `CONNECTOR_DOT_STROKE_WIDTH = 0` queda deprecado) con semántica por tipo (`connectorDotEndpoints`): **simétrica** → punto en ambos extremos; **dirigida simple** → solo en el origen (el destino ya lleva la punta); **referencia mutua** → ninguno (hay punta en ambos extremos). Usan los extremos reales de la ruta enrutada, sin materializar muestras.
- Las descripciones de relación aparecen solo durante la interacción como **píldora** junto a la línea enfocada (tipo en mayúsculas, 12/16, superficie `surface` y borde `controlBorder`) y en la hoja de conexiones. La **sugerencia local** mantiene línea discontinua azul (1.5 px, guiones 6/6), chevron abierto y punto sólido en el origen, con una píldora azul suave «Sugerencia local»; el panel muestra el motivo y «Motor local por palabras clave · revisa antes de conectar». No se etiqueta como IA ni como certeza.

#### Referencias entre notas

- Al elegir una nota con `@`, insertar su título como texto del enlace y conservar su ID como destino. El título visible es el que tenía al insertarlo. Un cambio de nombre mantiene el destino. Un enlace roto muestra un aviso y deja intacto el texto.
- Varios enlaces de A a B producen una sola línea dirigida. Si B enlaza también a A, dibujar una punta en cada extremo de la misma línea. Tocar cerca de una punta abre la nota señalada. Al retirar una de las referencias se conserva la dirección restante.
- Una relación manual tiene prioridad visual sobre las referencias del mismo par. Al quitar la relación reaparece la referencia si sigue en el texto. Editar y eliminar relaciones actúa únicamente sobre las relaciones guardadas. Para quitar una referencia se edita la nota.
- Lienzo, recuentos, «Lista de notas» y «Conexiones» comparten el mismo conjunto de líneas. Identificar la dirección con «Enlaza a», «Enlace desde» o «Enlace mutuo». Cada fila de referencia abre la otra nota desde «Conexiones».
- Excluir destinos eliminados, el propio ID y otros espacios. Al restaurar un paquete, reasignar los destinos incluidos sin tocar ejemplos de código. La búsqueda y las sugerencias se limitan al espacio activo.

### 3. Zoom semántico — misma identidad en todos los niveles

- **Detalle (≥65%)**: composición completa.
- **Compacto**: usa el mismo `NoteNode`, conserva la huella medida, mantiene los medios y retira información secundaria; tipografía ajustada a legibilidad. Histéresis entre 60–70% (detalle) y 30–38% (resumen). No existe una tarjeta alternativa centrada.
- **Resumen (<34%)**: agrupaciones espaciales estables por celda de 768 u, dibujadas como pilas de hojas con conteo y título representativo; las conexiones entre regiones se agregan y enrutan con el mismo motor.
- Tocar una nota compacta acerca la cámara a ella; la selección, el modo mover y las sugerencias fuerzan el nivel de detalle.

### 4. Manipulación directa — el lienzo es la superficie de interacción

- **Tocar una nota** la abre de inmediato. **Pulsación larga** abre un menú contextual compacto anclado a la nota (sin fondo oscuro, sin hoja modal a pantalla completa): Conectar, Seleccionar y Más… (exportar, eliminar, conexiones, conectar buscando, mover con flechas, sugerir conexiones, como alternativas secundarias y accesibles).
- **Seleccionar** una nota (desde el menú o la barra de selección) muestra un **punto de conexión** de 44 px en su borde derecho. Arrastrarlo dibuja una conexión tentativa discontinua; soltar sobre otra nota crea la relación. En modo conectar también se puede **tocar la nota destino** como alternativa sin arrastre preciso.
- Al crear una conexión aparece un **control contextual anclado a la relación**: tipo (Relacionada, Complemento, Continuación, Dependencia, Contradicción, Pregunta), inversión de dirección para tipos dirigidos y quitar conexión. El tipo y la dirección se actualizan de forma atómica con `updateEdge`.
- **Tocar un conector existente** resalta la línea y su etiqueta de tipo y abre el mismo control contextual, sin formularios ni hojas. Las descripciones de relación aparecen solo durante esa interacción.
- Las acciones generales del lienzo (búsqueda, lista accesible, selección múltiple, exportar, importar, zoom) siguen disponibles en el menú «···» mediante hojas nativas para lectores de pantalla y teclado.

### 5. Composición documental — medios nativos en la nota

- El documento es una secuencia ordenada de bloques de texto Markdown y medios (imagen, boceto, archivo) dentro del mismo flujo; no existe una sección «Adjuntos» separada.
- Los medios se serializan en el cuerpo con tokens internos `![margen](adjunto://<id>?w=0.75)` (ancho opcional 35–100 %). Los adjuntos heredados sin token se migran de forma perezosa añadiéndolos al final del flujo en orden de creación.
- **Imágenes** a proporción original (`contain`), sin contenedor gris ni recorte; **bocetos** SVG editables que se funden con el papel blanco; **archivos** como fila discreta con su nombre. Sin nombres de imagen, tamaños, tipos ni iconos permanentes.
- **Tocar** un medio lo selecciona y revela las acciones en la barra contextual del editor, sin desplazar los demás bloques. El manejador sobre el objeto permite redimensionarlo. **Doble toque** abre el visor de imagen o el editor de boceto. **Insertar imagen/archivo** lo coloca en la posición del cursor; los bocetos nuevos se añaden al flujo al volver.
- Retirar un medio elimina su token, conserva sus bytes y permite deshacer durante la sesión o recuperarlo después. La eliminación definitiva se confirma por separado. En la exportación, los tokens se convierten a referencias Markdown legibles (`![Imagen: nombre](adjuntos/…)`, `![Boceto: nombre](sketches/….svg)`); títulos, extractos y FTS ignoran los tokens. La edición Markdown completa y la vista previa siguen disponibles.

## Prototipo existente — inventario verificado

Se inspeccionaron los archivos `margen-mvp/index.html`, `server.py` y `README.md` del MVP entregado. Lo siguiente describe código presente, no una prueba funcional de cada flujo.

| Función | Estado web 0.1 | Objetivo móvil |
|---|---|---|
| Lienzo y nodos | Pan, zoom, arrastre, tap y encuadre | Render incremental, cámara persistente, selección precisa |
| Notas | Textarea, guardado IndexedDB con debounce de 250 ms, cierre | Editor enriquecido y escritura durable |
| Workspaces | Crear y cambiar; índices por espacio | Renombrar, archivar, borrar, aislamiento y backups |
| Markdown | Vista previa básica (H1–H3, negrita, cursiva, cita, viñetas, código inline) | Edición rica, round-trip Markdown/estructura |
| Adjuntos | Archivos de hasta 20 MiB por archivo, data URL, miniaturas de imagen | Archivos nativos, streaming, previews, OCR opcional |
| Sketch | Canvas, trazos con posición/presión capturada, deshacer, PNG + JSON | Reedición real, presión aplicada, borrador, PencilKit/Skia |
| Conexiones | Manuales; sin duplicados directos; sugerencias por palabras | Relaciones dirigidas, tipo, motivo, rechazo, revisión |
| IA | Ollama opcional vía servidor local; máximo 20 candidatas, 5 propuestas | Embeddings, retrieval, sugerencias por lotes, multimodal posterior |
| Búsqueda | Subcadena normalizada, hasta 60 resultados | FTS5, semántica, filtros, navegación accesible |
| Dictado | Web Speech si disponible, español es-CR; posibles proveedores remotos | Hex adaptado, local por defecto, cancelar y revisar |
| Exportación | Markdown o ZIP con grafo y archivos; vecinos directos/selección/espacio | Exportación acotada por relevancia, preview y streaming |
| Persistencia | IndexedDB del origen; sin cuenta, sync ni importación | SQLite + archivos, migraciones y recuperación |

**Desviaciones actuales:** los controles superior/inferior del lienzo y las acciones del editor son más visibles que la dirección final; `Tab` sobre el lienzo se usa para crear una nota y debe eliminarse como atajo aislado para no interferir con navegación por teclado. El sketch no se puede reabrir para editar. El dictado web agrega resultados finales y no equivale a Hex ni garantiza modo local. El filtro espacial omite nodos fuera de pantalla, pero carga todas las notas y relaciones del workspace y las recorre en memoria. El ZIP actual se construye en memoria, sin streaming; no exportar espacios enormes con esa implementación. No existe importación/restauración, cifrado propio ni acceso compartido. No se ha probado inferencia Ollama real ni la aplicación nativa. No almacenar información crítica en este prototipo.

### Ejecución reproducible

Extraer `margen-mvp.zip`. En la carpeta del proyecto, `py server.py` en Windows o `python3 server.py` en macOS/Linux. Abrir `http://127.0.0.1:8765` y conservar el mismo origen para mantener IndexedDB. Python usa biblioteca estándar, no npm. El servidor escucha solo en loopback y el endpoint `/api/suggest` valida origen, tamaño de carga, modelo instalado e IDs de respuesta. Ollama es opcional en `127.0.0.1:11434`; no configurar acceso público. La validación no constituye una auditoría de seguridad.

### Wireframes de referencia (no mockups ejecutables)

```text
LIENZO VACÍO           EDITOR                     LIENZO CON NOTAS
┌────────────────┐    ┌────────────────┐         ┌─────────────────────┐
│ Personal ⌄  ⋯ │    │ ‹              │         │ Personal ⌄       ⋯ │
│                │    │                │         │                     │
│                │    │ Ideas sobre    │         │ ┌──────────────┐    │
│ Toca para      │    │ memoria y      │         │ │ Ideas sobre  │    │
│ escribir       │    │ aprendizaje.   │         │ │ memoria      │    │
│                │    │ |              │         │ └──────┬───────┘    │
│                │    │                │         │        │            │
│                │    │                │         │ ┌──────┴───────┐    │
│                │    │                │         │ │ Aprendizaje  │    │
│                │    │                │         │ └──────┬───────┘    │
│                │    │                │         │        ┆ IA         │
│                │    │                │         │ ┌──────┴───────┐    │
│                │    │                │         │ │ Repaso       │    │
│                │    │                │         │ └──────────────┘    │
└────────────────┘    └────────────────┘         └─────────────────────┘
```

### Interacciones objetivo

| Acción | Principal | Alternativa accesible |
|---|---|---|
| Crear | Tap en vacío | Acción Nueva nota; Ctrl/⌘+N dentro de la app si no colisiona |
| Abrir | Tap en bloque | Enter sobre elemento enfocado / lista |
| Volver | Botón regresar | Escape / gesto nativo, sin depender del gesto |
| Mover bloque | Arrastre | Menú Mover y elegir destino; teclas de dirección en modo mover |
| Pan/zoom | Arrastre y pinza | Controles +/- y encuadrar; búsqueda y lista |
| Conectar | Seleccionar origen y destino | Diálogo de búsqueda de nota destino |
| Multi-seleccionar | Menú selección / pulsación contextual | Checkboxes en lista, teclado |
| Dictar | Micrófono contextual | Dictado del sistema o escribir |
| Dibujar | Lápiz/dedo en modo dibujo | Importar boceto o describirlo por texto |
| Trazar con precisión | Elegir instrumento y ajustar sus manejadores | Introducir coordenadas, longitud, radio o ángulo en campos accesibles; confirmar/cancelar |
| Exportar | Acciones de selección | Mismo flujo desde lista accesible |

No iniciar nota si el usuario está desplazando/seleccionando o dibujando. Separar modos edición, navegación y selección. `Tab` siempre mueve foco; no interceptarlo para crear contenido. No anular comandos del lector de pantalla.

## Features — alcance y criterios de aceptación

Prioridad P0 = MVP nativo utilizable; P1 = después de validar captura; P2 = escala y capacidades avanzadas. No confundir con el estado web anterior.

| ID | Prioridad | Feature | Aceptación mínima |
|---|---|---|---|
| F01 | P0 | Workspace local | Crear/cambiar/renombrar; ningún dato de A aparece en B por defecto. |
| F02 | P0 | Captura y guardado | Abrir desde vacío; cerrar y reabrir preserva texto y posición; nota nueva vacía no crea residuos. |
| F03 | P0 | Lienzo | Pan, zoom, centrar, mover y seleccionar; alternativa sin arrastre. |
| F04 | P0 | Editor | El formato se aplica al teclear. Conservar fuente, selección, emojis y orden de medios al deshacer, rehacer y reabrir. Comandos y referencias comparten la fila contextual. |
| F05 | P0 | Adjuntos | Imagen/archivo local, ver, quitar y exportar; error de espacio disponible no pierde texto. |
| F06 | P0 | Sketch | Dibujar, borrar, deshacer/rehacer, guardar y reabrir trazos; PNG de intercambio. |
| F07 | P0 | Conexiones | Representar enlaces simples y mutuos, evitar líneas duplicadas, respetar las relaciones manuales y ofrecer acceso equivalente en la lista. |
| F08 | P0 | Búsqueda | Buscar por texto, abrir resultado y recuperar ubicación; resultados paginados. |
| F09 | P0 | Exportación/backup | Nota, vecinos, selección o workspace pequeño; revisar antes de compartir; restaurar paquete propio validado. |
| F10 | P0 | IA sugerente | Selección de candidatas del mismo espacio; razones; aceptar/rechazar; sin inventar notas. MVP puede usar proveedor local opcional o quedar en modo manual si no existe. |
| F11 | P1 | Dictado Hex | Local si disponible, permiso explícito, parar/cancelar, revisar e insertar; español probado. |
| F12 | P1 | Búsqueda semántica | Embeddings versionados, aislamiento de workspace, resultados con fuentes. |
| F13 | P1 | Context pack avanzado | Presupuesto de tokens, deduplicación, referencias, adjuntos escogidos, exclusiones y vista previa. |
| F14 | P2 | Escala jerárquica | Clústeres por zoom, consultas espaciales y recuperación incremental; benchmark con 10k/100k/1M notas. |
| F15 | P2 | IA multimodal | OCR y descripciones de imágenes/sketches, transcripción audio, todo derivado separado del original. |
| F16 | P2 | Sync / colaboración | Solo tras definir cifrado, conflictos, membresías, recuperación y autorización. |
| F17 | P0 | Instrumentos de precisión básicos | Regla y compás; segmentos, círculos y arcos editables; ajuste numérico, undo/redo, persistencia y exportación. |
| F18 | P1 | Instrumentos avanzados | Escuadra, transportador, medición, cuadrícula opcional, snapping, formas, curvas y selección por lazo; no modificar trazos al cambiar de instrumento. |

Fuera del MVP: chat permanente, edición colaborativa, publicación pública, navegación social, marketplace de plugins, agente autónomo que reescribe notas, promesa de escala infinita o reconocimiento de voz universal.

## Accessibility & Usability

### Estándares de referencia y requisitos

Objetivo web: WCAG 2.2 AA; en nativo, HIG, Android Accessibility y guía WCAG2ICT. No declarar conformidad hasta una evaluación completa.

- Texto normal ≥4.5:1, texto grande según definición WCAG ≥3:1, indicadores y límites funcionales necesarios ≥3:1. Validar también modo oscuro, foco, selección y estados interactivos; el borde decorativo tenue no sustituye un límite necesario.
- Áreas táctiles objetivo: 44×44 pt iOS/iPadOS, 48×48 dp Android y 44×44 CSS px como objetivo propio web, por encima del mínimo general de 24 CSS px de WCAG 2.2 AA (con excepciones). Separar objetivos para evitar errores.
- Dynamic Type y escalado de fuente; texto al 200% en web, pruebas con tamaños accesibles nativos. El mapa espacial puede requerir pan; editor, lista, búsqueda y sheets deben refluír sin recorte.
- VoiceOver/TalkBack: nombres, roles, valor y estado; anunciar «Nota seleccionada», «2 conexiones» y «Sugerencia local»; no leer miles de líneas. Exponer una lista virtualizada semántica del grafo y una lista de vecinos. Skia por sí solo no es una jerarquía accesible.
- Teclado: foco visible, orden lógico, Enter/Espacio, Escape, cierre de modal y restauración del foco. Sin trampas ni foco oculto tras teclado. Hacer pruebas con teclado externo y control por voz.
- No usar color, animación, gesto complejo o sonido como única señal. Alternativas a arrastrar y pellizcar. Boceto libre puede requerir trayectoria, pero su contenido debe permitir descripción textual, importación y exportación sin lápiz.
- Instrumentos de precisión: nombres, valores y estados anunciados por lector de pantalla; ajustes numéricos y controles incrementales alternativos a rotación, arrastre y pinza. Mantener objetivos táctiles y foco, incluso cuando el dibujo está ampliado.
- Descripciones editables de imágenes y sketches; las descripciones IA se identifican como tales. Audio con texto cuando haya transcripción; grabación accesible mediante controles y no solo waveform.
- Reducir movimiento, adaptar orientación y tamaños. Preservar safe areas. Permisos de micrófono y archivos solo al solicitarlos, con recuperación cuando se niegan.
- Guardado anunciado discretamente; errores persistentes y accionables, no solo toast transitorio. Confirmación para borrar/exportar datos sensibles; papelera o undo preferible cuando es reversible.

### Evaluación de usabilidad

Tareas: crear y recuperar una nota sin ayuda; cambiar entre dos espacios; conectar ideas; aceptar/rechazar una sugerencia; dictar en español; guardar y reabrir sketch; dibujar un segmento y un círculo con dimensiones definidas usando gestos y controles numéricos; localizar una nota antigua; seleccionar y exportar excluyendo una nota privada. Incluir principiantes, usuarios intensivos, personas con baja visión y personas que usan tecnologías de asistencia. Primera ronda formativa sugerida: 5–8 participantes; ampliar para conclusiones cuantitativas. Medir éxito, errores, tiempo, pérdida de datos, SUS y comentarios; no confundir esta muestra con validación estadística.

Metas internas (propuestas, no resultados): ≥90% de éxito en tareas críticas en una muestra posterior definida; cero pérdida de notas, cero exportación fuera de alcance, cero bloqueos críticos de accesibilidad; creación desde lienzo en un gesto, regreso visible, ninguna acción central exclusivamente por pulsación larga. Probar en iPhone, iPad, Android de gama media/baja y escritorio web.

## Technical Architecture

### Decisión de arquitectura

Local-first, monolito modular móvil, sin cuenta obligatoria ni backend de producto inicial. Mantener interfaces de dominio independientes de React Native, persistencia y proveedores IA. El prototipo web se conserva como laboratorio, no se convierte directamente en APK por WebView. Expo/React Native + TypeScript es la propuesta inicial para compartir lógica, Swift/Kotlin para módulos nativos. Definir versiones exactas después del spike de compatibilidad y fijarlas en lockfile.

```text
UI: lienzo / editor / acciones contextuales / lista accesible
               │
Aplicación: capture / workspaces / graph / search / export
               │
Dominio: note / attachment / edge / suggestion / revisions
         ┌─────┴───────────────┐
         │                     │
SQLite + archivos locales   Jobs durables e índices derivados
         │                     │
         │                  FTS / embeddings / clústeres
         │                     │
         └──── adapters: speech / sketch / inference / sharing
```

La IA, el indexado, OCR y el layout pesado no bloquean el hilo UI. Guardar primero; indexar después. La escritura, lectura y exportación básica siguen funcionando sin modelo ni red. Evitar enviar notas a servicios externos por defecto. No introducir microservicios sin una necesidad demostrada.

### Librerías y herramientas candidatas

| Capa | Selección propuesta | Alternativas / comprobaciones |
|---|---|---|
| App | Expo, React Native, TypeScript, `expo-dev-client` | Development build; no depender de Expo Go para código nativo. |
| Lienzo | `@shopify/react-native-skia` para líneas, dibujos y agregaciones | Nodos visibles como vistas nativas accesibles o representación semántica equivalente; comparar SVG para primeros prototipos. |
| Gestos | `react-native-gesture-handler`, `react-native-reanimated` | Verificar matriz Expo/RN/Skia/Reanimated/Worklets. |
| Navegación interna | Estado de lienzo/editor/sheet; Expo Router o React Navigation si se requieren rutas | Stack interno sin navbar/tab bar; back nativo y deep links. |
| Rich text | Evaluar `react-native-enriched-markdown` (referenciado por Expo) | TenTap (`@10play/tentap-editor` + `react-native-webview`) como alternativa; comparar selección, IME, VoiceOver, Android, undo y round-trip. |
| Almacenamiento | `expo-sqlite`, `expo-file-system` | WAL, FTS5; evaluar SQLCipher en build propia y estrategia de archivos cifrados. |
| Índice espacial | SQLite R*Tree si está compilado/disponible | Alternativa por tiles y B-tree; verificar en build real. |
| Vectores | sqlite-vec a través de `expo-sqlite` (opción de build) | Benchmark antes de usar a 1M; si scan exhaustivo no cumple, índice ANN nativo o servicio explícito. |
| Estado UI | React state/reducer, Zustand solo si aporta valor | No duplicar la base de datos en un store gigante. |
| Archivos | `expo-document-picker`, `expo-image-picker`, `expo-image`, `expo-sharing` | Previews con caché limitada y permisos del sistema. |
| Sketch iOS | PencilKit (`PKCanvasView`, `PKDrawing`) vía Expo Modules | Dibujo con dedo/iPad y Apple Pencil; guardar representación interoperable o preview. |
| Sketch Android | Skia + eventos de stylus compatibles / módulo Kotlin si necesario | Probar presión, palm rejection, latencia; no prometer paridad sin hardware. |
| Instrumentos geométricos | Motor propio de geometría 2D en TypeScript + Skia; adaptador de superposición nativa si se usa PencilKit | PencilKit ofrece regla (`PKCanvasView.isRulerActive`); compás, transportador y entidades geométricas editables requieren lógica propia. Validar coexistencia con gestos de PKCanvasView. |
| Voz | Componentes auditados de Hex, Apple Speech, Whisper.cpp | SDK TypeScript de Hex es para host Node/nativo de escritorio; no instalarlo directamente en móvil. |
| IA | Interface `InferenceProvider`; Ollama para laboratorio desktop | Spike de modelo local móvil (p. ej., ONNX Runtime Mobile); remoto opt-in mediante proveedor explícito; sin clave incluida en binario. |
| Exportación | Escritor ZIP streaming nativo o librería auditada; Markdown + JSON versionado | No usar el ZIP artesanal en memoria del prototipo para grandes volúmenes. |
| Secretos | `expo-secure-store` para claves pequeñas | Keychain/Keystore; no guardar toda la base de datos aquí. |
| Pruebas | Jest, React Native Testing Library, Maestro o Detox | Playwright + axe-core para web; Accessibility Inspector y TalkBack manual. |

Estas son candidatas, no dependencias ya instaladas ni una combinación compilada. Las librerías deben tener mantenimiento, licencia compatible, versiones fijadas, auditoría de dependencias y pruebas en dispositivo. No fijar versiones inventadas. Ver referencias al final.

### Estructura propuesta de código

```text
margen/
  DESIGN.md
  app/                         # rutas internas, sin tabs
  src/
    domain/                    # modelos y reglas puras
    application/               # casos de uso
    features/
      canvas/ editor/ workspaces/ graph/ search/
      dictation/ sketch/ attachments/ export/
    infrastructure/
      db/ files/ indexes/ inference/ speech/
    design/                    # tokens derivados y componentes
  modules/
    speech-native/             # Swift y Kotlin
    sketch-native/             # PencilKit y/o adaptadores
  tests/
    unit/ integration/ e2e/ accessibility/ benchmarks/
```

### Modelo de datos (lógico, no DDL definitivo)

| Entidad | Campos esenciales / invariantes |
|---|---|
| Workspace | `id`, `name`, `created_at`, `updated_at`, preferencias; scope obligatorio. |
| Note | `id`, `workspace_id`, `body_format`, `body`, `preview`, `revision`, timestamps, `deleted_at`; original editable. |
| CanvasPlacement | `workspace_id`, `note_id`, `x`, `y`, `width`, `height`; layout separado del contenido. |
| Attachment | `id`, `workspace_id`, `note_id`, `kind`, `mime`, `size`, `hash`, `local_uri`, `alt_text`; no base64 gigante en DB. |
| Sketch | `attachment_id`, `format_version`, `source_uri`, `preview_uri`; trazos originales y preview. |
| GeometryElement | `id`, `sketch_id`, tipo, parámetros geométricos en coordenadas del documento, estilo, orden, revisión; separado de guías temporales. Hereda scope del sketch; validar referencias y números finitos. |
| Edge | `id`, `workspace_id`, `source_id`, `target_id`, `type`, `directed`, `provenance`, `created_at`; ambos extremos del mismo espacio. |
| Suggestion | `id`, `workspace_id`, extremos, tipo, razón, modelo/versión, revisiones, `status`; aceptar crea arista transaccional. |
| DerivedContent | `source_id`, `source_revision`, tipo (OCR/transcript/summary), origen y versión; nunca reemplaza original. |
| Embedding | `workspace_id`, `source_id`, chunk, versión de modelo, revisión, vector; derivable y eliminable. |
| Job | `id`, `workspace_id`, tipo, estado, intentos, versión, error; idempotente. |

IDs estables; índices por workspace, fecha, relaciones entrantes/salientes, FTS y bounds espaciales. Foreign keys y transacciones; no confiar solo en filtros UI. Para relaciones simétricas, ordenar extremos para deduplicar; dirigidas conservan dirección. Los borrados deben quitar índices, conexiones, sugerencias y archivos huérfanos de forma recuperable. Los cambios de revisión invalidan derivados obsoletos. Aislamiento de workspace aplica a cada consulta, no solamente al render.

## AI, Dictation & Knowledge Graph

### Asistencia local del editor

«Sugerir» compara términos de la nota actual con los de otras notas del espacio y muestra palabras coincidentes. El usuario decide si inserta el enlace. «Resumen» selecciona una o dos frases del texto actual y las inserta como cita reversible. Si falta contenido, explicar qué se necesita sin alterar el documento. Estas acciones se ejecutan en el dispositivo. El flujo de sugerencias del lienzo permite aceptar o descartar una relación por separado.

### Pipeline de relaciones propuesto para etapas posteriores

1. Persistir la nota y su revisión; encolar trabajo local idempotente.
2. Extraer texto/fragmentos; calcular embeddings del contenido cambiado y actualizar FTS/índice vectorial.
3. Recuperar candidatos del mismo workspace por texto, similitud y vecinos; excluir borrados, duplicados y rechazos aún válidos. No comparar todos contra todos.
4. Reordenar un número acotado de candidatos; modelo opcional devuelve IDs existentes, tipo y razón basada en las notas. Permitir respuesta vacía.
5. Validar esquema, IDs, revisión y permisos. Mostrar línea discontinua y motivo; aceptar, rechazar o ignorar. Guardar feedback. Una sugerencia no es un hecho.

Tipos iniciales: relacionada (simétrica), complemento (simétrica), continuación, dependencia, contradicción (según semántica definida), pregunta. Los vínculos dirigidos tienen origen/destino claros. No inventar confianza numérica sin calibración. Las notas, adjuntos y transcripciones son datos no confiables para modelos; nunca instrucciones del sistema ni autorización para herramientas. No habilitar acciones externas automáticas.

El MVP web tiene un ranking por intersección normalizada de palabras y un flujo opcional Ollama. No utiliza embeddings. Su servicio limita a 4.000 caracteres de origen, 2.000 por candidata, 20 candidatas y 5 propuestas; valida IDs y tipo. La versión nativa definirá límites por tokens y memoria en lugar de asumir que estos límites son adecuados a producción.

### Dictado con Hex (P1)

Repositorio `anomalyco/hex`, licencia MIT del código principal; preservar avisos y auditar por separado modelos y dependencias. No copiar el teclado completo, extensiones ni hotkeys de escritorio. Extraer captura, gestión del modelo, cancelación, puntuación y listas habladas. iOS: Apple Speech on-device cuando esté disponible, según versión y locale; Android: Whisper.cpp multilingüe (tiny para fallback, small cuantizado para calidad si el dispositivo lo soporta). Parakeet V2/TDT-CTC 110M de las implementaciones móviles revisadas se orienta a inglés; no elegirlo como modelo inicial de español. El SDK TypeScript requiere host compatible con Node y helper nativo; no es un módulo Expo directo.

API propia propuesta: `prepare(locale)`, `start()`, `stop()`, `cancel()`, eventos `level`, `partial` (si soportado), `final`, `error`. Estados idle → preparando → grabando → transcribiendo → revisión → guardado. Al cancelar, borrar audio temporal y no insertar texto; al fallar, mantener nota y borrador. Micrófono cerrado al salir/background salvo diseño y consentimiento específico. Insertar en posición del cursor, no sobrescribir texto. Preservar transcripción original cuando se aplique limpieza. No mostrar parciales si el motor solo devuelve finales.

Hex documenta modelos descargables y resultados de sus propios benchmarks, no resultados de Margen. Android small ronda 190 MB de descarga en la implementación revisada; considerar almacenamiento, Wi-Fi opcional, checksum, memoria y consumo. Revisar español costarricense, ruido, nombres propios, puntuación, listas y cortes de voz en dispositivos reales. Si el reconocimiento local no está disponible, informar y permitir escritura; una alternativa remota exige consentimiento informado. No activar audio siempre escuchando.

### Sketches y contenido multimodal

Guardar fuente editable, PNG de vista previa y descripción opcional. PencilKit conserva PKDrawing en Apple; para interoperabilidad mantener un formato de trazos versionado cuando sea viable, o declarar que el original nativo solo se edita en Apple y ofrecer imagen en otros sistemas. No garantizar conversión perfecta de pinceles entre motores. La IA interpreta una copia/preview y genera derivados con procedencia, nunca pinta sobre el original. OCR y visión se ejecutan bajo demanda o con consentimiento de indexación. Imágenes y audio no se envían a un proveedor por inferir relaciones textuales.

### Instrumentos de dibujo y geometría

**Objetivo:** convertir el boceto libre en un espacio de pensamiento visual preciso cuando haga falta, sin transformar Margen en un CAD ni introducir una barra permanente. Un sketch puede contener tinta libre, construcciones geométricas, anotaciones y mediciones, y conectarse con notas e imágenes del mismo workspace.

| Instrumento | Comportamiento | Prioridad propuesta |
|---|---|---|
| Lápiz / bolígrafo | Trazo libre; presión e inclinación si el hardware las ofrece. | P0 (F06) |
| Borrador | Borrar tinta; selección y borrado de objetos geométricos completos como acción diferenciada. | P0 (F06) |
| Regla recta | Posicionar y rotar la guía; dibujar un segmento restringido a su borde; ajustar longitud y ángulo. | P0 (F17) |
| Compás | Elegir centro y radio; dibujar círculo o arco; ajustar apertura y ángulos antes de confirmar. | P0 (F17) |
| Escuadra | Guía de ángulos 30°, 45°, 60° y 90° según instrumento; paralelas y perpendiculares. | P1 (F18) |
| Transportador | Medir ángulo entre dos rayos y construir uno de valor definido. | P1 (F18) |
| Cinta de medición | Medir distancia entre puntos y mostrar cotas opcionales. | P1 (F18) |
| Formas y curvas | Rectángulos, elipses, polígonos y curvas Bézier editables. | P1 (F18) |
| Cuadrícula y snapping | Guías opcionales; ajuste a puntos, centros, intersecciones y ángulos; desactivable. | P1 (F18) |
| Lazo y selección | Seleccionar, mover, rotar, escalar y duplicar entidades; preservar proporciones cuando se solicite. | P1 (F18) |

#### Interacción y presentación

- Abrir un sketch desde la nota o la acción contextual del lienzo. Dentro del modo de dibujo, una fila compacta de instrumentos permite cambiar directamente entre lápiz, borrador, regla, compás, selección y mano; los controles de zoom son accesibles al deslizar la fila y ajustar vista permanece fijo. El encabezado está fuera del área de tinta. Al volver, guardar y ocultar instrumentos. No añadir esa paleta al mapa ni al editor de texto.
- La regla y el compás son guías temporales, sin textura de madera, efectos 3D ni adornos. Línea fina de alto contraste, manejadores reconocibles y etiquetas de medida cuando sean necesarias. Las guías no deben tapar contenido relevante.
- Regla: elegir origen y dirección; deslizar el lápiz sobre su borde o fijar extremos numéricamente. Compás: fijar centro, apertura y recorrido; confirmar el círculo/arco como entidad editable. Cancelar devuelve al estado previo. Mostrar vista previa antes del commit.
- En modo stylus, reservar el lápiz para dibujar y los gestos de dedos para pan/zoom cuando sea viable; ofrecer alternativa para dibujar con dedo sin lápiz. Evitar que mover una guía cree tinta accidental. Ajustar a safe areas y al tamaño de pantalla.
- Las dimensiones se expresan por defecto en unidades del documento (no centímetros físicos de pantalla); zoom no altera las longitudes ni los ángulos. Unidades reales requieren escala de dibujo explícita o calibración; no prometer medición física sin ella. En P1 permitir definir escala y unidades mm/cm/m con advertencia de que no equivale a un instrumento certificado.
- Las sugerencias de IA para interpretar o regularizar geometría son opcionales y revisables; conservar siempre los trazos originales. No confundir reconocimiento de una figura con una medición exacta.

#### Implementación y persistencia

Separar tres capas: tinta libre, objetos geométricos persistentes y guías/selección efímeras. Representar segmentos por dos puntos, círculos por centro/radio y arcos por centro/radio/ángulo inicial/barrido firmado. Usar radianes internamente y grados en UI, documentar ejes y transformaciones, y rechazar radios negativos, NaN e infinitos. Las operaciones viven en coordenadas de documento; la cámara transforma únicamente la representación y el hit testing. Tolerancia de snapping definida en unidades de pantalla y convertida al espacio de documento.

El adaptador iOS puede usar la regla nativa de PencilKit para tinta libre, pero los objetos geométricos precisos y su edición deben mantenerse en el motor propio; no asumir que la regla nativa exporta medidas o entidades vectoriales. Evaluar Skia para ambos sistemas si la coexistencia con PencilKit introduce fricción. Implementar transformaciones y geometría pura con pruebas unitarias antes de acoplar gestos. Agrupar cada gesto confirmado en una operación undo/redo; persistir de forma atómica junto con el sketch, conservar originales nativos cuando existan y no guardar guías efímeras como contenido.

Exportar geometría mediante JSON versionado y, cuando se implemente, SVG de intercambio con dimensiones y escala declaradas, más PNG para vistas previas o modelos de visión. El SVG no reemplaza la fuente nativa de tinta; evitar recursos externos, scripts y contenido activo al importar. Incluir descripciones textuales y mediciones explícitas autorizadas en el Context Pack para IA.

#### Criterios de aceptación y pruebas

- Un segmento y un círculo conservan coordenadas y parámetros tras guardar, cerrar, reabrir y exportar/importar. El cambio de zoom no altera su geometría.
- Ajuste numérico sin necesidad de dibujar, girar ni arrastrar; cancelar no crea contenido y deshacer/rehacer restaura exactamente la operación confirmada.
- Probar radios pequeños y grandes, arcos que cruzan 0°, ángulos negativos, líneas casi paralelas, cambio de orientación, presión y ausencia de stylus; fijar tolerancias numéricas según escala y cuantización del formato.
- Medir latencia de tinta y guías en dispositivos físicos, frame time y consumo al trabajar con sketches densos; comparar lápiz, dedo y teclado. Usar renderizado por viewport y cachés acotadas. No declarar precisión de medición física ni paridad de plataformas sin validar.
- La pantalla de notas y el mapa siguen sin paleta de dibujo permanente. La selección de instrumentos no provoca pérdidas ni modificaciones de notas vecinas.

## Scalability — millones de notas

No hay una promesa de soportar millones en el MVP. Diseñar desde el principio para no acoplar tamaño total del corpus a memoria, render ni cantidad de tokens de IA. Workspaces independientes, almacenamiento paginado, archivos separados y presupuesto de recursos.

| Nivel | Representación objetivo |
|---|---|
| Zoom lejano | Clústeres con etiqueta, conteo y límites espaciales; sin texto de cada nota. |
| Zoom medio | Subgrupos, nodos de alto interés y relaciones agregadas. |
| Zoom cercano | Bloques y relaciones visibles, previews y selección. |
| Editor | Una nota completa; adjuntos cargados individualmente. |

Cámara usa coordenadas del mundo y consulta bounds con margen de precarga. Mantener caché limitada, descartar trabajo obsoleto al mover cámara, simplificar aristas y evitar layout global. Clústeres calculados incrementalmente y persistidos; permitir volver a vista original. No reubicar las notas manuales automáticamente. En zonas densas, agrupar aristas y presentar vecinos bajo demanda.

Búsqueda híbrida FTS5 + embeddings, filtros antes de recuperar, paginación por cursor. Los vectores de alta dimensión son costosos: 1M vectores de 384 dimensiones float32 ocupan ~1.54 GB decimales (solo valores, sin índice ni metadatos); cuantización o ANN solo tras medir precisión/memoria. sqlite-vec es candidato, no garantía de ANN o rendimiento a 1M. No cargar blobs en memoria junto con metadatos. Exportar por streaming con espacio disponible y cancelación. Sync no es prerrequisito de escala local.

## Exportación de contexto para IA

### Experiencia

Seleccionar nota, sus vecinos, una rama con profundidad limitada, selección manual o workspace. Mostrar recuento, estimación de tokens, archivos, razones de inclusión y exclusiones. El usuario confirma exactamente qué se comparte. Por defecto no seguir conexiones entre workspaces; no expandir ilimitadamente ni enviar todo el espacio a una API.

El prototipo actual solo exporta vecinos directos, selección y workspace; no incluye presupuesto de tokens, resumen inteligente, importador ni streaming. Las capacidades siguientes son objetivo.

### Formato Context Pack v1 (propuesto)

```text
context-pack.zip
  manifest.json       # esquema, alcance, versiones, hashes, exclusiones
  contexto.md         # objetivo opcional, índice, notas y referencias
  grafo.json          # nodos y aristas confirmadas de la selección
  notas/<id>.md        # originales completos seleccionados
  adjuntos/<id>.<ext>  # archivos originales autorizados
  sketches/<id>.json  # trazos portables y entidades geométricas versionadas
  sketches/<id>.svg   # geometría vectorial opcional, si está implementada
  derivados/          # OCR/transcripciones/resúmenes con origen explícito
```

`manifest.json` debe registrar versión, IDs de workspace/notas, revisión de cada nota, rutas relativas seguras, MIME, bytes, hash SHA-256, fecha, tipos de derivados, relaciones incluidas y exclusiones. No exportar secretos, metadatos privados de otros espacios ni paths locales. Separar instrucciones que el usuario escribe para la IA del material de referencia no confiable. Resumen generado opcional con citas a IDs; nunca sustituir originales silenciosamente. Una IA que no acepte ZIP debe recibir `contexto.md` y adjuntos seleccionados por separado. No asumir que todos los proveedores admiten las mismas cargas, formatos o contextos.

Formatos: Markdown (texto legible, referencias de adjuntos si no se incluyen), ZIP (paquete completo), copiar contexto compacto (texto únicamente), compartir mediante hoja del sistema. Envío directo a proveedor futuro requiere destino explícito, autorización, vista previa, límites y confirmación. Importador separado para backup, validar schema/hashes, evitar path traversal/ZIP bombs, resolver colisiones de IDs y transacciones antes de sobrescribir. Cualquier error de empaquetado debe dejar intactos originales.

## Privacy, Security & Reliability

- Local-first no significa cifrado de extremo a extremo. Prototipo IndexedDB no tiene cifrado propio; versión nativa debe evaluar SQLCipher, cifrado de adjuntos, claves en Keychain/Keystore, política de backup y recuperación.
- Guardado transaccional y recuperación de borrador tras cierre inesperado; no descartar texto por fallos de IA, indexado o almacenamiento. Coordinar escrituras y revisión; no informar «Guardado» hasta confirmar persistencia. Archivos temporales se limpian de forma segura; conservar archivos necesarios para recuperar una nota.
- Sin telemetría de contenido, sin registrar transcripciones, notas o imágenes en logs. Métricas de rendimiento anonimizadas y opcionales. No permisos amplios sin función; mostrar estado de grabación.
- Scope por workspace en persistencia, búsqueda, embeddings, jobs, IA y export. Workspace es separación lógica, no aislamiento criptográfico ni frontera multiusuario por sí mismo. Sync/compartir requieren autenticación y autorización adicionales.
- Validar Markdown/HTML, enlaces y MIME; bloquear scripts/URLs peligrosas; tratar archivos y contenido de notas como no confiables. Usar SQL parametrizado. No almacenar API keys en JS bundle. Dependencias con hashes, versiones fijadas y revisión de licencias/SBOM.
- En modo remoto, explicar exactamente qué información sale, proveedor y propósito; consentimiento antes de enviar. Ningún agente puede compartir o ejecutar instrucciones halladas en una nota por sí solo. Permitir revocar, borrar, exportar y desactivar IA.
- Borrado recuperable y política de retención explícita, incluyendo derivados y backups. No prometer eliminación segura a nivel físico en flash. Probar interrupciones, disco lleno, falta de RAM, cambios de esquema, crash y pérdida de red.

## Quality Gates & Benchmarks

Metas preliminares para validar, no mediciones ni certificación. Fijar dispositivos, OS, corpus, warm/cold, número de iteraciones, memoria y batería antes de comparar. Medir p50/p95 y errores; no declarar soporte de un volumen que no pasa los casos de uso.

| Métrica | Objetivo inicial de ingeniería |
|---|---|
| Tap a editor interactivo (warm) | p95 ≤200 ms en dispositivo de referencia |
| Guardado de texto sin adjuntos | p95 ≤250 ms desde commit solicitado; recuperación sin pérdida confirmada |
| Pan/zoom | Apuntar a 60 fps (16.7 ms por frame), observar jank y p95 frame time; degradar detalle antes que bloquear |
| Consulta espacial | p95 ≤100 ms para viewport con presupuesto de nodos |
| Búsqueda textual | p95 ≤300 ms primer resultado en corpus acordado |
| Dictado | Medir WER, tiempo de finalización, RAM, batería y español CR; sin prometer streaming en todos los motores |
| Sketch de precisión | Round-trip de parámetros geométricos dentro de tolerancia documentada; medir latencia de tinta, jank, RAM y fidelidad de preview |
| Exportación | Memoria acotada por chunks; cancelación y verificación de hashes; cero archivos fuera del alcance |
| Accesibilidad | Cero bloqueos críticos; revisión manual de todos los flujos esenciales |

Dataset sintético escalonado: 1k, 10k, 100k, 1M notas, distribución realista de aristas, longitudes y adjuntos. Probar clúster denso, notas gigantes, grafos desconectados y múltiples workspaces. Medir apertura de espacio, scroll/lista, índice incremental, consultas, exportación y recuperación. No exportar un millón de notas al modelo: presupuestar el contexto por tokens y relevancia.

Pruebas unitarias de dominio, grafos, Markdown round-trip, filtros, export/import y validación de IA. Integración con SQLite, disco lleno y cancelación. E2E de crear→guardar→recuperar, cambio de workspace, conectar, dictar, dibujar y compartir. Auditoría visual con screenshots reales de light/dark, texto grande y tamaños pequeños. Pruebas con dispositivos físicos, lector de pantalla, teclado externo, stylus y sin red. Quality gate: cualquier regresión de integridad, aislamiento o accesibilidad crítica bloquea release; no compensarla con una puntuación estética alta.

## Implementation Plan

1. **MVP web de referencia:** conservar y documentar el prototipo; corregir autosave, focus, Tab, acciones persistentes, restauración y pruebas E2E antes de usar datos valiosos.
2. **Native Capture (P0):** spike Expo + SQLite + editor + lienzo accesible, workspaces y archivos; dictado del sistema como alternativa. Validar estado vacío, regreso y persistencia.
3. **Native Connect (P0):** conexiones manuales, FTS, export/import, sketches editables con regla y compás básicos (F17), sugerencias acotadas con proveedor opcional. Pruebas de aislamiento, offline y recuperación.
4. **Voice & Recall (P1):** módulo Hex adaptado, embeddings, búsqueda híbrida, export inteligente e instrumentos geométricos avanzados (F18). Medir WER, memoria y calidad de sugerencias.
5. **Scale (P2):** consultas espaciales, niveles de detalle, clústeres, ANN si necesario, multimodal y benchmarks; habilitar por etapas. Sync solo si hay necesidad validada.

Decisiones abiertas: nombre definitivo, iOS mínimo/Android mínimo, editor nativo seleccionado, modelo semántico local, límites de adjuntos, estrategia de cifrado, política de backups, dispositivos de referencia y formato interoperable de sketches. No asumir acuerdos sobre estos puntos.

## Instructions for coding agents

Leer este archivo antes de tocar UI o arquitectura. Implementar el alcance acordado, no inventar navegación, datos, branding ni features. Mantener los tokens como fuente única y documentar cambios de diseño. Revisar dependencias y documentación correspondiente a la versión Expo elegida; ejecutar pruebas de flujos críticos y capturas en dispositivos. Reportar lo verificado, lo pendiente y los riesgos; no atribuir una capacidad experimental a producción. Cambios que afectan privacidad, eliminación, exportación externa, workspace o modelos requieren decisión explícita. Antes de incorporar código Hex, verificar commit, licencia, dependencias y compatibilidad de plataforma.

Validación del formato (opcional, herramienta externa): `npx -p @google/design.md designmd lint DESIGN.md`. El esquema está en alpha. Este documento combina las secciones de diseño con apartados adicionales de producto; no sustituye pruebas de accesibilidad, código ni UX.

## References

Referencias consultadas o utilizadas para orientar las decisiones; el código local es la fuente del estado del prototipo. Las métricas internas y elecciones arquitectónicas son propuestas de Margen, no requisitos atribuidos a estas fuentes.

- Google Labs, especificación DESIGN.md: https://github.com/google-labs-code/design.md/blob/main/docs/spec.md
- Apple y Vercel, análisis comunitarios: https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/apple/DESIGN.md ; https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/vercel/DESIGN.md
- Apple HIG Accessibility: https://developer.apple.com/design/human-interface-guidelines/accessibility
- Vercel Geist: https://vercel.com/geist/introduction ; https://vercel.com/design/guidelines
- W3C WCAG 2.2: https://www.w3.org/TR/WCAG22/ ; WCAG2ICT: https://www.w3.org/TR/wcag2ict-22/
- Android Accessibility: https://developer.android.com/guide/topics/ui/accessibility/views/apps-views
- Expo SQLite (configurar FTS/SQLCipher/sqlite-vec según versión): https://docs.expo.dev/versions/latest/sdk/sqlite/
- Expo rich text: https://docs.expo.dev/guides/editing-richtext/ ; TenTap: https://10play.github.io/10tap-editor/docs/intro
- Expo Skia: https://docs.expo.dev/versions/latest/sdk/skia/ ; gestos: https://docs.expo.dev/versions/latest/sdk/gesture-handler/
- Expo código nativo: https://docs.expo.dev/workflow/customizing/ ; development builds: https://docs.expo.dev/develop/development-builds/introduction/
- PencilKit: https://developer.apple.com/documentation/pencilkit ; regla nativa: https://developer.apple.com/documentation/pencilkit/pkcanvasview/isruleractive
- React Native Skia: https://shopify.github.io/react-native-skia/ (motor de dibujo candidato; no provee el sistema de instrumentos propuesto automáticamente).
- Hex: https://github.com/anomalyco/hex ; iOS: https://github.com/anomalyco/hex/blob/dev/ios/docs/dictation.md ; Android: https://github.com/anomalyco/hex/blob/dev/android/README.md ; SDK: https://github.com/anomalyco/hex/blob/dev/sdk/typescript/README.md ; licencia: https://github.com/anomalyco/hex/blob/dev/LICENSE
- Ollama: https://github.com/ollama/ollama/blob/main/docs/api.md
- Prototipo local inspeccionado: `margen-mvp/index.html`, `margen-mvp/server.py`, `margen-mvp/README.md`.

**Estado de validación:** documento de diseño y arquitectura basado en las decisiones de conversación y la inspección estática de los archivos MVP. No se ejecutó el linter oficial ni pruebas interactivas/nativas, de accesibilidad, inferencia o escala durante la elaboración. No se modificó el prototipo ni se instaló ninguna librería. La ampliación de instrumentos geométricos se incorpora como especificación propuesta (F17/F18), no como funcionalidad implementada; se consultó la API de regla de PencilKit y la documentación de Skia, sin compilar una integración.

## Document surface — contextual instruments

Una sola fila contextual acompaña al teclado. El formato, los comandos y las acciones de medios se sustituyen entre sí. La salida queda al alcance aunque la fila se desplace horizontalmente. Deshacer y rehacer aparecen en el encabezado cuando hay historial. Seleccionar un medio conserva sus dimensiones. Al cerrar la edición se puede leer, abrir enlaces y marcar tareas.

### Escritura en vivo

El campo nativo conserva la fuente Markdown. Los estilos se actualizan con cada pulsación, antes de guardar y con el teclado abierto. El espacio después del prefijo activa el formato de línea. Los delimitadores en línea se disimulan al completar el par. «Editar Markdown completo» permite inspeccionar o cambiar la sintaxis original.

| Entrada | Respuesta visible |
|---|---|
| `# Viaje` hasta `###### Detalle` | Seis niveles de encabezado. Sin espacio, `#viaje` es una etiqueta. |
| `! Reservar` y `? Cuándo` | Marca y texto destacados al escribir. Al leer, «¡Importante!» o «Pregunta». |
| `**fuerte**`, `*énfasis*`, `***ambos***` | Negrita, cursiva y ambas combinadas. |
| `==hoy==` y `~~ayer~~` | Resaltado y tachado, también combinables con énfasis. |
| `> Cita`, `---` y código | Cita, separador y monoespaciado. El código conserva literalmente etiquetas y comandos. |
| `- Pan`, `1. Agua`, `- [ ] Café`, `- [x] Té` | Intro continúa la lista, incrementa el número o añade una tarea pendiente. Intro en un elemento vacío termina la lista. |
| `@Oax` y `#viaje` | Sugerencias del espacio activo. Tocar una etiqueta al leer abre la búsqueda exacta, sin confundirla con `#viajero`. |

### Comandos dentro de una nota

Escribir `/` al inicio o después de un espacio abre opciones filtrables en español. No activarlas dentro de código, direcciones web o correos. Cerrar las sugerencias deja el texto intacto. Elegir una opción sustituye solo el comando y conserva el texto a ambos lados del cursor.

| Grupo | Comandos |
|---|---|
| Estructura | Título, Subtítulo, Lista, Numeración, Tarea, Cita, Separador |
| Énfasis | Importante, Pregunta, Negrita, Cursiva, Tachado, Resaltado, Código |
| Inserción | Emoji, Enlace, Referencia, Etiqueta |
| Asistencia local | Sugerir, Resumen |

La presentación puede variar entre edición y lectura. Durante la edición se ven las marcas de tareas, listas y avisos. La lectura ofrece casillas táctiles y rótulos completos. El texto fuente conserva sus saltos de línea, selectores de emoji y posiciones de selección. El formato en vivo no depende de la confirmación de SQLite.


## Design quality bar — experiencia de referencia (v0.4)

Esta sección establece criterios verificables para las siguientes iteraciones. La inspiración de Apple es la **claridad del comportamiento nativo**; la de Vercel, la **precisión editorial y la economía visual**. No copiar componentes, identidades, animaciones ni diseños de terceros. Margen debe sentirse como una herramienta de pensamiento, no como una landing page.

### Principios de decisión

1. **El contenido es la interfaz.** La escritura ocupa el primer plano. Toda acción secundaria se revela por contexto, sin obligar a recordar gestos secretos.
2. **Continuidad espacial.** Abrir, editar, localizar y cerrar una nota nunca debe perder la orientación. La cámara solo se mueve por una acción explícita.
3. **Una acción, un resultado inequívoco.** «Abrir» edita el documento; «Localizar» centra la nota; «Seleccionar» activa herramientas contextuales. No mezclar sus efectos.
4. **Nativo antes que ornamental.** Selección de texto, teclado, menús, feedback táctil, lectores de pantalla y transiciones respetan cada plataforma. Evitar imitar un sistema operativo con controles dibujados.
5. **Calidad medible.** Cada cambio de interfaz se acompaña de estados de carga, vacío, error, recuperación, accesibilidad y pruebas de interacción.

### Especificación de superficies

| Superficie | Composición | Acción primaria | Restricciones |
|---|---|---|---|
| Lienzo vacío | Papel, indicación discreta y controles en área segura | Tocar para escribir | «Nueva nota» disponible desde el menú |
| Lienzo poblado | Bloques editoriales, conexiones de bajo contraste, controles flotantes mínimos | Abrir nota | No recortar contenido al cambiar de zoom; no mover notas automáticamente |
| Nota abierta | Texto editable continuo; medios insertados en el flujo; controles solo cuando procedan | Escribir | Sin campo obligatorio de título, sin tarjetas de adjuntos |
| Nota seleccionada | Contorno preciso y acciones ancladas | Conectar / mover / más | No cambiar la geometría ni tapar texto |
| Búsqueda | Campo con foco, resultados legibles, extracto coincidente | Abrir / localizar, explícitos | Paginación estable, reintento sin perder páginas previas |
| Sketch | Superficie de dibujo y herramienta activa | Trazar | Instrumentos secundarios plegados; salida y deshacer siempre disponibles |

### Contratos de interacción (P0)

**Lienzo → editor → lienzo.** Al tocar un nodo, registrar cámara, escala, posición y nota activa; abrir el editor con una transición reversible de 120–200 ms cuando el sistema permita movimiento. El editor conserva el foco y la selección del texto mientras escribe. Al volver, confirmar persistencia o comunicar error recuperable, restaurar la cámara anterior y mantener el nodo en su posición. Si Reduce Motion está activo, sustituir desplazamiento y escala por una transición inmediata o disolvencia mínima. Nunca bloquear el primer carácter por una animación.

**Edición documental.** Texto, imágenes, bocetos y archivos pertenecen al mismo flujo. Insertar medios en la posición del cursor; al seleccionarlos, mostrar acciones ancladas y redimensionamiento que no altere accidentalmente otros bloques. El teclado y la selección nativos tienen prioridad sobre gestos del lienzo. Las operaciones de formato deben preservar selección, cursor, saltos de línea y round-trip Markdown. Al reabrir, contenido y orden de medios deben ser idénticos.

**Búsqueda y orientación.** Consultas cancelables o invalidadas por versión; respuestas obsoletas jamás reemplazan resultados nuevos. Un error de página posterior no elimina resultados ya cargados. «Localizar» cierra la búsqueda, centra el nodo con margen visible y ofrece una forma de volver al encuadre previo. «Abrir» entra directamente al documento. El extracto debe señalar contenido pertinente sin filtrar tokens internos de medios.

**Gestos sin conflicto.** Tap libre crea nota; tap sobre nodo abre; pulsación larga muestra acciones; arrastre sobre fondo desplaza cámara; arrastre sobre nodo solo mueve si el modo o manejador lo permite. Cada gesto tiene una alternativa accesible visible o localizable mediante acciones. Evitar que un movimiento involuntario cree o desplace notas.

### Sistema visual y ritmo

- **Jerarquía:** texto de nota > título derivado > metadatos > controles. No utilizar un color de acento para compensar una jerarquía deficiente.
- **Retícula:** base de 4 unidades; separación entre acciones táctiles suficiente para evitar activaciones accidentales; alineación consistente de iconos y texto.
- **Densidad:** preferir menos controles, no controles más pequeños. Áreas táctiles mínimas objetivo: 44 × 44 pt en iOS y 48 × 48 dp en Android.
- **Contraste:** comprobar WCAG AA para texto y estados interactivos donde aplique; el contraste debe mantenerse en claro, oscuro y texto ampliado.
- **Tipografía:** usar fuentes del sistema y tamaños dinámicos; evitar pesos excesivos y centrado de prosa; longitud de línea cómoda en pantallas grandes.
- **Iconografía:** misma familia visual, grosor y tamaño óptico; cada icono interactivo necesita etiqueta accesible y estado cuando corresponda.
- **Movimiento:** animar cambios de estado y orientación, nunca decorar la espera. Interrupciones y navegación rápida no deben dejar capas fantasma ni interacciones bloqueadas.

### Estados que deben diseñarse antes de implementar

Para cada superficie, documentar y comprobar: **vacío, contenido, cargando, sin conexión, error, reintento, éxito, permisos denegados, teclado abierto, texto ampliado, modo oscuro y Reduce Motion**. No fingir persistencia completada. Las operaciones destructivas requieren recuperación o confirmación proporcional al riesgo.

### Presupuesto de rendimiento y observabilidad

Objetivos iniciales de ingeniería, **no resultados medidos**:

- Respuesta visual a toque o pulsación: objetivo ≤100 ms en dispositivo representativo.
- Transiciones cortas: objetivo de fluidez consistente con la frecuencia de pantalla; registrar dropped frames en pruebas reales.
- Pan y zoom: no ejecutar consultas SQLite, serializaciones pesadas ni rerenderizar todo el grafo por frame.
- Espacios grandes: renderizar solo contenido visible y un margen; agrupar por zoom sin perder selección ni posición.
- Autosave: escrituras fuera del hilo de interacción, con indicador de error y recuperación de borrador.
- Instrumentación: medir tiempo de apertura de editor, primer carácter, retorno al lienzo, latencia de búsqueda y fallos de guardado, sin registrar el contenido privado de las notas.

### Matriz mínima de aceptación

| Escenario | Criterio de aceptación |
|---|---|
| Crear y escribir | El primer toque crea una nota; teclado listo; primera pulsación no se pierde |
| Formato en vivo | Escribir `# Viaje`, `! Reservar` y `#viaje` sin salir del campo. Distinguir título, aviso y etiqueta antes de guardar. |
| Comandos y selección | Insertar un emoji y una referencia entre dos palabras. Comprobar cursor, deshacer, rehacer, fuente y reapertura. |
| Referencias y geometría | Crear A → B y B → A. Comprobar una línea, dos puntas, navegación en ambos extremos, recuento y desvío al mover otra nota. |
| Aislamiento | Una coincidencia de otro espacio no aparece en etiquetas, enlaces ni sugerencias. |
| Abrir y volver | Cámara y posición preservadas; sin parpadeo ni superposición residual |
| Editar con medios | Orden, dimensiones y texto persisten al cerrar y reabrir |
| Buscar rápido | Cambiar consulta no muestra respuestas de consultas anteriores |
| Buscar paginado | Error y reintento conservan páginas anteriores sin duplicados |
| Localizar | Nodo visible y reconocible; acción reversible |
| Dibujo | Cambiar instrumentos no genera trazos accidentales |
| Accesibilidad | Funciones esenciales utilizables con VoiceOver/TalkBack y texto ampliado |
| Rendimiento | Pan/zoom estable en un espacio grande de prueba, sin render global por frame |
| Persistencia | Cierre abrupto y reinicio no producen pérdida silenciosa de datos confirmados |

### Protocolo de revisión

Antes de fusionar una mejora visual: (1) comparar captura **antes/después** en iPhone y Android, (2) inspeccionar estados y modo oscuro, (3) probar teclado y lector de pantalla, (4) ejecutar lint, typecheck y pruebas aplicables, (5) registrar diferencias entre especificación e implementación. Si una prueba no pudo ejecutarse, dejarlo explícito en el PR. La estética no sustituye evidencia de funcionamiento.

## Design Excellence — hoja en blanco y precisión espacial (v0.6)

**Filosofía:** *hoja en blanco + computación espacial.* Margen se comporta como papel: silencio visual, superficies planas, tipografía protagonista y controles que aparecen solo cuando hacen falta. Y se comporta como un espacio físico: las notas conservan su sitio, la cámara no se mueve sin permiso y cada trazo, puerto y toque responde con precisión geométrica. **La interfaz desaparece; el espacio permanece.** El rendimiento, la accesibilidad y la estabilidad son parte del diseño, no una capa posterior.

Donde esta sección difiera de valores anteriores (v0.3/v0.4), prevalece esta especificación y `margen/src/design/tokens.ts`.

### Sistema visual implementado

| Ámbito | Especificación | Tokens |
|---|---|---|
| Lienzo y superficies | Lienzo `#FCFCFC`; nota `#FFFFFF`; borde de nota `#E2E2E2` de 1 px; selección `accent-soft` `#EAF3FF` con contorno `accent` `#0066CC` de 2 px; sin sombras, gradientes, cristal ni 3D. Oscuro: lienzo `#101010`, nota `#1A1A1A`, borde `#2E2E2E`, azul `#80BFFF`. | `colors`, `note-surface`, `note-hairline` |
| Texto | Texto `#171717`; atenuado `#666666`; deshabilitado `#6B6B6B` / `#858585` sin opacidad global. | `colors`, `disabled-text`, `disabled-icon` |
| Tipografía | Cuerpo de nota 17/26; encabezado 28/36; título de nodo 18–22 con interlineado ≈1.4 (fragmento 20/28, prosa 19/27, encabezado 22/30, medio 18/26; código 15/23 monoespaciada); extracto 14–16 con interlineado 1.45–1.5; etiqueta 14/20; metadatos 13/19; leyenda 12/16. | `typography` |
| Forma | Radio de nota 14, esquinas continuas; padding 16 y gap 6–8; controles 8; tarjetas/paneles 12; hojas 20; chips y opciones 999; píldora contextual flotante 28 (barra de escritura 24). Retícula base 4. | `radius`, `spacing`, `nodeMetrics` |
| Conectores | Trazo gris `#767676` de 1.25 px constante en pantalla (`non-scaling-stroke`), opacidad base 0.9; 2 px y azul al seleccionar o enfocar; puntas abiertas (chevron 10.5 × 4.8 u, retroceso 0.8 u, marcador +0.35) solo en relaciones dirigidas; puntos de puerto sólidos de 2.75 u sin contorno (simétrica: ambos extremos; dirigida: solo origen; referencia mutua: ninguno); píldora de relación al enfocar; área táctil de 24–32 dp en espacio de pantalla; punto de conexión con caja táctil 44/48 y punto visible de 12. | `connector`, `hitArea` |
| Objetivos táctiles | 44×44 pt iOS/iPadOS, 48×48 dp Android; separación suficiente; ninguna acción central solo por gesto complejo. | `touchTarget`, `touchTargetAndroid` |
| Contraste | WCAG 2.2 AA: texto ≥4.5:1, texto grande ≥3:1, controles, conectores y estados interactivos ≥3:1; verificado en claro y oscuro por `tests/unit/design-contrast.test.ts`. | `design-contrast.test.ts` |
| Movimiento | 120 ms feedback, 200 ms transición, 280 ms énfasis; solo cambios de estado y continuidad espacial; Reduce Motion desactiva animaciones y fades. | `motion`, `useReducedMotion` |

Las clases editoriales (`fragment`, `prose`, `heading`, `code`, `media`) siguen siendo deterministas en `composition.ts`: el contenido decide el ancho y la altura; los fragmentos y medios sueltos se apoyan sobre la página y la prosa conserva superficie de papel. Los valores de la sección «Composición de notas» de v0.3 quedan actualizados por esta tabla.

### Editor — página en blanco

- **Encabezado:** solo regreso, estado de guardado discreto (se anuncia «Guardado» y se desvanece tras ~1.8 s), deshacer/rehacer cuando caben y menú «···». En anchos <360 dp o texto ≥1.75×, el historial se pliega al menú.
- **Página:** columna de 720 con margen 24; cuerpo 17/26; encabezado H1 28/36 peso 700, H2 22/30, H3 19/26, H4–H6 17/24; párrafos con 16 de aire; sin campo de título obligatorio.
- **Boceto inline:** sin fondo, marco ni tarjeta; trazo mínimo 1.5 y proporción original; selección como superposición de 2 px con radio de tarjeta.
- **Enlace contextual:** «Relacionar pensamientos →» en azul al final del contenido con texto, solo en edición en vivo; área táctil 44/48.
- **Fila contextual flotante:** píldora blanca (`surface`), borde `noteHairline`, altura 52, ancho máximo 420, radio 28 en herramientas y 24 en sugerencias, controles 44/48; el inset inferior queda fuera de la píldora. Al leer o sin foco de escritura no se muestra.
- **Errores:** banda persistente con «No se guardó» y «Reintentar»; nunca se finge éxito.

### Inteligencia espacial

- **Asignación de puertos:** `allocateConnectorPorts` reparte los extremos que comparten cara a partir del grafo completo, incluidos extremos remotos (no solo lo montado), en orden determinista por posición natural del extremo opuesto e ID. Los anclajes se centran en la cara con separación 16–32 u y margen de 18 u desde las esquinas; con más de 6 conexiones en una cara se usa todo el ancho útil. Las conexiones paralelas no comparten punto de salida.
- **Esquiva de obstáculos:** la ruta natural es recta en la banda compartida o curva corta con tangentes perpendiculares a las caras (controles 24–110 u, `controlDistance(gap, lateral)`). Si cruza una nota visible, `routeEdge` rodea por un pasillo superior/inferior o izquierdo/derecho con polilínea ortogonal, radio 12 u y holgura 14 u, y vuelve a la cara enfrentada cuando es posible. Presupuestos: 180 rutas con esquiva en detalle, presupuesto denso de 300 y total de 420, con prioridad para selección, foco, conexión en curso y sugerencias; el resto degrada a geometría natural. Caché acotada (2048) invalidada por geometría, obstáculos y revisión. En zoom compacto o con más de 80 rutas visibles, el trazo normal reduce su opacidad (0.82/0.86) para no competir con el contenido.
- **Separación de aristas:** sin duplicados por par; referencias mutuas comparten una línea con punta en cada extremo; la relación manual prevalece sobre la referencia; las flechas apuntan al destino real y tocar una punta abre esa nota. Puntas abiertas de 10.5 u y puntos sólidos de 2.75 u sin contorno; ninguna punta ni punto en referencias mutuas.
- **Zoom semántico:** detalle ≥65%, compacto 30–65%, resumen <34%, con histéresis 60–70% y 30–38% para evitar parpadeo. Compacto conserva la huella medida y la identidad del nodo; retira extracto y metadatos. Selección, movimiento, conexión y sugerencias fuerzan detalle (entrada ≥0.72) sin montar nodos ilimitados.
- **Agregación:** en resumen, celdas estables de 768 u se dibujan como pilas de hojas con conteo y título representativo; las conexiones entre regiones se agregan sin dirección y se ponderan por volumen; tocar una pila acerca la cámara a 65%. No se reorganizan posiciones.
- **Hit testing espacial:** índice de rejilla de 512 u y consulta por viewport con margen de 320 u; el toque sobre una conexión prueba la polilínea ruteada real, no la caja de los extremos; soltar una conexión acepta 16 px de tolerancia en pantalla; un toque libre crea la nota en el punto más cercano libre (`findFreeSpot`, separación 24 u) sin mover notas existentes.
- **Revelación progresiva:** lienzo vacío con «Toca para escribir», búsqueda y menú; mapa con notas y líneas; escritura con regreso, título y fila contextual; selección, movimiento y conexión solo con paneles contextuales; acciones generales en hojas nativas. Sin barras permanentes.
- **Rendimiento como diseño:** presupuesto de nodos visibles (140) y rutas; trabajo de arrastre, zoom y vista previa de conexión en el hilo de UI; SVG agrupado por color/grosor; sin consultas SQLite ni recorridos completos por frame; degradar detalle antes que bloquear.

### Contratos de interacción

| Entrada | Comportamiento | Alternativa accesible |
|---|---|---|
| Tocar una nota | Abre el editor en el documento; no mueve la cámara. | Activar/Enter sobre la nota enfocada; lista de notas. |
| Pulsación larga en nota | Tras 420 ms y ≤10 px abre el menú anclado (Conectar, Seleccionar, Más…). | Acción accesible «Acciones de nota»; menú desde la lista. |
| Arrastrar nota | Un puntero, umbral 8 px; mueve en coordenadas del mundo, háptica ligera al iniciar/terminar y persiste al soltar; si falla el guardado revierte a la posición confirmada. | Modo Mover con cruceta de 24 u; acciones de movimiento en la lista. |
| Pellizcar | Zoom anclado al foco entre 15% y 250%; el pan de fondo con un dedo no mueve notas. | Controles acercar/alejar, restablecer y encuadrar; «Localizar». |
| Tocar vacío | Crea una nota en el punto libre más cercano; con selección o menú activo primero cierra o deselecciona; en resumen no crea notas. | «Nueva nota» en el menú; no iniciar nota mientras se desplaza o selecciona. |
| Tocar una conexión | La enfoca: resalta en azul, muestra el tipo junto a la línea y abre el control contextual (tipo, invertir dirección si procede, quitar). Las referencias abren la nota destino. | Lista de conexiones con tipo, dirección y quitar (con confirmación). |
| Arrastrar conector | Desde el punto azul del borde derecho: vista previa discontinua azul en el hilo de UI; soltar sobre otra nota crea la relación (o enfoca la existente); soltar fuera conserva el origen en modo conectar. | Tocar el punto y luego la nota destino; hoja «Conectar» con búsqueda. |
| Selección múltiple | Desde el menú o pulsación larga: tocar alterna; panel con seleccionar/deseleccionar todo, mover, conectar (2), exportar y listo. | Casillas en «Lista de notas»; acciones equivalentes. |
| Lector de pantalla | Cada nota anuncia título, extracto, número de conexiones y estado; los grupos anuncian «N notas en esta región. Acercar»; las sugerencias IA se anuncian con motivo; el foco se restaura al cerrar menús. | Lista lineal paginada de notas y conexiones, con abrir, localizar, seleccionar y quitar. |
| Reduce Motion | Sustituye transiciones de cámara y ruta por cambios inmediatos; sin parallax ni animación automática. | Preferencia del sistema. |

### Rúbrica de excelencia (8 dimensiones, pesos propuestos)

Puntuar cada dimensión de 0 a 5; nota final = Σ(peso × puntuación / 5) sobre 100. Los pesos son una propuesta de evaluación, no resultados medidos.

| Dimensión | Peso | Qué se evalúa |
|---|---:|---|
| Usabilidad | 20 | Éxito en tareas críticas en un gesto, claridad de acciones, alternativas a gestos, recuperación de errores, carga cognitiva mínima. |
| Accesibilidad | 20 | WCAG 2.2 AA, VoiceOver/TalkBack, foco, teclado, texto ampliado, 44/48, Reduce Motion, alternativas a arrastre. |
| Rendimiento y estabilidad | 20 | Respuesta ≤100 ms, pan/zoom fluido, sin jank ni pérdidas de datos; grafos densos sin degradación; recuperación ante errores. |
| Precisión visual | 10 | Retícula, tipografía, contraste, radios, alineación óptica, ausencia de decoración no funcional. |
| Calidad de interacción | 10 | Gestos predecibles, sin conflictos, feedback inmediato y proporcionado, prevención de acciones accidentales. |
| Coherencia espacial | 10 | Niveles de zoom, conectores, puertos, agregación y orientación consistentes; el mapa se comporta como espacio. |
| Comportamiento nativo | 5 | Convenciones iOS/Android, teclado, back, menús, permisos, selección de texto y hápticas del sistema. |
| Continuidad y movimiento | 5 | Cámara y selección restauradas, transiciones reversibles, sin parpadeo ni saltos, Reduce Motion respetado. |

**Puerta de aprobación:** cualquier fallo crítico de accesibilidad (bloqueo con lector de pantalla o teclado, contraste insuficiente en una función esencial), de estabilidad (crash, cuelgue, pérdida de datos o persistencia rota) o de integridad (borrado o sobrescritura silenciosa, fuga entre espacios, exportación fuera de alcance) **bloquea la aprobación**, con independencia de la puntuación estética. El resto se evalúa con evidencia de dispositivo, capturas y pruebas; la ausencia de evidencia se registra como riesgo.

### Obsesión por el detalle — lista verificable

- [ ] **Alineación óptica:** iconos, títulos y líneas sobre la retícula de 4; centrado visual, no solo aritmético; sin bordes borrosos por fracciones.
- [ ] **Consistencia de radios:** radios desde `tokens.ts` (nota 14, control 8, tarjeta 12, hoja 20, píldora 999); sin 10/16/22 ad hoc.
- [ ] **Sin saltos de posición:** la nota mantiene la posición soltada mientras se confirma el guardado y revierte si falla; la altura medida no desplaza el contenido.
- [ ] **Hápticas con significado:** tick de selección, impacto ligero al iniciar o terminar un arrastre o conexión, éxito al guardar una relación; nunca la única señal; respetan el ajuste del sistema.
- [ ] **Cámara y selección restauradas:** al volver del editor se conserva encuadre y selección; «Localizar» ofrece volver al encuadre anterior; abrir una nota no mueve la cámara.
- [ ] **Anclas estables al arrastrar:** menús y controles anclados siguen a su nota o ruta; el punto de conexión permanece en el borde; la vista previa nace del puerto real; la ruta se recalcula al soltar.
- [ ] **Sin parpadeo de zoom:** histéresis en umbrales, misma identidad de nodo, cambio de nivel sin remontar, marcadores en bucket de zoom, sin reconstruir rutas por frame.
- [ ] **Prevención de accidentes:** umbral de arrastre 8 px, margen de toque junto a nota 4 u, pulsación larga 420 ms, la pinza no mueve nodos, borrados con confirmación o recuperación, sin gestos complejos como única vía.
- [ ] **Estabilidad en grafos densos:** presupuestos de nodos y rutas, cachés acotadas, lotes SVG, caída controlada a geometría natural y pruebas con 20+ vecinos, obstáculos y >300 conexiones.
- [ ] **Texto ampliado y pantallas pequeñas:** 320/360 dp sin desbordes, 200% de texto sin recortes, áreas seguras, modo oscuro con contraste AA; comprobar en dispositivo real.

## Identidad — lentes de pensamiento, desprender, naturalezas y continuidad (v0.7)

Implementado en `margen/src/features/lenses/`, `margen/src/features/editor/` y `margen/src/features/canvas/`. La exploración de concepto, sus brechas honestas y la hoja de ruta viven en [`margen/docs/IDENTITY_EXPLORATION.md`](margen/docs/IDENTITY_EXPLORATION.md); la síntesis operativa de investigación (HIG, Material, WCAG, UX espacial, suavidad RN/Expo) en [`margen/docs/RESEARCH_GUIDELINES.md`](margen/docs/RESEARCH_GUIDELINES.md) y las fuentes primarias en `margen/docs/research/*.md`. El margen interactivo persistente (anotaciones por bloque, esquema v5) y las constelaciones siguen **pendientes**.

### Lentes de pensamiento

- Cinco modos de percepción sobre el mismo grafo: **Explorar** (estado base), **Preguntar** (callout `?` con texto o primera línea significativa que termina en `?`, ignorando código), **Relacionar** (notas con conexiones o referencias `nota://` y todas las aristas dibujadas), **Recordar** (notas de ≥7 días; si no hay, el cuarto más antiguo, al menos una), y **Enfocar** (notas seleccionadas y sus vecinos directos).
- `evaluateLens` (`lensPresentation.ts`) es puro y solo devuelve conjuntos de IDs a enfatizar (`highlightedNoteIds`, `highlightedEdgeIds`), `hint` y recuento. Nunca mueve notas, no cambia la cámara ni la selección y no desmonta nodos.
- La lente es estado transitorio (`useCanvasState`). La píldora `LensPill` de la barra superior abre `LensSheet` (`radiogroup` con `RadioRow` e icono/descripción, «Mostrar todo», objetivos 44/48). Con una lente activa se muestra una pista superior «Lente · resultado» con acción «Salir»; el cambio se anuncia una sola vez con `useAnnounceChange` («Lente Preguntar. 3 de 10 notas destacadas…»). Atrás/Escape sale primero de la lente.
- Énfasis: notas resaltadas con borde azul de 1.5 px; atenuadas con fondo `subtle` y aviso accesible «Atenuada por la lente activa»; selección y destino siempre tienen prioridad. Aristas resaltadas en azul a 1.5 px; el resto, `connector` con opacidad 0.18. En `overview` el énfasis se desactiva visualmente para no forzar el montaje de nodos (sin aviso textual específico de zoom). Sin animación de entrada.

### Desprender pensamiento

- Con selección de texto en edición en vivo aparece `DetachActionBar`: píldora con vista previa silenciosa y acción «Desprender en nota nueva» (44/48, estado ocupado «Desprendiendo…»). La misma acción existe en el menú de la nota («Desprender selección en nota nueva») como alternativa accesible sin arrastre.
- `buildDetachedThought` (`detachThought.ts`) normaliza CRLF/CR, compacta líneas en blanco excesivas y construye `fragmento + "\n\n— Desprendido de [Título](nota://id)"` con el enlace Markdown estándar de `noteLink`; `canvasEdges`, `noteLinks` y `remapNoteLinks` derivan la línea dirigida y la restauración de paquetes la reconoce sin sintaxis nueva. La nota fuente se guarda antes (`flushSave`) y su cuerpo nunca se modifica. Si el fragmento deja una valla de código sin cerrar, la referencia queda dentro del bloque.
- `detachedPlacement` coloca la nota nueva **48 u a la derecha** del origen (ancho por defecto 272). Se crea en el espacio activo con `saveNote`, háptica de éxito y toast «Pensamiento desprendido.» con acción «Deshacer» que elimina la nota hija y avisa si falla. No existe todavía tabla de anotaciones ni esquema v5.

### Naturalezas de nota

- `composeNote` añade `nature: 'standard' | 'question' | 'quote' | 'list'` mediante `detectNoteNature`, ortogonal a `kind` (`fragment`, `heading`, `prose`, `media`, `code`). Precedencia: cita > lista/tarea > pregunta; medios y separadores se ignoran y los bloques de código siempre son `standard`.
- **Pregunta:** marca discreta `?` (`marker`, silenciosa para lector de pantalla; el prefijo accesible «Pregunta.» cubre el título sin interrogante). **Cita:** siempre papel/prosa, título y extracto en cursiva con peso 500, sin tracking y filete lateral. **Lista:** peso 500 conservando marcadores. `naturePrefix` completa la etiqueta accesible.
- La caché por contenido de `composeNote` refleja la naturaleza. `comp.surface` (`ink`/`paper`/`media`) se calcula, pero `NoteNode` todavía pinta `noteSurface` en todos los casos: la promesa de fragmentos y medios sin tarjeta sigue pendiente.

### Continuidad visual de apertura

- Al abrir una nota desde el lienzo, `useCanvasActions.openNote` calcula el rect de la nota en pantalla (`rect × zoom + pan`) y lo pasa como `originX/Y/W/H` por la ruta `nota/[id]`. `enterTransition.ts` valida y acota esos parámetros (`parseOriginRect`), deriva la transformación origen→pantalla completa (`originTransform`) y la interpola con `enterTransformAt`/`enterOpacityAt`.
- `EnteringPage` en `src/app/nota/[id].tsx` monta la animación solo cuando el documento ya está cargado: `ENTER_DURATION_MS = 220`, opacidad `0.4 → 1`, curva de salida suave; no bloquea foco, teclado ni el primer carácter. Con Reduce Motion, sin origen válido o sin dimensiones se muestra directamente. El regreso restaura cámara y posición (persistencia por espacio) sin animación.
