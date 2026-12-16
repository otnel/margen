export const meta = {
  name: 'margen-micro2',
  description: 'Micro wave 2: spatial/grouping perf, outline custom dialog, note templates domain, platform doctor',
  phases: [{ title: 'Micro2' }],
}

const RULES = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read DESIGN.md + goal.txt first.
Minimal editorial design, Spanish UI (tú), no new deps. Other agents edit OTHER files CONCURRENTLY — STRICT file ownership: only edit assigned files; never run repo-wide formatters.
Keep existing exports/signatures backward compatible (additive only) unless explicitly allowed. Read the LATEST files first.
After editing run npm run typecheck (ignore errors ONLY in files you do not own) and relevant bun tests. Return structured report.`

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    apiChanges: { type: 'array', items: { type: 'string' } },
    fixes: { type: 'array', items: { type: 'string' } },
    testsRun: { type: 'string' },
    risks: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'filesChanged', 'apiChanges', 'fixes', 'testsRun', 'risks'],
}

const TASKS = [
  {
    key: 'spatial-perf',
    prompt: RULES + `

TASK: Optimize spatial indexing/grouping hot paths identified by the benchmark. OWN ONLY: src/features/canvas/spatial.ts, src/features/canvas/composition.ts, tests/unit/spatial-canvas.test.ts, tests/unit/canvas-performance.test.ts, tests/unit/redesign.test.ts (only if behavior-preserving expectations need adjustment — should not). Do NOT edit other files.
Read src/features/canvas/spatial.ts, composition.ts, layout.ts, tests/benchmarks/spatial.ts, docs/BENCHMARKS.md.
Problems from benchmark: indexNotes warm p50 ~1.6s at 100k; groupNotes/groupConnections ~1.5s at 100k; rectForNote/composeNote recomputed repeatedly.
Deliver (behavior identical, only faster; keep all exports/signatures):
1. Avoid recomputing composeNote/canvasText/deriveSummary in rectForNote/indexNotes/groupNotes per call: add an internal bounded cache keyed by body identity (WeakMap keyed by note object or LRU keyed by body string + attachment flags) for composeNote and rect measurement, so repeated calls with same note object are O(1). Keep memory bounded (e.g. LRU max 5000 / WeakMap for object keys).
2. Optimize indexNotes: single pass, reuse rect computation, avoid intermediate arrays/maps per cell where trivial; keep result shape.
3. Optimize groupNotes/groupConnections: single pass, compute groupKey/representative without recomputing rects more than once; precompute per-note cell key and rect once; keep deterministic ordering and outputs identical.
4. Add/keep tests asserting determinism and identical outputs for sample sets; verify canvas tests and run benchmark (single run with smaller sizes maybe 1k,10k to confirm improvement; don't run 30s if time tight, optional).
Ensure no behavior change in exported types. Report measured before/after if you run benchmark.`,
  },
  {
    key: 'outline-dialog',
    prompt: RULES + `

TASK: OutlineSheet custom dialog adoption. OWN ONLY: src/features/outline/OutlineSheet.tsx, src/features/outline/outlinePresentation.ts, tests/unit/outline-presentation.test.ts. Do NOT edit index.tsx or components/.
Read latest OutlineSheet.tsx (it was paginated with onLocate added by a micro agent), components/Dialog.tsx (DialogProvider/useDialog), haptics.ts.
Deliver:
1. Replace every Alert.alert in OutlineSheet with custom dialog via useDialog().confirm (destructive for edge removal, with async error handling inline — if repository removal fails, show persistent inline error with retry or notice dialog; keep existing onChanged refresh behavior). No default OS dialogs remain in this file.
2. Add subtle haptic warning before destructive confirm? Only on confirm action (warning) and selection on checkbox toggles.
3. Keep pagination, memoization, accessibility roles/labels/live region, onLocate optional prop. If any row action "Localizar" exists keep it. Ensure 44/48 targets.
4. Make edge removal confirm message explain notes are not deleted. Spanish.
Typecheck + outline test. Report changes.`,
  },
  {
    key: 'templates-domain',
    prompt: RULES + `

TASK: Note templates domain utility (pure). OWN ONLY: NEW file src/domain/templates.ts, NEW test tests/unit/templates.test.ts. Do NOT edit other files.
Read src/domain/markdown.ts, features/editor/commands.ts, DESIGN.md note formats and Spanish UI copy conventions, existing tests style.
Deliver a pure, tested module for writing templates/utilities:
1. Export type NoteTemplate = { id: string; label: string; description: string; body: string; icon?: string }.
2. Export NOTE_TEMPLATES: readonly NoteTemplate[] with 8-10 minimal, genuinely useful Spanish templates: Idea (idea + why it matters), Reunión (fecha/asistentes/objetivos/notas/decisiones/pendientes), Diario (fecha + #diario), Tarea (checklist + plazos), Lectura (source/author/key ideas/quotes/links), Pregunta (question + hypothesis + evidence), Proyecto (goal/scope/next steps/risks), Decisión (context/options/decision/why), Boceto guiado? keep to 8-9. Use Margen markdown syntax: # headings, - [ ] tasks, ! important maybe, #tags. Keep bodies concise (not walls of boilerplate), placeholder guidance in comments or lines that are easy to replace. Provide an empty-ish "Nota en blanco" entry? skip.
3. Export function templateBody(id: string): string | null; function insertTemplate(currentBody: string, selection: { start: number; end: number }, templateId: string): { text: string; selection: { start: number; end: number } } | null — replaces selection with template body (trimmed, ensuring proper blank lines around, preserving surrounding content and UTF-16 offsets), and returns selection placed at first editable placeholder/first line or end of inserted text. Handle CRLF vs LF consistent with documentNewline in mediaTokens if available (import pure helper). Keep pure, no React/RN imports.
4. Tests: all templates exist, ids unique/labels non-empty; templateBody lookup; insertTemplate at start/middle/empty/selected text/CRLF; selection bounds; unknown id null; never corrupts surrogate pair offsets (selection boundaries only).
Run tests + typecheck. Report exports.`,
  },
  {
    key: 'platform-check',
    prompt: RULES + `

TASK: Expo platform config doctor. OWN ONLY: app.json (and package.json only if expo install is genuinely required). Do NOT edit src files. You may update docs/PLATFORM_NOTES.md with findings if useful.
Run (with npx, cwd margen): npx expo-doctor; npx expo config --type public; inspect app.json and package.json. Check Expo SDK 58 best practices and installed plugin versions.
Deliver:
1. Fix any expo-doctor issues that are safely fixable in config (do not upgrade Expo/RN). Note remaining warnings.
2. Validate app.json: icon/splash/adaptiveIcon assets exist; splash plugin object valid with dark mode config; android permissions blocked; predictiveBackGestureEnabled; image-picker plugin camera/microphone false; expo-system-ui present? set android userInterfaceStyle automatic works; add "newArchEnabled" only if appropriate for SDK 58 (check expo config/deps — don't invent); ensure scheme/bundleIdentifier/package fine; ios supportsTablet true; consider android edgeToEdgeEnabled per SDK default and verify doc. Ensure no unknown keys / invalid plugin shapes.
3. Check that expo-haptics is installed SDK-compatible and expo-router config plugin present. Run npx expo config --type public and confirm it parses.
4. Report concrete findings + any native build risks (cannot build device here).
Keep changes minimal and valid. Report.`,
  },
  {
    key: 'outline-tests-extra',
    prompt: RULES + `

TASK: Add tests for brand-new domain utilities (no source edits). OWN ONLY: new test files tests/unit/knowledge-utilities.test.ts, tests/unit/formatting-regressions.test.ts. Do NOT edit src or existing tests.
Read src/domain/knowledge.ts (new: noteStats, buildTagIndex, extractBacklinks, findDuplicates, outlineFromBody), src/domain/markdown.ts (new heading/inline handling), src/domain/text.ts (deriveSummary/truncate), src/features/editor/commands.ts (summarize), src/domain/suggestions.ts.
Write thorough bun:test tests for edge cases the authors may have missed:
- noteStats: emoji/unicode words, media tokens ignored, code fences, empty body, readingMinutes rounding/tokens bounds.
- buildTagIndex: #tags vs # Heading vs code literal; multiple tags; sorting; same tag different case/labels.
- extractBacklinks: one-way, mutual, self link excluded, other workspace excluded, deleted/missing target.
- findDuplicates: exact duplicates, near duplicates, threshold bounds, deterministic ordering, no false positives on empty notes.
- outlineFromBody: heading levels, inline formatting in headings, code block with #, empty.
- formatting regressions: heading toggle on h1..h6 and mixed selections; inline toggles inside ***bold italic***, partial selections, escaped delimiters, multi-backtick code; deriveSummary doesn't leak ! ? - [ ] syntax; summarize keeps punctuation and skips code fences; truncate never splits emoji/ZWJ/flags; suggestion pair direction/canonical key.
Run tests. Do NOT fix source; report real bugs in risks with repro.`,
  },
]

phase('Micro2')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'micro2:' + t.key, phase: 'Micro2', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
