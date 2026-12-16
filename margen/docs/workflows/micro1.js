export const meta = {
  name: 'margen-micro1',
  description: 'Micro tasks wave 1: docs taxonomy, outline virtualization, extra unit tests, search polish, benchmark report',
  phases: [{ title: 'Micro' }],
}

const RULES = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read DESIGN.md at L:\\PROJECTS\\BlocDeNotas\\DESIGN.md + goal.txt before editing.
Minimal editorial design, Spanish UI (tú), no new deps, strict file ownership (other agents edit other files CONCURRENTLY — never edit outside your list).
Keep existing exports/APIs backward-compatible. Run typecheck (ignore errors in files you do not own) and relevant tests. Return a compact structured report.`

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
    key: 'arch-docs',
    prompt: RULES + `

TASK: File taxonomy + architecture docs. OWN ONLY: docs/ARCHITECTURE.md (new), docs/FILE_TAXONOMY.md (new). No code edits.
Read the full src tree (find src -type f), DESIGN.md technical architecture, AGENTS.md, and summarize:
- Layered architecture (design / components / domain / application / infrastructure / features / app routes) and dependency rules (what may import what).
- Complete annotated file taxonomy of current src/ and tests/ (grouped by layer, one line each: purpose + key exports).
- Conventions: naming, pure domain vs React, token usage, workspace scoping, Spanish UI copy, accessibility.
- Planned refactor targets (god files: src/app/index.tsx, nota/[id].tsx, boceto/[id].tsx, infrastructure/db/repository.ts, layout.ts/contextPack) and the target module layout to split them into (hooks, screen components, sub-modules with facade re-exports).
- A short "where do I put new code" decision table.
Keep concise (<= ~200 lines total), markdown, no fluff. Report paths.`,
  },
  {
    key: 'outline',
    prompt: RULES + `

TASK: Accessible outline sheet virtualization + utility actions. OWN ONLY: src/features/outline/OutlineSheet.tsx (and new helper test file tests/unit/outline-*.test.ts if extracting pure helpers). Do NOT edit index.tsx or Sheet.
Read OutlineSheet.tsx and how index.tsx uses it (props). Keep existing props and add optional additive props only.
Deliver:
1. Replace per-render deriveSummary/title/count recomputation: precompute a Map of note id -> { title, connectionCount } in useMemo keyed by notes/edges; memoize sorted notes list (sort by title with normalized keys, stable) not in render.
2. Render notes in a bounded paginated list (e.g. first 60 rows + "Mostrar más notas" load more by 60) OR FlatList with getItemLayout if it works without nested VirtualizedList warning — Sheet wraps children in ScrollView, so prefer explicit pagination chunks to avoid nesting issues. Keep accessibility (each row announces title + connection count; selection checkbox role/state).
3. Add optional additive props onLocate?: (note) => void and onDeleteEdge/edge removal stays; use existing custom patterns (do NOT introduce Alert.alert replacement here; another agent will swap dialogs later — if a row triggers edge removal keep existing callback onChanged and existing Alert usage untouched to avoid conflicts).
4. When onLocate provided, show a "Localizar" action per note row (min 44/48 target, accessible label "Localizar <title> en el lienzo").
5. Keep empty states, count summary live region, selection mode behavior, connections section (also paginate if >60 edges). Spanish copy.
Run typecheck + existing tests. Report additive props.`,
  },
  {
    key: 'tests-media',
    prompt: RULES + `

TASK: Extra regression tests for untested pure modules. OWN ONLY: new files tests/unit/extra-media-*.test.ts, tests/unit/extra-ranges-*.test.ts. Do NOT edit src files.
Read src/domain/mediaTokens.ts and src/features/editor/sourceRanges.ts carefully and write thorough bun:test tests covering:
- mediaTokens: findMediaRanges inside/outside fenced code blocks, multiple tokens, width param boundaries, malformed tokens, adjacent tokens, CRLF, unicode before/after offsets; stripMediaTokens preserves offsets semantics as designed; visitDocumentLines/scanDocumentLines iteration incl. empty lines and newline preservation; referencedAttachmentIds.
- sourceRanges: markdownRanges on headings/lists/tasks/quotes/code/inline spans; paragraphInsertion behavior; replaceSourceRange boundaries/UTF-16 offsets with emoji; rangeFromAnchors with repeated prefix/suffix, missing anchors, empty anchors.
Use bun:test (describe/it/expect) consistent with existing tests. Run bun test on your new files. Do NOT fix source bugs; report any failures clearly in risks. Report count of tests added.`,
  },
  {
    key: 'tests-history',
    prompt: RULES + `

TASK: Extra regression tests for document operations/history & draft policy. OWN ONLY: new files tests/unit/extra-history-*.test.ts, tests/unit/extra-draft-*.test.ts. Do NOT edit src files.
Read src/domain/documentOperations.ts, src/domain/documentHistory.ts, src/features/editor/draftPolicy.ts, src/features/editor/toolbarPolicy.ts. Write thorough bun:test coverage for untested branches:
- documentOperations: every exported op (insert media token, move media up/down, detach/reattach, toggle task, continue list, etc. — read actual exports) including offset/selection preservation, media token at boundaries, no-op cases.
- documentHistory: undo/redo chains, grouping, breakGroup, history cap, selection restoration, external edits.
- draftPolicy: empty/deleted/new note transitions, draft discard rules, save state decisions.
- toolbarPolicy: all mode combinations (preview, selectedMedia, format, writing).
Run your tests. Do NOT fix source bugs; report failures in risks. Report tests added.`,
  },
  {
    key: 'search-polish',
    prompt: RULES + `

TASK: Search sheet polish. OWN ONLY: src/features/search/SearchSheet.tsx, src/features/search/searchPresentation.ts, tests/unit/search-presentation.test.ts. Do NOT edit index.tsx, Sheet, or repository.
Read both files and existing tests.
Deliver:
1. Extract memoized ResultRow component (React.memo) that receives precomputed title/excerpt (deriveSummary + searchExcerpt computed once per item/query via useMemo map, not inline in map on every render).
2. Avoid losing input focus / keep current behavior. Add "Limpiar" affordance? Keep minimal.
3. Add result count formatting + pagination "Cargar más resultados" retained; ensure stale requests never overwrite newer (existing logic — verify, add tests for edge cases like same query re-search, append dedupe, error on append preserves pages).
4. searchPresentation: keep tests passing; add tests for searchExcerpt with accents, unicode words, no match fallback, max bounds; appendUniqueResults preserves order and dedupes; request current helper.
5. Accessibility: rows announce "Abrir <title>. <excerpt>"; locate button label "Localizar <title> en el lienzo"; live region count.
6. Touch targets >=44 iOS/48 Android (buttons already platform-sized; verify result row minHeight 48 Android using Platform or tokens if available).
Run search tests + typecheck. Report changes.`,
  },
  {
    key: 'benchmark',
    prompt: RULES + `

TASK: Spatial/canvas performance benchmark + report. OWN ONLY: tests/benchmarks/spatial.ts and docs/BENCHMARKS.md (new). Do NOT edit src.
Read tests/benchmarks/spatial.ts and src/features/canvas/spatial.ts. Expand the benchmark to measure (with warm/cold runs, p50/p95, no flakiness):
- indexNotes + queryNotes at 1k, 10k, 100k notes (synthetic deterministic distribution).
- buildCanvasRoutes for dense 300-node viewport and sparse graphs.
- groupNotes/groupConnections overview.
- repeat runs and report ms + nodes/sec. Keep runtime under ~60s total.
Run it with bun (e.g. bun run tests/benchmarks/spatial.ts) and write docs/BENCHMARKS.md with actual measured numbers from THIS machine, methodology, and interpretation + targets from DESIGN.md (p95 <=100ms spatial etc.). Do not invent numbers. Report command + results summary.`,
  },
]

phase('Micro')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'micro:' + t.key, phase: 'Micro', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
