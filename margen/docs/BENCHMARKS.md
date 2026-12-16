# Benchmarks espaciales — lienzo

Medición del dominio del lienzo (`src/features/canvas/spatial.ts` y geometría de
`layout.ts`) sobre datos sintéticos en memoria. No mide SQLite, renderizado
nativo, frame time, memoria del dispositivo ni batería. Los objetivos de
`DESIGN.md` son metas de ingeniería; este documento reporta lo observado, no
los certifica.

## Entorno de la medición

| | |
|---|---|
| Fecha | 2026-12-16 |
| Máquina | Desktop Windows 11 Pro (10.0.26300) |
| CPU | AMD Ryzen 7 5700X, 8 núcleos / 16 hilos |
| RAM | 15.9 GB |
| Runtime | Bun 1.4.4 (TypeScript directo) |
| Comando | `bun run tests/benchmarks/spatial.ts` (desde `margen/`) |
| Corpus por defecto | 1 000, 10 000 y 100 000 notas |
| Duración observada | 27.7–48.1 s en cuatro corridas (31.4 s en la corrida reportada) |

La tabla de resultados corresponde a una corrida completa de 31.4 s ejecutada
en esta máquina. Otras corridas del mismo script variaron por carga concurrente
del entorno (ver «Variabilidad y límites»). No es una medición en dispositivo
iOS/Android ni en el «dispositivo de referencia» que `DESIGN.md` deja abierto.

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

### Frío / caliente y percentiles

- **Frío**: primera invocación medida de la operación sobre ese conjunto dentro
  de este proceso. Solo el primer escenario de cada tipo incluye compilación JIT
  en frío; los escenarios posteriores comparten JIT ya caliente, aunque su
  primera llamada sigue siendo «fría» respecto a su conjunto/caché.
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
  - `indexNotes`: notas indexadas / s.
  - `queryNotes`: notas visibles devueltas (mediana de resultados) / s a la
    latencia p50.
  - `groupNotes`: notas agrupadas / s.
  - `groupConnections`: notas del grafo / s y aristas agregadas / s.
  - `buildCanvasRoutes`: notas montadas enrutadas / s y rutas construidas / s.

### Consultas

`queryNotes` se mide con pantalla de 400 × 800 u y overscan de 320 u. El bucle
hace 10 consultas de calentamiento y 200 cronometradas, alternando zoom 1 y 0.5,
con la cámara centrada en `notes[(i · 7919) mod N]`. La consulta «fría» se mide
aparte antes del calentamiento.

### Escenarios de rutas

- **`dense-viewport-300`**: 300 notas de prosa (ancho 236 u, alto 104 u) en
  rejilla 20 × 15 con separación 280 × 200 u; viewport 6000 × 3200 u que las
  contiene todas; 900 aristas internas (3 por nota, destinos `+1`, `+21`, `+57`).
  Nivel `detail`, presupuestos por defecto (`DENSE_EDGE_BUDGET=300`,
  `FULL_ROUTE_BUDGET=180`). Los puertos se calculan una vez fuera del cronómetro
  con `allocateConnectorPorts`, como hace `src/app/index.tsx`; dentro de
  `buildCanvasRoutes` sí se reconstruyen los rectángulos y la rejilla.
- **`sparse-wide-1000`**: 1000 notas y 1000 aristas (≈1 por nota, destino
  desplazado 1–80 según hash) en un mundo amplio. Cámara centrada en la nota 512,
  zoom 0.5. Se montan las 45 notas visibles con overscan y sus 83 aristas
  incidentes; los rectángulos de las 1000 notas se pasan como `endpointRects`,
  igual que `src/app/index.tsx`.
- **`sparse-300-all-visible`**: 300 notas dispersas en rejilla 20 × 15 con
  separación 700 × 520 u, todas visibles en viewport 14000 × 7800 u, con 300
  aristas (1 por nota). Nivel `detail`.

## Resultados medidos

### 1. `indexNotes` y `queryNotes`

| Notas | `indexNotes` frío ms | frío notes/s | `indexNotes` caliente p50 / p95 ms (N) | caliente notes/s | `queryNotes` p50 / p95 ms | consulta fría ms | visibles p50 / máx | visibles/s (p50) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 000 | 28.02 | 35 691 | 12.43 / 15.07 (20) | 80 470 | 0.014 / 0.032 | 0.556 | 29 / 110 | 2 042 254 |
| 10 000 | 148.50 | 67 340 | 135.43 / 151.55 (9) | 73 839 | 0.048 / 0.099 | 0.585 | 30 / 111 | 619 835 |
| 100 000 | 2 002.41 | 49 940 | 1 635.39 / 1 763.30 (4) | 61 147 | 0.055 / 0.108 | 0.570 | 30 / 111 | 548 446 |

### 2. Resumen: `groupNotes` y `groupConnections`

| Notas | Aristas | `groupNotes` frío ms | `groupNotes` caliente p50 / p95 ms (N) | notes/s | Grupos | `groupConnections` frío ms | caliente p50 / p95 ms (N) | notes/s (caliente) | aristas/s | Grupos de aristas |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 000 | 2 000 | 15.22 | 12.69 / 14.55 (20) | 78 782 | 127 | 11.13 | 13.31 / 15.11 (20) | 75 109 | 150 218 | 528 |
| 10 000 | 20 000 | 147.28 | 142.44 / 211.42 (9) | 70 206 | 1 200 | 156.06 | 207.08 / 226.51 (9) | 48 291 | 96 582 | 5 240 |
| 100 000 | 200 000 | 1 540.17 | 1 586.15 / 1 638.45 (4) | 63 046 | 11 940 | 1 811.58 | 1 513.29 / 1 709.99 (4) | 66 081 | 132 162 | 52 456 |

### 3. `buildCanvasRoutes`

| Escenario (nivel `detail`) | Notas montadas / grafo | Aristas candidatas / grafo | Rutas | Detours | Frío ms | Caliente p50 / p95 ms (N) | notas/s | rutas/s | Caché caliente p50 / p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `dense-viewport-300` | 300 / 300 | 900 / 900 | 300 | 66 | 32.21 | 14.38 / 17.34 (15) | 20 857 | 20 857 | 8.50 / 11.16 |
| `sparse-wide-1000` | 45 / 1 000 | 83 / 1 000 | 51 | 7 | 4.28 | 1.24 / 1.60 (25) | 36 425 | 41 282 | 1.00 / 1.40 |
| `sparse-300-all-visible` | 300 / 300 | 300 / 300 | 300 | 127 | 15.34 | 13.32 / 17.94 (15) | 22 527 | 22 527 | 8.23 / 9.62 |

## Interpretación frente a los objetivos de `DESIGN.md`

Objetivos citados de `DESIGN.md` (Quality Gates y F14): consulta espacial
**p95 ≤ 100 ms** para viewport con presupuesto de nodos; pan/zoom orientado a
**60 fps (16.7 ms/frame)**, degradando detalle antes que bloquear; corpus
escalonado **1k, 10k, 100k, 1M**; índice incremental y consultas espaciales en
F14. Son metas provisionales de ingeniería, no mediciones certificadas.

- **Consulta espacial: muy por debajo del objetivo en dominio.** El p95 de
  `queryNotes` va de 0.032 ms (1k) a 0.108 ms (100k), entre ~930 y ~3 100 veces
  por debajo de 100 ms, y crece poco con el corpus (3.4× al multiplicar notas
  por 100): la consulta toca solo celdas de la rejilla, no el grafo completo.
  El viewport devuelve ~30 notas en mediana y como máximo 111 (zoom 0.5 con
  overscan). Esta cifra no incluye cargar notas/aristas desde SQLite ni
  renderizar en el dispositivo; valida el componente de dominio, no el flujo
  end-to-end.
- **El costo del índice está en la composición, no en la rejilla.**
  `indexNotes` rinde ~60–80k notas/s y tarda ~1.6 s en caliente con 100k notas
  (2.0 s en frío en esta corrida). `indexNotes` llama a `rectForNote` →
  `composeNote` (derivación de título/extracto) por cada nota. En
  `src/app/index.tsx` el índice se memoiza sobre `notes`; cualquier cambio en
  las notas reconstruye todo el workspace. A 100k notas eso puede bloquear la
  interacción ~1.6 s en este CPU de escritorio, y está lejos de los 100 ms si se
  recalcula sincrónicamente por cambio. Para espacios muy grandes hace falta el
  índice incremental/persistido que describe `DESIGN.md` (F14, R*Tree o tiles).
- **Resumen (`groupNotes` / `groupConnections`).** Ambos recorren todas las
  notas y vuelven a calcular `rectForNote`/`groupKey` (composición por nota), por
  lo que su costo es similar al del índice: ~1.3–1.6 s con 100k notas y 200k
  aristas. `groupConnections` además repite el cálculo de `groupKey` sobre las
  notas que ya agrupó `groupNotes`; el bucle de aristas en sí es menor que el
  costo de composición. En 1k–10k el resumen es interactivo en este equipo
  (~12–210 ms); a 100k no lo es (~1.3–1.8 s) sin caché de claves o índice
  persistido.
- **Rutas densas: dentro del presupuesto de frame en mediana, cerca del límite
  en p95.** Con 300 notas visibles y 900 aristas candidatas, el presupuesto
  recorta a 300 rutas y 180 con esquiva de obstáculos; 66 terminan en `detour`.
  La construcción caliente sin caché tarda 14.4 ms p50 / 17.3 ms p95: la mediana
  cabe en 16.7 ms, el p95 lo roza, y la primera llamada (32.2 ms, con JIT) no.
  La caché de rutas baja a 8.5 ms p50 / 11.2 ms p95, pero no a cero: cada
  llamada reconstruye los 300 rectángulos, la rejilla y la selección, y consulta
  obstáculos antes de resolver la clave; `RouteCache` solo evita recalcular
  `routeEdge`. Es trabajo de dominio en escritorio, sin render SVG ni frame time;
  no permite afirmar 60 fps en dispositivo.
- **Grafos dispersos.** El recorte por viewport funciona: en `sparse-wide-1000`
  (1000 notas y 1000 aristas en el mundo, 45 montadas, 83 candidatas) solo se
  construyen 51 rutas en 1.24 ms p50. Con 300 notas dispersas pero todas
  visibles, el trabajo se parece al denso (300 rutas, 127 detours, 13.3 ms p50):
  lo que manda es el número de notas montadas y el presupuesto de rutas
  completas (180), no solo la densidad de aristas.
- **Escalado del corpus.** El índice y el resumen son lineales en N (~60–80k
  notas/s); las consultas son aproximadamente independientes de N. No se midió
  1M por defecto: el script acepta el tamaño, pero excedería el presupuesto de
  ~60 s y memoria de esta máquina sin un presupuesto de ejecución mayor. No se
  afirma soporte para 1M.

## Variabilidad y límites

- Cuatro corridas completas del script en esta máquina, con otros procesos del
  entorno activos, tardaron 27.7 s, 31.4 s, 44.3 s y 48.1 s. Rangos observados:
  - `indexNotes` 100k caliente p50: 1.42–2.56 s.
  - `queryNotes` 100k p95: 0.099–0.227 ms.
  - `dense-viewport-300` caliente p50: 12.2–21.2 ms.
  - `sparse-wide-1000` caliente p50: 1.07–2.10 ms.
  Los conteos estructurales (grupos, rutas, detours, visibles máximos) fueron
  idénticos entre corridas; solo variaron los tiempos. Para comparar cambios,
  ejecutar sin procesos pesados concurrentes y comparar p50/p95 de la misma
  corrida, no valores puntuales.
- **No medido**: SQLite/lectura desde disco, serialización, render nativo,
  frame time/jank, memoria RSS, batería, 1M notas, dispositivos iOS/Android,
  ni el dispositivo de referencia pendiente en `DESIGN.md`. El benchmark no
  sustituye la evidencia de rendimiento en dispositivo que pide
  `docs/DESIGN_QUALITY_GATES.md`.
- El benchmark no modifica `src/`; mide las funciones exportadas tal como están.
