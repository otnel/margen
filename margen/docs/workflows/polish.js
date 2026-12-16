export const meta = {
  name: 'margen-polish',
  description: 'Polish wave: honest local suggestion label, M3 motion tokens, lens back + detach undo, docs sync',
  phases: [{ title: 'Polish' }],
}

const R = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, docs/DESIGN_EXCELLENCE.md, docs/RESEARCH_GUIDELINES.md, docs/IDENTITY_EXPLORATION.md and latest code first.
Minimal editorial, Spanish UI (tu), tokens only, no new deps, accessible, reduced-motion aware, performant. STRICT file ownership — only edit assigned files. Keep exports/props compatible. Read LATEST files. Run npm run typecheck + relevant bun tests (ignore errors ONLY in unowned files). No repo-wide formatters. Return structured report.`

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

const T = [
  {
    key: 'ai-honesty',
    prompt: R + `

TASK: Honest local suggestion labeling (research R20). OWN ONLY: src/features/canvas/EdgesLayer.tsx, src/features/canvas/screen/CanvasOverlaysHost.tsx (and tests only if they assert old label; grep tests first; do not edit unrelated files).
Read docs/RESEARCH_GUIDELINES.md R20 and docs/research/spatial-note-ux.md item 13.
Changes:
1. EdgesLayer suggestion label: replace 'Sugerencia de IA' with 'Sugerencia local' (pill chip already accentSoft). Ensure pill width fits (current width 136 likely fine; adjust to 132-140 if needed) and focused relation label text size bump from 11/15 to 12/16 letterSpacing 0.4 (guideline >=12). Keep style.
2. CanvasOverlaysHost: announcement text 'Sugerencia de IA: ...' -> 'Sugerencia local: ...'; card eyebrow text 'Sugerencia de IA' -> 'Sugerencia local'; if there is room/meta add quiet caption 'Palabras en común' (or keep existing reason text which already says coincides). Keep copy concise, no percentages. Ensure accessibility labels/testIDs unchanged otherwise. Check reason wording from domain (e.g. 'Coincide en: X') is factual; do not alter domain.
3. Grep tests for 'Sugerencia de IA' in tests/unit; update only if a test asserts the exact string (report if so). Do NOT edit docs (separate agent), but note strings for them.
Run typecheck + relevant canvas tests.`
  },
  {
    key: 'motion-tokens',
    prompt: R + `

TASK: Single motion language — additive M3 motion tokens and helpers, adopt in modal/toast/image viewer. OWN ONLY: src/design/tokens.ts, NEW src/design/motion.ts, src/components/ModalSurface.tsx, src/components/Toast.tsx, src/features/editor/screen/ImageViewer.tsx, NEW tests/unit/motion-tokens.test.ts. Do NOT edit other files or token values (keep colors/typography/radii unchanged).
Read docs/RESEARCH_GUIDELINES.md section 3 (motion tokens), tokens.ts, ModalSurface.tsx, Toast.tsx, ImageViewer.tsx, Reanimated 4 usage.
Deliver:
1. tokens.ts additive motion config: keep motion {feedback:120, transition:200, slow:280}; add motionCurves or extend motion with curve arrays? Prefer additive exports: export const motionCurves = { standard: [0.2, 0, 0, 1], standardDecelerate: [0, 0, 0, 1], standardAccelerate: [0.3, 0, 1, 1], emphasizedDecelerate: [0.05, 0.7, 0.1, 1], emphasizedAccelerate: [0.3, 0, 0.8, 0.15], feedback: [0.31, 0.94, 0.34, 1], transition: [0.34, 0.80, 0.34, 1], slow: [0.34, 0.88, 0.34, 1], spatialFast: [0.27, 1.06, 0.18, 1], spatialDefault: [0.27, 1.06, 0.18, 1], spatialSlow: [0.27, 1.06, 0.18, 1] } as const; export const motionDurations = { feedback:120, transition:200, slow:280, spatialFast:350, spatialDefault:500, spatialSlow:750 } as const; export const springs = { spatial: { fast:{stiffness:1400,damping:67.3,mass:1}, default:{stiffness:700,damping:47.6,mass:1}, slow:{stiffness:300,damping:31.2,mass:1} }, effects: { fast:{stiffness:3800,damping:123.3,mass:1}, default:{stiffness:1600,damping:80,mass:1}, slow:{stiffness:800,damping:56.6,mass:1} } } as const; keep as plain numbers so bun tests can import without react-native.
2. NEW src/design/motion.ts: worklet-safe helpers: import Easing, withTiming, withSpring, type WithTimingConfig from reanimated? Pure-ish config builders usable in worklets: export function timingConfig(kind...) returning {duration,easing:Easing.bezier(...curves...)}; export function springConfig(kind: 'spatial'|'effects', size:'fast'|'default'|'slow', reduceMotion?: boolean) returning withSpring-compatible config, when reduceMotion true -> {duration: 1, damping:..., stiffness:...} or simple withTiming? Design: when reduceMotion => return {duration: 0}? Reanimated withSpring accepts duration for per-frame? withSpring supports duration override; safer helpers: export function motionTiming(to:number, opts:{duration:number; curve:readonly number[]; reduceMotion?:boolean}) => reduceMotion ? withTiming(to,{duration:1}) : withTiming(to,{duration, easing:Easing.bezier(...curve)}); export function motionSpring(to:number, opts:{kind, size, reduceMotion?:boolean}) => reduceMotion ? withTiming(to,{duration:1}) : withSpring(to,{mass,damping,stiffness}); Mark worklet or ensure callable in worklets (imports Easing/withTiming/withSpring are worklet compatible). Keep module importable in bun tests? Reanimated import would break bun test; keep tests/unit/motion-tokens.test.ts importing ONLY tokens constants (not motion.ts). Avoid importing motion.ts in tests. Note in report.
3. Adopt in owned components:
   - ModalSurface.tsx: replace timing configs using Easing.in/out cubic with explicit M3 curve/duration from tokens (motionCurves.transition / standard + durations), preserving existing durations approx (feedback 120, transition 200, exit 160? can use 120/200; keep behavior) and reduceMotion instant; if using motion.ts helpers, ensure worklets.
   - Toast.tsx: fade durations use tokens/curve explicit, reduceMotion short 1ms; keep API.
   - ImageViewer.tsx: fade duration/curve explicit from tokens + reduceMotion; keep.
4. tests/unit/motion-tokens.test.ts: assert token shapes/weights (mass 1), damping ratio roughly 0.9/1.0 (compute zeta = damping/(2*sqrt(k*m)) within tolerance), curve arrays in 0..1, durations ordered, motion existing keys preserved. Run typecheck + tests. Report APIs.`
  },
  {
    key: 'back-detach-undo',
    prompt: R + `

TASK: Back exits active lens first; detach toast offers Undo (delete newly created note safely). OWN ONLY: src/features/canvas/screen/CanvasScreen.tsx, src/features/editor/screen/useNoteEditorHandlers.ts, NEW tests only if pure. Do NOT edit others.
Read latest CanvasScreen.tsx (handleBack/handleExitLens), useNoteEditorHandlers.ts (detachSelection, imports, toast), repository deleteNote signature, Toast options (actionLabel, onAction, duration). Research guidelines R12/R13.
Deliver:
1. CanvasScreen handleBack: after closing lensSheet and existing overlay/mode priorities (or before exiting app), if state.lens !== 'explorar' (use lens variable) call handleExitLens() and return true; ensure deps include lens/handleExitLens. Pressing back with active lens exits lens, does not exit app. Also Escape web mirrors.
2. useNoteEditorHandlers detachSelection: change success toast to actionLabel 'Deshacer' (default 10s with action) with onAction deleting the newly created note (import deleteNote from repository, call deleteNote(detachedId, wid); on failure showToast('No se pudo deshacer. Elimina la nota desde el lienzo.') else showToast('Pensamiento descartado.')); keep haptics.success on creation (non-destructive), no destructive vibration on undo; keep original note intact. Ensure detachingRef/setDetaching unaffected; safe when component unmounted? onAction closure uses showToast from provider maybe still mounted; guard try/catch. Keep toast copy Spanish. If deleteNote import already present reuse.
3. Verify typecheck + relevant tests (detach-thought, editor). Report.`
  },
  {
    key: 'docs-sync',
    prompt: R + `

TASK: Sync documentation to final implementation state. OWN ONLY: ../DESIGN.md (repo root L:\\PROJECTS\\BlocDeNotas\\DESIGN.md), README.md, docs/ARCHITECTURE.md, docs/FILE_TAXONOMY.md, docs/DESIGN_QUALITY_GATES.md, docs/DESIGN_EXCELLENCE.md, docs/IDENTITY_EXPLORATION.md (minor status), docs/RESEARCH_GUIDELINES.md (do NOT rewrite research content; only add status header if needed? prefer leave unchanged). NO code edits.
Read latest tree (find src tests), docs/research/*, new modules: features/lenses/lensPresentation.ts, editor/detachThought.ts, editor/screen/DetachActionBar.tsx, enterTransition.ts, canvas/screen/LensControl.tsx, canvas/composition.ts nature fields, layout.ts connector constants (controlDistance 24-110, CONNECTOR_ARROW_LENGTH 10.5, HALF_WIDTH 4.8, PULL 0.8, marker stroke width +0.35, CONNECTOR_DOT_RADIUS 2.75 solid no stroke, CONNECTOR_BASE_OPACITY 0.9, connectorDotEndpoints rules, suggestion arrow/dot + pill chip), CanvasOverlaysHost copy 'Sugerencia local', research docs.
Deliver:
1. DESIGN.md: update connector spec (was 18-88 handles/8px chevron/radius 3 ringed dots) to implemented values; mention port dots semantics (source-only on directed, both symmetric, none mutual), pill labels, suggestion local wording; add brief identity features section (lentes de pensamiento, desprender pensamiento, naturalezas de nota, continuidad visual de apertura) referencing docs/IDENTITY_EXPLORATION.md & docs/RESEARCH_GUIDELINES.md. Keep front matter YAML valid.
2. README: feature table/experience section add: Lentes de pensamiento (Explorar/Preguntar/Relacionar/Recordar/Enfocar), Desprender pensamiento (selección→nota nueva enlazada, toast Deshacer), naturalezas de nota (pregunta/cita/lista), conectores rediseñados (puertos distribuidos, flechas 10.5, puntos sólidos, sugerencia local honesta), continuidad visual al abrir nota, research docs pointers (docs/RESEARCH_GUIDELINES.md, docs/research/*, docs/IDENTITY_EXPLORATION.md, docs/DESIGN_EXCELLENCE.md), updated test counts (run npm test to get real number/files), honest note that AI suggestions are local heuristic labeled 'Sugerencia local'.
3. ARCHITECTURE: update modules (features/lenses, detachThought, LensControl, DetachActionBar, enterTransition, design/motion if present, docs/research).
4. FILE_TAXONOMY: regenerated/annotated including every new src/tests/docs file (verify completeness with find).
5. DESIGN_QUALITY_GATES: update final status numbers (tests, typecheck, lint, expo-doctor), recent design/identity changes.
6. DESIGN_EXCELLENCE.md/IDENTITY_EXPLORATION.md: update status checklist (implemented vs pending) with real file references; keep honest.
Run npm test/typecheck/lint (read-only) for numbers. Report.`
  },
]

phase('Polish')
const results = await parallel(T.map(t => () =>
  agent(t.prompt, { label: 'polish:' + t.key, phase: 'Polish', schema: REPORT })
))
return results.map((r, i) => ({ key: T[i].key, ...(r || {}) }))
