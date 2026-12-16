export const meta = {
  name: 'margen-connectors-identity',
  description: 'Refine arrows/connectors rendering + document product identity explorations',
  phases: [{ title: 'Work' }],
}

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    apiChanges: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'filesChanged', 'apiChanges', 'risks'],
}

const TASKS = [
  {
    key: 'arrows-connectors',
    prompt: `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, docs/DESIGN_EXCELLENCE.md, src/design/tokens.ts and the current connector code first.
OWN ONLY: src/features/canvas/layout.ts, src/features/canvas/EdgesLayer.tsx, src/features/canvas/spatial.ts (only if strictly needed for port/tangent correctness), tests/unit/canvas-layout.test.ts, tests/unit/port-allocation.test.ts, tests/unit/spatial-canvas.test.ts, tests/unit/canvas-performance.test.ts, and NEW tests/unit/connector-visual.test.ts. Other agents edit other files concurrently (e.g. docs); never touch other files.
Goal: make connectors look carefully drawn and arrows crisp (user feedback: "tienes que mejorar las flechas y conectores"; reference screenshot: thin light grey gently curved lines, small solid dots at card edges, clean open arrowheads, blue dashed AI suggestion with soft pill chip, selected relation blue).
Deliver:
1) CURVES: Improve naturalGeometry in layout.ts so diagonal connections use an elegant symmetric cubic: handles perpendicular to the facing sides, control length = clamp(max(gap,0)*0.45 + |lateral offset|*0.22 + 10, 24, 110) instead of the small 18-88 formula (keep 18-88 if you verify visually it's better, but ensure handles grow with lateral offset so near-vertical curves don't kink). Straight line only when faces overlap on the perpendicular axis by >=16 AND ports differ <=0.5 (existing port-offset conversion to curve must stay). Keep geometry pure/worklet-safe and exports/types compatible (EdgeGeometry). Ensure curves leave/enter perpendicular to card edges and never cut through source/target cards for offset ports. Keep obstacle detection conservative bounds valid for new control lengths (curveMayHitInflated uses control points, already safe).
2) ARROWHEADS: Redesign arrowPathFromBase into a crisp open chevron: length ~10.5 px screen-constant, half-width ~4.8 px, tip pulled back ~0.8 px, round caps/joins; slight pull so the line does not poke past the tip. Arrowheads should be slightly bolder than the line: add a helper (e.g. connectorMarkerStrokeWidth(width) => width + 0.35) and use it for arrow/marker strokeWidthBase in EdgesLayer (AnimatedArrow, AnimatedMarkerBatch) while keeping vectorEffect non-scaling-stroke and screen-constant scaling via zoom buckets. Ensure arrowBase uses the true curve tangent at t=1 (p2 - c2) and detour last segment; mutual reverse arrows use sourceArrowBase correctly (pointing into source edge). Keep contradiction bar.
3) PORT DOTS: Current dots are hollow white/grey rings at BOTH endpoints causing 'x' noise where arrowheads also sit. Change logic in EdgesLayer batch building: draw endpoint dots only where no arrowhead sits:
   - undirected symmetric edge: solid dot at both endpoints.
   - directed edge (reference single or manual directed, not mutual): dot at source only; target has arrowhead only.
   - mutual reference: no dots (arrowheads at both ends) or source-only? choose no dots to reduce clutter.
   - contradiction marker stays at label point; dots follow directed rule.
   Render dots as small SOLID filled circles in the connector color (no white fill, no ring stroke), radius CONNECTOR_DOT_RADIUS = 2.75 world units (update constant + tests), batched in one path per color/opacity as now. Keep connectorEndpoints/dotPathD exports compatible (add helper connectorDotEndpoints(edge) pure in layout.ts if useful + test it).
4) SUGGESTION: AI suggestion dashed accent line should also have a clean arrowhead at target (using the same arrow size logic, accent color, non-scaling stroke) and a small solid accent dot at its source anchor; keep dash pattern crisp (6/6 world or scale-aware as now). Label chip: render as a soft pill chip (accentSoft background, radius pill 999, paddingHorizontal 10, paddingVertical 4, accent text 12/16 weight 600, no border or hairline accent) centered above the label point with enough lift; width 136 to fit 'Sugerencia de IA'. For focused relation label: pill chip surface background + controlBorder hairline + text color 11/15 weight 600 letterSpacing 0.4 (or accent text); width 150; keep uppercase label. Ensure EdgeLabel supports rounded pill style via props (keep internal API flexible) and still tracks camera smoothly. Announcements/accessibility unaffected (SVG pointerEvents none).
5) CONNECT PREVIEW: keep dashed accent line + endpoint dot (UI-thread preview); optionally add arrowhead when over a target? Not required; keep clean.
6) LINES: connector normal width 1.25px (existing), highlighted/selected 2px accent (existing); consider reducing normal line opacity slightly (0.9) for calm but keep readable; dots solid matching connector color at same opacity.
7) TESTS: Update canvas-layout tests for new arrow path/tangent/curve behavior (be honest to implementation); add new tests/unit/connector-visual.test.ts covering: arrow path symmetry/scale inverse with zoom (size in world shrinks as zoom grows), curve tangent perpendicular at endpoints for offset ports, curve handles grow with lateral offset, dot endpoint selection per edge type (directed/undirected/mutual), connectorMarkerStrokeWidth, suggestion route still avoids obstacles. Run npm run typecheck + canvas/port/spatial tests (ignore unowned failures) and report.`
  },
  {
    key: 'identity-exploration',
    prompt: `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, ../goal.txt, docs/DESIGN_EXCELLENCE.md, docs/ARCHITECTURE.md, docs/FILE_TAXONOMY.md first. NO CODE EDITS; docs only.
OWN ONLY: docs/IDENTITY_EXPLORATION.md (new). Do not edit other files.
User's design brief (Spanish source summarized): Margen needs its own identity, not Apple Notes + a graph. Central concept: thought as manipulable material. Explore:
01 interactive margin (margins of a document as functional spaces for annotations, references, questions, secondary thoughts; idea in margin can detach into independent note keeping relation to original text);
02 thoughts that detach (select phrase, drag out of document -> becomes note on canvas; original intact; new note references the fragment; developing a branch of thought, not copy-paste);
03 notes with different natures (brief thought = typographic fragment; document = small editorial page; drawing = stroke on paper; question = text with discreet question mark; photo = image with annotations; quote = differentiated typographic composition; list = structured items; composition born from content, not universal rectangle);
04 thinking lenses (view same canvas from perspectives without moving notes/content: Explorar all; Preguntar highlight open questions; Relacionar reveal relevant connections; Recordar recover old thoughts; Enfocar temporarily isolate one idea and surroundings — perception modes, not screens);
05 constellations (several ideas form conceptual region without folder/container; name, conceptual center, almost imperceptible visual bounds; zoom out turns thoughts into knowledge regions, zoom in restores identity);
06 spatial writing (inside a note combine linear writing with small spatial compositions: paragraph, drawing below, connect words with line, continue writing; document = hybrid editor/canvas preserving structure);
07 peripheral intelligence (AI as discreet presence in margins: point out contradictions, recover related ideas, suggest questions, identify incomplete thoughts; optional, distinguishable, never auto-modify);
08 visual continuity (open note expands from its canvas position into full document; closing returns to original location; approaching an idea, not navigating screens).
Identity aesthetics table: editorial minimalism, spatial computing, calm technology, direct manipulation, organic geometry, quiet intelligence, native craftsmanship. Favorite concept: interactive margin.
Ambition quote: "Margen no organiza únicamente lo que piensas. Te permite observar cómo tus pensamientos se desarrollan, se relacionan y evolucionan."
Write docs/IDENTITY_EXPLORATION.md (Spanish, concise but substantive, ~150-220 lines max):
- Problem diagnosis: where current Margen still risks feeling like Apple Notes + graph (be honest against current implementation read from code: composition classes already vary by content, spatial canvas, etc.).
- Concept evaluation table: each of 01-08 with: user value, technical feasibility in current Expo/RN/SQLite architecture, performance/complexity risk, how it builds on existing modules (cite real file paths: composition.ts, NoteNode.tsx, editor/NativeMediaBlock, canvas/screen/*, domain/knowledge, repository, etc.), minimal prototype slice, and recommendation (prototype now / later / avoid).
- Deep dive on the chosen differentiator "el margen interactivo" (+ thoughts that detach): interaction model (selection -> margin chip -> drag/desprender -> new note with reference to source fragment), data model additions (note fragment reference / derived excerpt; no destructive edit), accessibility alternative (non-drag command), undo, performance, scope boundaries (prototype vs production).
- Lenses prototype spec: 5 perception modes without moving notes; what each highlights/dims; implementation hint (pure predicate/weights in useCanvasScene; keep nodes mounted/positions frozen; reduced motion; toggle bar minimal; accessible segmented control).
- Constellations & spatial writing: feasibility notes, why defer or prototype small.
- Peripheral intelligence: reuse local suggestions engine; where signals surface (edge/margin chips), user control, no auto-change.
- Visual continuity: expo-router shared transition constraints in RN; pragmatic compromise (scale/fade from note rect, camera restoration already implemented).
- Proposed roadmap: 3 slices (Slice 1 connector/visual polish + thinking lenses; Slice 2 detach thought + interactive margin; Slice 3 constellations/spatial writing experiments) with acceptance criteria and risks.
No invented metrics; cite real files. Report.`
  },
]

phase('Work')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'work:' + t.key, phase: 'Work', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
