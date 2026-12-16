/**
 * Benchmark sintético del lienzo espacial de Margen (solo dominio, en memoria).
 *
 * Uso:
 *   bun run tests/benchmarks/spatial.ts [tamaños...]
 *   bun run tests/benchmarks/spatial.ts 1000 10000 100000
 *
 * Mide con datos deterministas (generados por hash, sin Math.random):
 *   1. indexNotes + queryNotes para 1k, 10k y 100k notas.
 *   2. groupNotes + groupConnections (vista de resumen).
 *   3. buildCanvasRoutes en un viewport denso de 300 notas y en grafos dispersos.
 *
 * Cada suite reporta una corrida en frío y repeticiones en caliente (p50/p95).
 * La salida es una línea JSON por escenario, más una nota final. Los campos
 * históricos del benchmark original (count, iterations, indexMs, queryP50Ms,
 * queryP95Ms, maxVisible) se conservan en las líneas de spatial-index.
 *
 * Cachés del dominio (importante para leer las cifras):
 *   - `spatial.ts` guarda el rectángulo medido en `NOTE_RECT_CACHE` (WeakMap por
 *     objeto de nota) y `composition.ts` cachea `composeNote` por objeto y por
 *     contenido. El corpus reutiliza los mismos objetos entre repeticiones y
 *     suites, así que la primera llamada fría de `indexNotes` paga la
 *     composición completa y llena las cachés; las repeticiones calientes de
 *     `indexNotes` y las suites de resumen reutilizan esos rectángulos.
 *   - En `groupNotes`/`groupConnections`, «frío» es la primera invocación de esa
 *     operación, no composición fría: el corpus ya pasó por `indexNotes`.
 *   - `buildCanvasRoutes` vuelve a llamar a `rectForNote` por nota montada en
 *     cada llamada; con los mismos objetos `composeNote` acierta en caché, pero
 *     se reconstruyen rectángulos, rejilla, candidatos, claves y obstáculos.
 *     `RouteCache` solo evita recalcular `routeEdge`.
 *
 * No mide SQLite, renderizado nativo, frame time, memoria del dispositivo ni
 * JIT de un proceso limpio: la corrida en frío es la primera invocación de esa
 * operación sobre ese conjunto dentro de este proceso.
 */
import {
  RouteCache,
  allocateConnectorPorts,
  buildCanvasRoutes,
  groupConnections,
  groupNotes,
  indexNotes,
  queryNotes,
  visibleWorld,
  type RouteBuildOptions,
} from '../../src/features/canvas/spatial';
import { rectForNote, type Rect } from '../../src/features/canvas/layout';
import type { CanvasEdge } from '../../src/domain/knowledge';
import type { Edge, NoteWithPlacement } from '../../src/domain/types';

const WORKSPACE = 'benchmark';
const QUERY_ITERATIONS = 200;
const QUERY_WARMUP = 10;

const sizes = process.argv.slice(2).map(Number).filter(n => Number.isSafeInteger(n) && n > 0 && n <= 1000000);
const counts = sizes.length ? sizes : [1000, 10000, 100000];

// ---------------------------------------------------------------------------
// Utilidades deterministas y de medición
// ---------------------------------------------------------------------------

/** Hash de 32 bits → [0,1). Independiente por índice: 1k es prefijo de 10k y 100k. */
function hash01(index: number, salt: number): number {
  let h = Math.imul((index + 1) ^ (salt * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
}

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Elementos procesados por segundo; null si el tiempo es indistinguible de 0. */
function rate(items: number, elapsedMs: number): number | null {
  return elapsedMs > 0 ? Math.round(items / (elapsedMs / 1000)) : null;
}

interface SampleStats {
  p50: number;
  p95: number;
  min: number;
  max: number;
  runs: number;
}

function stats(samples: readonly number[]): SampleStats {
  return {
    p50: round(percentile(samples, 0.5)),
    p95: round(percentile(samples, 0.95)),
    min: round(Math.min(...samples)),
    max: round(Math.max(...samples)),
    runs: samples.length,
  };
}

const bunGc = (globalThis as { Bun?: { gc?: (force: boolean) => void } }).Bun?.gc;
/** GC menor entre repeticiones, fuera del cronómetro, para reducir ruido de heap. */
function collectGarbage(): void {
  try {
    bunGc?.(false);
  } catch {
    // Otros runtimes no exponen Bun.gc; la medición sigue siendo válida.
  }
}

function repeatRuns(count: number): number {
  if (count >= 1_000_000) return 3;
  if (count >= 100_000) return 4;
  if (count >= 10_000) return 9;
  return 20;
}

function edge(id: string, sourceId: string, targetId: string, workspaceId = WORKSPACE): Edge {
  return {
    id,
    workspaceId,
    sourceId,
    targetId,
    type: 'relacionada',
    directed: false,
    provenance: 'manual',
    createdAt: '',
  };
}

function canvasEdge(id: string, sourceId: string, targetId: string, workspaceId: string): CanvasEdge {
  return { ...edge(id, sourceId, targetId, workspaceId) };
}

// ---------------------------------------------------------------------------
// Corpus sintético: rejilla con jitter y mezcla editorial determinista
// ---------------------------------------------------------------------------

const DATASET_COLS = 24;
const DATASET_CELL_W = 300;
const DATASET_CELL_H = 220;

interface SyntheticContent {
  body: string;
  attachmentCount: number;
  imageUri?: string;
}

/** 40% fragmento, 30% prosa, 10% encabezado, 10% código, 10% media. */
function syntheticBody(index: number): SyntheticContent {
  const kind = index % 10;
  if (kind === 0 || kind === 1 || kind === 4 || kind === 9) {
    return { body: `Idea ${index}`, attachmentCount: 0 };
  }
  if (kind === 2 || kind === 5 || kind === 7) {
    return {
      body: `Apuntes ${index}\n\nObservaciones sobre memoria y aprendizaje: la idea ${index} conecta con notas previas y deja preguntas abiertas para revisar después.`,
      attachmentCount: 0,
    };
  }
  if (kind === 3) {
    return { body: `# Tema ${index}\nResumen breve del tema ${index} con dos ideas principales.`, attachmentCount: 0 };
  }
  if (kind === 6) {
    return { body: '```ts\nconst idea = ' + index + ';\nexport default idea;\n```', attachmentCount: 0 };
  }
  return { body: `Referencia visual ${index}`, attachmentCount: 1, imageUri: `/bench/idea-${index}.png` };
}

interface BenchmarkDataset {
  notes: NoteWithPlacement[];
  edges: Edge[];
}

/**
 * N notas en rejilla de 24 columnas (celdas de 300×220 u con jitter ±45/±35)
 * y 2 aristas locales por nota que cruzan celdas de resumen (vecino +4 y +96).
 */
function buildDataset(count: number): BenchmarkDataset {
  const notes: NoteWithPlacement[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const col = i % DATASET_COLS;
    const row = Math.floor(i / DATASET_COLS);
    const x = 200 + col * DATASET_CELL_W + (hash01(i, 11) - 0.5) * 90;
    const y = 200 + row * DATASET_CELL_H + (hash01(i, 12) - 0.5) * 70;
    const content = syntheticBody(i);
    const id = 'n' + i;
    notes[i] = {
      id,
      workspaceId: WORKSPACE,
      bodyFormat: 'markdown',
      body: content.body,
      preview: '',
      revision: 1,
      createdAt: '',
      updatedAt: '',
      attachmentCount: content.attachmentCount,
      imageUri: content.imageUri ?? null,
      placement: { noteId: id, workspaceId: WORKSPACE, x, y, width: 236, height: 104 },
    };
  }
  const edges: Edge[] = new Array(count * 2);
  for (let i = 0; i < count; i++) {
    const horizontal = (i + 4) % count;
    const vertical = (i + 96) % count;
    edges[i * 2] = edge(`oe-${i}-x`, 'n' + i, 'n' + horizontal);
    edges[i * 2 + 1] = edge(`oe-${i}-y`, 'n' + i, 'n' + vertical);
  }
  return { notes, edges };
}

// ---------------------------------------------------------------------------
// 1. indexNotes + queryNotes
//
// Nota por operación:
//   - indexNotes frío incluye la primera composición (`measuredRect` →
//     `rectForNote` → `composeNote`) de cada nota; caliente mide sobre todo la
//     inserción en celdas de 512 u con los rectángulos ya cacheados.
//   - queryNotes consulta solo las celdas que cubre el rectángulo visible
//     (400 × 800 u + overscan 320 u); «frío» es la primera consulta del proceso
//     y puede incluir JIT/arranque.
// ---------------------------------------------------------------------------

function runSpatialSuite(count: number, notes: NoteWithPlacement[]): void {
  const repeats = repeatRuns(count);

  collectGarbage();
  const indexStart = performance.now();
  const spatial = indexNotes(notes);
  const indexColdMs = performance.now() - indexStart;

  const indexWarm: number[] = [];
  for (let r = 0; r < repeats; r++) {
    collectGarbage();
    const start = performance.now();
    indexNotes(notes);
    indexWarm.push(performance.now() - start);
  }

  // Primera consulta (fría): cámara centrada en una nota intermedia a zoom 1.
  const middle = notes[Math.floor(count / 2)];
  const coldCamera = { x: -middle.placement.x + 200, y: -middle.placement.y + 400, z: 1 };
  const coldRect = visibleWorld(coldCamera, 400, 800);
  collectGarbage();
  const queryColdStart = performance.now();
  const coldResult = queryNotes(spatial, coldRect);
  const queryColdMs = performance.now() - queryColdStart;

  const timings: number[] = [];
  const visibleCounts: number[] = [];
  for (let i = 0; i < QUERY_ITERATIONS + QUERY_WARMUP; i++) {
    const note = notes[(i * 7919) % count];
    const z = i % 2 ? 1 : 0.5;
    const rect = visibleWorld({ x: -note.placement.x * z + 200, y: -note.placement.y * z + 400, z }, 400, 800);
    const start = performance.now();
    const result = queryNotes(spatial, rect);
    if (i >= QUERY_WARMUP) {
      timings.push(performance.now() - start);
      visibleCounts.push(result.length);
    }
  }

  const queryP50 = percentile(timings, 0.5);
  const queryP95 = percentile(timings, 0.95);
  const maxVisible = Math.max(...visibleCounts);
  const visibleP50 = percentile(visibleCounts, 0.5);
  const indexWarmStats = stats(indexWarm);

  console.log(JSON.stringify({
    // Campos heredados del benchmark original.
    count,
    iterations: QUERY_ITERATIONS,
    indexMs: round(indexColdMs),
    queryP50Ms: round(queryP50),
    queryP95Ms: round(queryP95),
    maxVisible,
    // Detalle añadido.
    benchmark: 'spatial-index',
    indexColdMs: round(indexColdMs),
    indexColdNodesPerSec: rate(count, indexColdMs),
    indexWarmP50Ms: indexWarmStats.p50,
    indexWarmP95Ms: indexWarmStats.p95,
    indexWarmMinMs: indexWarmStats.min,
    indexWarmMaxMs: indexWarmStats.max,
    indexWarmRuns: repeats,
    indexNodesPerSec: rate(count, indexWarmStats.p50),
    indexLargeCount: spatial.large.length,
    queryColdMs: round(queryColdMs),
    queryColdVisible: coldResult.length,
    queryVisibleP50: visibleP50,
    queryNodesPerSec: rate(visibleP50, queryP50),
    queryWarmup: QUERY_WARMUP,
  }));
}

// ---------------------------------------------------------------------------
// 2. groupNotes + groupConnections (resumen)
//
// Nota por operación: ambas usan `measuredRect` cacheado. «Frío» aquí es la
// primera invocación de la operación, pero la composición ya se calentó en
// indexNotes. groupNotes hace una pasada por notas (celdas de 768 u);
// groupConnections reconstruye su Map nota→celda y agrega las aristas no
// dirigidas entre celdas, por lo que cuesta más que groupNotes.
// ---------------------------------------------------------------------------

function runOverviewSuite(count: number, notes: NoteWithPlacement[], edges: Edge[]): void {
  const repeats = repeatRuns(count);

  collectGarbage();
  const groupStart = performance.now();
  const groups = groupNotes(notes);
  const groupColdMs = performance.now() - groupStart;

  const groupWarm: number[] = [];
  for (let r = 0; r < repeats; r++) {
    collectGarbage();
    const start = performance.now();
    groupNotes(notes);
    groupWarm.push(performance.now() - start);
  }

  collectGarbage();
  const connectionsStart = performance.now();
  const connections = groupConnections(notes, edges);
  const connectionsColdMs = performance.now() - connectionsStart;

  const connectionsWarm: number[] = [];
  for (let r = 0; r < repeats; r++) {
    collectGarbage();
    const start = performance.now();
    groupConnections(notes, edges);
    connectionsWarm.push(performance.now() - start);
  }

  const groupStats = stats(groupWarm);
  const connectionStats = stats(connectionsWarm);

  console.log(JSON.stringify({
    benchmark: 'overview',
    notes: count,
    edgeCount: edges.length,
    groupCount: groups.length,
    connectionGroupCount: connections.length,
    groupColdMs: round(groupColdMs),
    groupColdNodesPerSec: rate(count, groupColdMs),
    groupWarmP50Ms: groupStats.p50,
    groupWarmP95Ms: groupStats.p95,
    groupWarmMinMs: groupStats.min,
    groupWarmMaxMs: groupStats.max,
    groupWarmRuns: repeats,
    groupNodesPerSec: rate(count, groupStats.p50),
    connectionsColdMs: round(connectionsColdMs),
    connectionsColdNodesPerSec: rate(count, connectionsColdMs),
    connectionsColdEdgesPerSec: rate(edges.length, connectionsColdMs),
    connectionsWarmP50Ms: connectionStats.p50,
    connectionsWarmP95Ms: connectionStats.p95,
    connectionsWarmMinMs: connectionStats.min,
    connectionsWarmMaxMs: connectionStats.max,
    connectionsWarmRuns: repeats,
    connectionsNodesPerSec: rate(count, connectionStats.p50),
    connectionsEdgesPerSec: rate(edges.length, connectionStats.p50),
  }));
}

// ---------------------------------------------------------------------------
// 3. buildCanvasRoutes: viewport denso de 300 notas y grafos dispersos
//
// Nota por operación: cada llamada reconstruye rectángulos (rectForNote por nota
// montada, con composeNote cacheado por objeto), rejilla, candidatos, selección
// por presupuesto, claves de caché y obstáculos; RouteCache solo evita
// recalcular routeEdge. Los puertos se calculan fuera del cronómetro.
// ---------------------------------------------------------------------------

const ROUTE_WORKSPACE = 'routes';

/** Nota de prosa (ancho editorial 236 u, alto 104 u) para los escenarios de rutas. */
function routeNote(prefix: string, index: number, x: number, y: number): NoteWithPlacement {
  const id = prefix + index;
  return {
    id,
    workspaceId: ROUTE_WORKSPACE,
    bodyFormat: 'markdown',
    body: `Idea ${index}\n\nDetalle de la idea ${index} en el grafo de prueba.`,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    attachmentCount: 0,
    placement: { noteId: id, workspaceId: ROUTE_WORKSPACE, x, y, width: 236, height: 104 },
  };
}

function portsFor(notes: readonly NoteWithPlacement[], edges: readonly Edge[], rects?: ReadonlyMap<string, Rect>): Map<string, number> {
  const map = rects ?? new Map(notes.map(n => [n.id, rectForNote(n, 'detail')]));
  return allocateConnectorPorts(map, edges);
}

interface RouteScenario {
  name: string;
  level: 'detail' | 'compact';
  mountedNotes: NoteWithPlacement[];
  candidateEdges: CanvasEdge[];
  graphNotes: number;
  graphEdges: number;
  portOffsets: Map<string, number>;
  endpointRects?: ReadonlyMap<string, Rect>;
  options: RouteBuildOptions;
  runs: number;
}

/** 300 notas visibles en una rejilla 20×15 con 900 aristas internas (3 por nota). */
function denseViewportScenario(): RouteScenario {
  const cols = 20;
  const rows = 15;
  const total = cols * rows;
  const notes: NoteWithPlacement[] = [];
  for (let i = 0; i < total; i++) {
    notes.push(routeNote('d', i, 120 + (i % cols) * 280, 120 + Math.floor(i / cols) * 200));
  }
  const edges: CanvasEdge[] = [];
  const neighborOffsets = [1, 21, 57];
  for (let i = 0; i < total; i++) {
    for (let k = 0; k < neighborOffsets.length; k++) {
      const target = (i + neighborOffsets[k]) % total;
      edges.push(canvasEdge(`de-${i}-${k}`, 'd' + i, 'd' + target, ROUTE_WORKSPACE));
    }
  }
  const viewport: Rect = { x: 0, y: 0, w: 6000, h: 3200 };
  const rects = new Map(notes.map(n => [n.id, rectForNote(n, 'detail')]));
  return {
    name: 'dense-viewport-300',
    level: 'detail',
    mountedNotes: notes,
    candidateEdges: edges,
    graphNotes: total,
    graphEdges: edges.length,
    portOffsets: portsFor(notes, edges, rects),
    options: { viewport },
    runs: 15,
  };
}

/**
 * Grafo disperso de 1000 notas y 1000 aristas (≈1 por nota) sobre un mundo
 * amplio. El llamador monta solo las notas visibles (con overscan), conserva
 * las aristas incidentes y pasa los rectángulos de todo el grafo, igual que
 * hace `src/app/index.tsx`.
 */
function sparseWideScenario(): RouteScenario {
  const cols = 25;
  const rows = 40;
  const total = cols * rows;
  const allNotes: NoteWithPlacement[] = [];
  for (let i = 0; i < total; i++) {
    const x = 400 + (i % cols) * 420 + (hash01(i, 21) - 0.5) * 120;
    const y = 400 + Math.floor(i / cols) * 320 + (hash01(i, 22) - 0.5) * 100;
    allNotes.push(routeNote('s', i, x, y));
  }
  const allEdges: CanvasEdge[] = [];
  for (let i = 0; i < total; i++) {
    let target = (i + 1 + Math.floor(hash01(i, 31) * 80)) % total;
    if (target === i) target = (i + 1) % total;
    allEdges.push(canvasEdge(`se-${i}`, 's' + i, 's' + target, ROUTE_WORKSPACE));
  }

  const focus = allNotes[512];
  const zoom = 0.5;
  const camera = {
    z: zoom,
    x: 200 - (focus.placement.x + 118) * zoom,
    y: 400 - (focus.placement.y + 52) * zoom,
  };
  const screenRect = visibleWorld(camera, 400, 800, 0);
  const viewRect = visibleWorld(camera, 400, 800);

  const index = indexNotes(allNotes);
  const visible = queryNotes(index, viewRect);
  const visibleIds = new Set(visible.map(n => n.id));
  const incidentEdges = allEdges.filter(e => visibleIds.has(e.sourceId) || visibleIds.has(e.targetId));
  const offsets = allocateConnectorPorts(index.rects, allEdges);

  return {
    name: 'sparse-wide-1000',
    level: 'detail',
    mountedNotes: visible,
    candidateEdges: incidentEdges,
    graphNotes: total,
    graphEdges: allEdges.length,
    portOffsets: offsets,
    endpointRects: index.rects,
    options: { viewport: screenRect },
    runs: 25,
  };
}

/** 300 notas dispersas en un mundo grande, todas visibles, con 300 aristas. */
function sparseSpreadScenario(): RouteScenario {
  const cols = 20;
  const rows = 15;
  const total = cols * rows;
  const notes: NoteWithPlacement[] = [];
  for (let i = 0; i < total; i++) {
    const x = 300 + (i % cols) * 700 + (hash01(i, 41) - 0.5) * 160;
    const y = 300 + Math.floor(i / cols) * 520 + (hash01(i, 42) - 0.5) * 120;
    notes.push(routeNote('w', i, x, y));
  }
  const edges: CanvasEdge[] = [];
  for (let i = 0; i < total; i++) {
    let target = (i + 1 + Math.floor(hash01(i, 43) * 20)) % total;
    if (target === i) target = (i + 1) % total;
    edges.push(canvasEdge(`we-${i}`, 'w' + i, 'w' + target, ROUTE_WORKSPACE));
  }
  const viewport: Rect = { x: 0, y: 0, w: 14000, h: 7800 };
  const rects = new Map(notes.map(n => [n.id, rectForNote(n, 'detail')]));
  return {
    name: 'sparse-300-all-visible',
    level: 'detail',
    mountedNotes: notes,
    candidateEdges: edges,
    graphNotes: total,
    graphEdges: edges.length,
    portOffsets: portsFor(notes, edges, rects),
    options: { viewport },
    runs: 15,
  };
}

function runRouteScenario(scene: RouteScenario): void {
  const call = (options: RouteBuildOptions) =>
    buildCanvasRoutes(scene.mountedNotes, scene.candidateEdges, scene.level, scene.portOffsets, scene.endpointRects, options);

  collectGarbage();
  const coldStart = performance.now();
  const routes = call(scene.options);
  const coldMs = performance.now() - coldStart;

  const warm: number[] = [];
  for (let r = 0; r < scene.runs; r++) {
    collectGarbage();
    const start = performance.now();
    call(scene.options);
    warm.push(performance.now() - start);
  }

  // Caché en caliente: primera llamada llena la caché; las siguientes resuelven claves.
  const cache = new RouteCache();
  const cacheOptions: RouteBuildOptions = { ...scene.options, cache };
  call(cacheOptions);
  const cached: number[] = [];
  for (let r = 0; r < scene.runs; r++) {
    collectGarbage();
    const start = performance.now();
    call(cacheOptions);
    cached.push(performance.now() - start);
  }

  const warmStats = stats(warm);
  const cacheStats = stats(cached);
  const detours = routes.filter(route => route.route.kind === 'detour').length;

  console.log(JSON.stringify({
    benchmark: 'canvas-routes',
    scenario: scene.name,
    level: scene.level,
    mountedNotes: scene.mountedNotes.length,
    graphNotes: scene.graphNotes,
    candidateEdges: scene.candidateEdges.length,
    graphEdges: scene.graphEdges,
    routes: routes.length,
    detours,
    runs: scene.runs,
    cacheEntries: cache.size,
    coldMs: round(coldMs),
    warmP50Ms: warmStats.p50,
    warmP95Ms: warmStats.p95,
    warmMinMs: warmStats.min,
    warmMaxMs: warmStats.max,
    cacheWarmP50Ms: cacheStats.p50,
    cacheWarmP95Ms: cacheStats.p95,
    nodesPerSec: rate(scene.mountedNotes.length, warmStats.p50),
    routesPerSec: rate(routes.length, warmStats.p50),
  }));
}

function runRouteSuites(): void {
  runRouteScenario(denseViewportScenario());
  runRouteScenario(sparseWideScenario());
  runRouteScenario(sparseSpreadScenario());
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------

for (const count of counts) {
  const { notes, edges } = buildDataset(count);
  runSpatialSuite(count, notes);
  runOverviewSuite(count, notes, edges);
}
runRouteSuites();

console.log('Synthetic in-memory domain benchmark only; no SQLite, native rendering, frame time or device memory measured.');
