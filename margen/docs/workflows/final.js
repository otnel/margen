export const meta = {
  name: 'margen-final',
  description: 'Final wave: docs refresh, regression review, audit resolution check, coverage tests',
  phases: [{ title: 'Final' }],
}

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    findings: { type: 'array', items: { type: 'string' } },
    testsRun: { type: 'string' },
    risks: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'filesChanged', 'findings', 'testsRun', 'risks'],
}

const BASE = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md + ../goal.txt. Spanish UI. STRICT ownership (other agents run concurrently). Run npm run typecheck + npm test for accurate numbers. Return structured report.`

const TASKS = [
  {
    key: 'docs-final',
    prompt: BASE + `

TASK: Final docs refresh. OWN ONLY: README.md, docs/ARCHITECTURE.md, docs/FILE_TAXONOMY.md, docs/DESIGN_QUALITY_GATES.md, docs/PLATFORM_NOTES.md, docs/AGENT_WORKFLOW.md (new, brief). Do NOT edit code.
Read the final tree (find src -type f), all docs/, package.json, app.json, tests/unit count. Update:
- README: accurate final feature list incl. custom dialog/menu kit, shared components kit, tools hub (Resumen, Etiquetas, Plantillas, Duplicados, Más conectadas), note tools (plantillas, estadísticas, esquema, backlinks, copiar Markdown, insertar fecha, duplicar), canvas utilities (arrastrar conexión en hilo UI, duplicar nota, alinear en cuadrícula, zoom 100%, estadísticas, localizar), sketch tools (medir, transportador, cuadrícula/snap, limpiar, navegación accesible de elementos), haptics, brand assets, benchmarks pointer, docs pointers; pending native verification section kept honest. Commands section.
- ARCHITECTURE: final layered structure, new dirs/files (canvas/screen, editor/screen, sketch/screen, db/repositories, tools, components kit, hooks, arrange, docs/workflows), dependency rules, remaining debt.
- FILE_TAXONOMY: regenerate/annotate every file currently in src/ and tests/ grouped by layer with purpose/keys (verify completeness with find).
- DESIGN_QUALITY_GATES: append final dated status with actual numbers (tests pass count/files, typecheck, lint, expo-doctor, bundle export if dist/verification exists), remaining device checks.
- PLATFORM_NOTES: fix stale lines if any (icons updated, preventRemove implemented, haptics Android mapping, modal nested dialog fix). Keep concise.
- AGENT_WORKFLOW.md: short summary of how work was organized (audit -> foundation -> micro/vertical/burst -> fixes -> final; ownership rules; commands), useful for future agents.
Keep docs concise and accurate; no invented results. Run npm test/typecheck/lint/expo-doctor (read-only) to quote real numbers.`,
  },
  {
    key: 'review-code',
    prompt: BASE + `

TASK: Adversarial regression review (READ-ONLY code) -> write docs/FINAL_REVIEW.md. Do NOT edit src/tests.
Run: git -C .. diff --stat 8cd78f8..HEAD and inspect diffs for the most critical areas: components/ModalSurface+dialogHost+Dialog+ConfirmDialog, features/canvas/screen/* (workspace seq, connect preview, arrange, duplicate note, stats sheet, overlays), features/editor/screen/* (usePreventRemove dirty-only, back priority, writing trigger, templates, duplicate), features/sketch/screen/* (clear sketch undo, back guard, export timeout, gesture batching, accessible element nav), infrastructure/db/* (schema v4 migration, FTS map, tag candidates, saveNote), features/tools/*, features/export/*.
Look for actual bugs/regressions: broken props wiring, stale closures, new race conditions, undo/redo broken, data loss paths, memory leaks, accessibility regressions, import cycles, TypeScript any casts hiding issues, tests asserting wrong behavior. Verify suspicious spots by reading latest files and running targeted bun test if useful.
Write docs/FINAL_REVIEW.md: verdict, prioritized confirmed issues with file:line + concrete fix, unresolved device risks, and what was checked. Be skeptical; only report issues you can substantiate.`,
  },
  {
    key: 'audit-resolution',
    prompt: BASE + `

TASK: Verify audit findings resolution (READ-ONLY) -> write docs/AUDIT_RESOLUTION.md. Do NOT edit src/tests.
Compare docs/ACCESSIBILITY_AUDIT.md, docs/PLATFORM_AUDIT.md, docs/PERFORMANCE_AUDIT.md, docs/DESIGN_REVIEW.md findings against current code. For each High/Medium finding: status Resuelto / Parcial / Pendiente with file:line evidence (read latest code). Keep a compact table plus short notes. Highlight any high-severity item still open with exact fix suggestion for a follow-up agent. Also list items requiring device verification (cannot be resolved statically).`,
  },
  {
    key: 'coverage-tests',
    prompt: BASE + `

TASK: Add targeted tests for any uncovered pure module found in latest tree. OWN ONLY: NEW file tests/unit/extra-coverage-final.test.ts. Do NOT edit src or other tests.
Read recently added pure helpers: src/features/canvas/arrange.ts (already arrange.test.ts), src/features/sketch/sketchTools.ts, src/domain/graph.ts, src/features/tools/toolsPresentation.ts, src/features/editor/screen/noteTools.ts, src/domain/templates.ts, src/infrastructure/files/filePolicy.ts, src/features/editor/commands.ts. Check existing tests to avoid duplication; add focused tests only for important uncovered edge cases (UTF-16/graphemes, empty inputs, bounds, ordering, snap boundaries, formatting Spanish pluralization). Keep new file self-contained. Run it + full npm test + typecheck. Report counts and any real source bugs found (do not fix).`,
  },
]

phase('Final')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'final:' + t.key, phase: 'Final', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
