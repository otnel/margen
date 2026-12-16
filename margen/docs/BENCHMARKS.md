# Benchmarks espaciales — lienzo

Medición del dominio del lienzo (`src/features/canvas/spatial.ts` y geometría de
`layout.ts`) sobre datos sintéticos en memoria. No mide SQLite, renderizado
nativo, frame time, memoria del dispositivo ni batería. Los objetivos de
`DESIGN.md` son metas de ingeniería; este documento reporta lo observado, no
los certifica.

## Entorno de la medición

| | |
|---|---|
| Fecha | 2026-12-16 (última ejecución sobre `61a79f1`) |
| Máquina | Desktop Windows 11 Pro (10.0.26300) |
| CPU | AMD Ryzen 7 5700X, 8 núcleos / 16 hilos |
| RAM | 15.9 GB |
| Runtime | Bun 1.4.4 (TypeScript directo) |
| Comando | `bun run tests/benchmarks/spatial.ts` (desde `margen/`) |
| Corpus por defecto | 1 000, 10 000 y 100 000 notas |
| Duración observada | 4.5–8.4 s en cinco corridas cronometradas (5.3 s en la corrida reportada) |

La tabla de resultados corresponde a una corrida completa de 5.3 s ejecutada
en esta máquina tras asentarse las ediciones concurrentes. La duración ya está
muy por debajo del presupuesto de ~60 s. Otras corridas del mismo script
variaron por carga concurrente del entorno (ver «Variabilidad y límites»). No
es una medición en dispositivo iOS/Android ni en el «dispositivo de referencia»
que `DESIGN.md` deja abierto.

## Cómo ejecutarlo

```sh
cd margen
bun run tests/benchmarks/spatial.ts
# Tamaños explícitos (mismo orden posicional que el benchmark anterior):
bun run tests/benchmarks/spatial.ts 1000 10000 100000
```

La salida son líneas JSON, una por escenario, más una nota final:

- `benchmark: "spatial-index"`: `indexNotes` y `queryNotes` por tamaño. Conserva
  los campos históricos `count`, `iterations`, `indexMs` (primera corrida en
  frío), `queryP50Ms`, `queryP95Ms` y `maxVisible`.
- `benchmark: "overview"`: `groupNotes` y `groupConnections`.
- `benchmark: "canvas-routes"`: `buildCanvasRoutes` en tres escenarios.

El script es determinista en su estructura: el mismo comando produce los mismos
conteos (`groupCount`, `routes`, `detours`, etc.) en cada corrida.

## Metodología

### Datos sintéticos

- Generados con un hash de 32 bits por índice (sin `Math.random`): 1k es prefijo
  exacto de 10k y de 100k.
- Rejilla de 24 columnas; celdas de 300 × 220 u; jitter determinista de ±45 u en
  x y ±35 u en y. Cada nota tiene `placement` de 236 × 104 u; el ancho real lo
  deriva `rectForNote` según la composición editorial.
- Mezcla editorial determinista por `índice % 10`: 40 % fragmento (`Idea N`),
  30 % prosa, 10 % encabezado (`# Tema N`), 10 % código (bloque `ts`) y 10 %
  media (`imageUri`, 1 adjunto).
- Para el resumen: 2 aristas por nota (`i → i+4` e `i → i+96` módulo N) que
  cruzan celdas de 768 u, agrupables en `groupConnections`. 200 000 aristas en
  100k notas.

### Cachés del dominio y alcance de «frío»

El código actual cachea la composición y el rectángulo por objeto de nota:

- `spatial.ts` mantiene `NOTE_RECT_CACHE`, un `WeakMap` por objeto
  `NoteWithPlacement`; `measuredRect` reutiliza el `rectForNote` medido mientras
  no cambien `body`, `attachmentCount`, `imageUri`, `hasSketch`,
  `sketchAttachmentId`, `placement.x`, `placement.y` ni `placement.height`.
- `composition.ts` cachea `composeNote` por objeto (WeakMap) y por contenido
  (LRU acotada de 5 000 entradas), invalidando si cambia el contenido relevante.

El benchmark reutiliza los mismos objetos de nota entre repeticiones y suites
(index → resumen). Por eso:

- La columna **fría** de `indexNotes` paga la composición completa por nota y
  llena ambas cachés; representa el costo de indexar un corpus nuevo.
- Las repeticiones **calientes** de `indexNotes`, y las suites de resumen, miden
  la rejilla/agrupación/agregación con los rectángulos ya cacheados: no incluyen
  composición editorial. En `groupNotes`/`groupConnections`, «frío» significa
  primera invocación de esa operación, pero el corpus ya pasó por `indexNotes` y
  su composición ya está caliente.
- `buildCanvasRoutes` llama a `rectForNote` para cada nota montada en cada
  llamada; con los mismos objetos de nota `composeNote` acierta en caché. Aun
  así reconstruye rectángulos, rejilla, candidatos, claves y consulta de
  obstáculos en cada llamada. `RouteCache` solo evita recalcular `routeEdge`.
- `routeEdge` ignora los rectángulos de los propios extremos como obstáculos;
  el resto de la lógica de esquiva no cambia los conteos estructurales.

### Frío / caliente y percentiles

- **Frío**: primera invocación medida de la operación sobre ese conjunto dentro
  de este proceso. Solo el primer escenario de cada tipo incluye compilación JIT
  en frío; los escenarios posteriores comparten JIT ya caliente, aunque su
  primera llamada sigue siendo «fría» respecto a su conjunto/caché. Para
  `indexNotes`, el primer escenario (1k) es el único con JIT y composición
  completamente frías; 10k y 100k ya tienen JIT caliente pero sí pagan la
  primera composición de sus propias notas.
- **Caliente**: llamadas posteriores. Se llama `Bun.gc(false)` entre
  repeticiones, fuera del cronómetro, para reducir ruido de heap. Dentro del
  bucle de consultas no se fuerza GC.
- Repeticiones (`N`) por tamaño: 20 en 1k, 9 en 10k, 4 en 100k. En rutas: 15
  (denso), 25 (disperso amplio) y 15 (disperso 300 visible). La caché de rutas
  se llena una vez y luego se miden llamadas con `RouteCache` caliente.
- `p50` y `p95` usan rango más cercano (`ceil(N · p)`). Con pocas repeticiones
  (4–15) el p95 se acerca al máximo observado; `N` aparece en cada tabla. La
  salida JSON conserva también mínimos y máximos del bloque caliente.
- `nodes/s`: elementos procesados o devueltos según la operación, divididos
  entre el tiempo indicado:
  - `indexNotes`: notas indexadas / s (en caliente, notas ya cacheadas / s).
  - `queryNotes`: notas visibles devueltas (mediana de resultados) / s a la
    latencia p50.
  - `groupNotes`: notas agrupadas / s.
  - `groupConnections`: notas del grafo / s y aristas agregadas / s.
  - `buildCanvasRoutes`: notas montadas enrutadas / s y rutas construidas / s.

### Consultas

`queryNotes` se mide con pantalla de 400 × 800 u y overscan de 320 u. El bucle
hace 10 consultas de calentamiento y 200 cronometradas, alternando zoom 1 y 0.5,
con la cámara centrada en `notes[(i · 7919) mod N]`. La consulta «fría» se mide
aparte antes del calentamiento; incluye la primera búsqueda en celdas de 512 u y
la posible compilación JIT en 1k.

### Escenarios de rutas

- **`dense-viewport-300`**: 300 notas de prosa (ancho 236 u, alto 104 u) en
  rejilla 20 × 15 con separación 280 × 200 u; viewport 6000 × 3200 u que las
  contiene todas; 900 aristas internas (3 por nota, destinos `+1`, `+21`, `+57`).
  Nivel `detail`, presupuestos por defecto (`DENSE_EDGE_BUDGET=300`,
  `FULL_ROUTE_BUDGET=180`). Los puertos se calculan una vez fuera del cronómetro
  con `allocateConnectorPorts`, como hace `src/app/index.tsx`; dentro de
  `buildCanvasRoutes` sí se reconstruyen los rectángulos y la rejilla (las
  composiciones individuales aciertan en la caché por objeto).
- **`sparse-wide-1000`**: 1000 notas y 1000 aristas (≈1 por nota, destino
  desplazado 1–80 según hash) en un mundo amplio. Cámara centrada en la nota 512,
  zoom 0.5. Se montan las 45 notas visibles con overscan y sus 83 aristas
  incidentes (51 sobreviven al recorte por viewport); los rectángulos de las
  1000 notas se pasan como `endpointRects`, igual que `src/app/index.tsx`.
- **`sparse-300-all-visible`**: 300 notas dispersas en rejilla 20 × 15 con
  separación 700 × 520 u, todas visibles en viewport 14000 × 7800 u, con 300
  aristas (1 por nota). Nivel `detail`.

## Resultados medidos

### 1. `indexNotes` y `queryNotes`

| Notas | `indexNotes` frío ms | frío notes/s | `indexNotes` caliente p50 / p95 ms (N) | caliente notes/s | `queryNotes` p50 / p95 ms | consulta fría ms | visibles p50 / máx | visibles/s (p50) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 000 | 30.22 | 33 086 | 0.70 / 1.03 (20) | 1 420 858 | 0.014 / 0.032 | 1.066 | 29 / 110 | 2 013 889 |
| 10 000 | 158.95 | 62 915 | 4.88 / 7.61 (9) | 2 050 315 | 0.022 / 0.052 | 1.771 | 30 / 111 | 1 369 863 |
| 100 000 | 2 028.44 | 49 299 | 79.73 / 85.86 (4) | 1 254 241 | 0.063 / 0.157 | 5.188 | 30 / 111 | 479 233 |

**Notas por operación**

- **`indexNotes`**: recorre las notas, obtiene el rectángulo (`measuredRect`) y
  reparte cada una en celdas de 512 u. En frío incluye la composición editorial
  de cada nota (≈30–63k notas/s; ~2.0 s con 100k). En caliente, con los mismos
  objetos de nota y ambas cachés llenas, baja a 0.7 ms / 4.9 ms / 79.7 ms
  (≈1.25–2.05M notas/s); ese tiempo es casi todo inserción en `Map` y celdas de
  rejilla. El índice devuelto tiene 0 notas «large» en los tres tamaños.
- **`queryNotes`**: intersección sobre las celdas de 512 u que cubre el
  rectángulo visible (400 × 800 u + overscan 320 u) con deduplicación por id y
  prueba exacta de intersección. p50 va de 0.014 a 0.063 ms y p95 de 0.032 a
  0.157 ms; devuelve 29–30 notas en mediana y 110–111 como máximo (zoom 0.5).
  La primera consulta fría tarda 0.6–5.2 ms en la corrida reportada (con un
  pico atípico de 12.8 ms en otra corrida), muy por encima de la mediana por
  arranque/JIT, pero irrelevante frente al objetivo de 100 ms.

### 2. Resumen: `groupNotes` y `groupConnections`

| Notas | Aristas | `groupNotes` frío ms | `groupNotes` caliente p50 / p95 ms (N) | notes/s | Grupos | `groupConnections` frío ms | caliente p50 / p95 ms (N) | notes/s (caliente) | aristas/s | Grupos de aristas |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 000 | 2 000 | 1.25 | 0.45 / 0.94 (20) | 2 232 143 | 127 | 1.23 | 1.11 / 1.47 (20) | 902 935 | 1 805 869 | 528 |
| 10 000 | 20 000 | 2.57 | 2.82 / 3.35 (9) | 3 540 074 | 1 200 | 8.75 | 7.61 / 8.94 (9) | 1 313 491 | 2 626 982 | 5 240 |
| 100 000 | 200 000 | 55.33 | 36.96 / 38.87 (4) | 2 705 847 | 11 940 | 157.90 | 135.76 / 148.33 (4) | 736 573 | 1 473 147 | 52 456 |

**Notas por operación**

- **`groupNotes`**: una pasada sobre las notas agrupando por centro en celdas de
  768 u y expandiendo el rectángulo de cada grupo. Usa los rectángulos cacheados
  por `measuredRect`; por eso su «frío» (tras `indexNotes`) es solo 1.25 / 2.57 /
  55.33 ms y el caliente 0.45 / 2.82 / 36.96 ms. Los conteos de grupos son
  deterministas: 127, 1 200 y 11 940.
- **`groupConnections`**: reconstruye un `Map` nota→clave de celda (768 u) y
  luego agrega las aristas como conexiones no dirigidas entre celdas. Es más
  costoso que `groupNotes` porque hace una pasada adicional sobre notas y otra
  sobre aristas: con 100k notas y 200k aristas tarda 135.8 ms p50 en caliente
  (≈737k notas/s y ≈1.47M aristas/s). No reutiliza el `Map` de claves de
  `groupNotes`; aun así los rectángulos subyacentes salen de caché.

### 3. `buildCanvasRoutes`

| Escenario (nivel `detail`) | Notas montadas / grafo | Aristas candidatas / grafo | Rutas | Detours | Frío ms | Caliente p50 / p95 ms (N) | notas/s | rutas/s | Caché caliente p50 / p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `dense-viewport-300` | 300 / 300 | 900 / 900 | 300 | 66 | 33.44 | 15.33 / 26.09 (15) | 19 564 | 19 564 | 9.25 / 11.15 |
| `sparse-wide-1000` | 45 / 1 000 | 83 / 1 000 | 51 | 7 | 14.39 | 7.30 / 8.28 (25) | 6 164 | 6 986 | 7.08 / 8.02 |
| `sparse-300-all-visible` | 300 / 300 | 300 / 300 | 300 | 127 | 22.83 | 14.46 / 16.64 (15) | 20 740 | 20 740 | 9.40 / 12.46 |

**Notas por operación**

- **`dense-viewport-300`**: 300 notas montadas, 900 aristas candidatas; el
  presupuesto recorta a 300 rutas y 180 con esquiva de obstáculos; 66 terminan
  en `detour`. Sin caché de rutas: 33.4 ms en frío, 15.3 ms p50 / 26.1 ms p95 en
  caliente (la mediana cabe justo en 16.7 ms; el p95 no). Con `RouteCache`
  caliente baja a 9.3 / 11.2 ms, pero no a cero porque cada llamada rehace
  rectángulos, rejilla, selección, claves y consulta de obstáculos; solo se
  ahorra `routeEdge` en las 300 rutas.
- **`sparse-wide-1000`**: 1 000 notas en el grafo, 45 montadas, 83 aristas
  candidatas; el recorte por viewport deja 51 rutas (7 detours) en 7.3 ms p50 /
  8.3 ms p95. La caché apenas mejora (7.1 / 8.0 ms) porque hay pocas rutas que
  recalcular y domina el trabajo por llamada (reconstruir rectángulos de las 45
  notas -con composición cacheada-, rejilla, candidatos, claves y obstáculos).
- **`sparse-300-all-visible`**: 300 notas dispersas pero todas visibles; se
  construyen 300 rutas con 127 detours en 14.5 ms p50 / 16.6 ms p95 (caché
  9.4 / 12.5 ms). Se parece al denso aunque haya 300 aristas en vez de 900:
  manda el número de notas montadas y el presupuesto de rutas completas (180),
  no solo la densidad de aristas.

## Interpretación frente a los objetivos de `DESIGN.md`

Objetivos citados de `DESIGN.md` (Quality Gates y F14): consulta espacial
**p95 ≤ 100 ms** para viewport con presupuesto de nodos; pan/zoom orientado a
**60 fps (16.7 ms/frame)**, degradando detalle antes que bloquear; corpus
escalonado **1k, 10k, 100k, 1M**; índice incremental y consultas espaciales en
F14. Son metas provisionales de ingeniería, no mediciones certificadas.

- **Consulta espacial: muy por debajo del objetivo en dominio.** El p95 de
  `queryNotes` va de 0.032 ms (1k) a 0.157 ms (100k), entre ~640 y ~3 100 veces
  por debajo de 100 ms, y crece poco con el corpus (~4.9× al multiplicar notas
  por 100): la consulta toca solo celdas de la rejilla, no el grafo completo.
  El viewport devuelve ~30 notas en mediana y como máximo 111 (zoom 0.5 con
  overscan). La consulta fría (0.6–5.2 ms, con picos de hasta 12.8 ms) sigue
  lejos de 100 ms. Esta cifra no incluye cargar notas/aristas desde SQLite ni
  renderizar en el dispositivo; valida el componente de dominio, no el flujo
  end-to-end.
- **El costo del índice está dominado por la primera composición.** Indexar un
  corpus nuevo de 100k notas tarda ~2.0 s en frío (~49k notas/s; rango
  1.68–3.36 s entre corridas), porque `measuredRect` → `rectForNote` →
  `composeNote` compone cada nota por primera vez. Repetir `indexNotes` sobre
  los mismos objetos de nota cuesta ~80 ms (~1.25M notas/s) porque las cachés
  `NOTE_RECT_CACHE` y `COMPOSITION_*` reutilizan el trabajo. Es decir: el CPU
  de escritorio puede reindexar 100k notas ya compuestas en unos 65–126 ms, pero
  un corpus nuevo (objetos nuevos, p. ej. recargado de SQLite) sigue costando
  ~2 s. En `src/app/index.tsx` el índice se memoiza sobre `notes`; cualquier
  cambio que reemplace los objetos de nota reconstruye el índice y paga el costo
  frío. Sigue lejos de los 100 ms por cambio y hace falta el índice
  incremental/persistido que describe `DESIGN.md` (F14, R*Tree o tiles).
- **Resumen (`groupNotes` / `groupConnections`).** Con las cachés por nota,
  ambos son mucho más baratos que la primera indexación: con 100k notas,
  `groupNotes` tarda ~37 ms p50 en caliente (55 ms en su primera llamada) y
  `groupConnections` ~136 ms p50 (158 ms la primera), incluyendo 200k aristas.
  En 1k–10k el resumen es interactivo en este equipo (0.5–8.9 ms p50); a 100k
  `groupNotes` es viable en un frame/tick, pero `groupConnections` (~136 ms)
  sigue siendo perceptible sin caché de claves o índice persistido. Ninguna de
  las dos operaciones es incremental: recorren todas las notas y aristas en cada
  llamada.
- **Rutas densas: mediana dentro del presupuesto de frame, p95 por encima.**
  Con 300 notas visibles y 900 aristas candidatas, el presupuesto recorta a 300
  rutas y 180 con esquiva de obstáculos; 66 terminan en `detour`. La construcción
  caliente sin caché tarda 15.3 ms p50 / 26.1 ms p95: la mediana cabe en 16.7 ms,
  pero el p95 lo supera, y la primera llamada (33.4 ms, con JIT) tampoco cabe.
  La caché de rutas baja a 9.3 ms p50 / 11.2 ms p95, pero no a cero: cada
  llamada reconstruye los 300 rectángulos, la rejilla y la selección, y consulta
  obstáculos antes de resolver la clave; `RouteCache` solo evita recalcular
  `routeEdge`. Es trabajo de dominio en escritorio, sin render SVG ni frame
  time; no permite afirmar 60 fps en dispositivo.
- **Grafos dispersos.** El recorte por viewport funciona: en `sparse-wide-1000`
  (1000 notas y 1000 aristas en el mundo, 45 montadas, 83 candidatas) solo se
  construyen 51 rutas en 7.3 ms p50. Con 300 notas dispersas pero todas
  visibles, el trabajo se parece al denso (300 rutas, 127 detours, 14.5 ms p50):
  lo que manda es el número de notas montadas y el presupuesto de rutas
  completas (180), no solo la densidad de aristas.
- **Escalado del corpus.** Con cachés calientes, el índice y el resumen crecen
  aproximadamente lineales con N (el índice caliente pasa de 0.7 a 4.9 a 79.7 ms
  para 1k/10k/100k; `groupNotes` de 0.45 a 2.82 a 37 ms) y la primera
  composición también (~30–63k notas/s). Las consultas son aproximadamente
  independientes de N. No se midió 1M por defecto: el script acepta el tamaño,
  pero excedería el presupuesto de ~60 s y memoria de esta máquina sin un
  presupuesto de ejecución mayor. No se afirma soporte para 1M.

## Variabilidad y límites

- Cinco corridas completas cronometradas del script en esta máquina, mientras
  otros procesos y ediciones del entorno estaban activos, tardaron 8.4 s, 6.5 s,
  4.6 s, 4.5 s y 5.3 s (la reportada). Rangos observados:
  - `indexNotes` 100k frío: 1.68–3.36 s.
  - `indexNotes` 100k caliente p50: 65.2–126.1 ms.
  - `queryNotes` 100k p95: 0.128–0.175 ms; consulta fría 100k: 0.59–12.83 ms.
  - `groupNotes` 100k caliente p50: 29.1–54.4 ms.
  - `groupConnections` 100k caliente p50: 105.1–185.5 ms.
  - `dense-viewport-300` caliente p50 / p95: 13.0–21.4 / 24.1–42.8 ms.
  - `sparse-wide-1000` caliente p50: 6.6–11.0 ms.
  - `sparse-300-all-visible` caliente p50: 13.4–24.8 ms.
  Los conteos estructurales (grupos, grupos de aristas, rutas, detours,
  visibles máximos, notas montadas) fueron idénticos entre corridas; solo
  variaron los tiempos. Para comparar cambios, ejecutar sin procesos pesados
  concurrentes y comparar p50/p95 de la misma corrida, no valores puntuales.
- **No medido**: SQLite/lectura desde disco, serialización, render nativo,
  frame time/jank, memoria RSS, batería, 1M notas, dispositivos iOS/Android,
  ni el dispositivo de referencia pendiente en `DESIGN.md`. El benchmark no
  sustituye la evidencia de rendimiento en dispositivo que pide
  `docs/DESIGN_QUALITY_GATES.md`.
- El benchmark no modifica `src/`; mide las funciones exportadas tal como están.
