export const meta = {
  name: 'margen-micro3',
  description: 'Micro wave 3: domain bugfixes from regression tests + README/quality docs refresh',
  phases: [{ title: 'Micro3' }],
}

const RULES = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read DESIGN.md + goal.txt first.
Spanish UI (tú), no new deps, STRICT file ownership (other agents edit other files CONCURRENTLY). Keep existing exports/signatures compatible.
Run npm run typecheck (ignore errors ONLY in files you do not own) and relevant bun tests. Return structured report.`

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
    key: 'domain-bugfix',
    prompt: RULES + `

TASK: Fix four real domain bugs reported by regression tests. OWN ONLY: src/domain/markdown.ts, src/domain/knowledge.ts, tests/unit/formatting-regressions.test.ts, tests/unit/knowledge-utilities.test.ts. Do NOT edit other files.
Bugs:
1. markdown.ts applyMarkdownFormat: whole-selection strike/highlight doubles delimiters instead of unwrapping. Repro: applyMarkdownFormat('strike', '~~hola~~', 0, 8).text returns '~~~~hola~~~~'; highlight '==hola==' -> '====hola===='. Inner selections unwrap correctly; bold/italic/code whole selections unwrap. Cause: the unwrap path in applyInlineFormat only handles emphasis '*'/'_'. Make '~' and '=' whole-selection unwrap work consistently while preserving delimiter-run-aware behavior for nested/mixed cases.
2. knowledge.ts findDuplicates: visually empty notes containing only media tokens or rules compare equal (both strip to 'margen' or empty) and score 1. Repro: bodies '![margen](adjunto://att_1)' and '![margen](adjunto://att_2)' -> duplicate; '---' and '---' -> duplicate. Use a plain-text extraction that strips media tokens entirely (stripMediaTokens), ignores rules/empty normalized text, and returns no duplicate pair for empty content. Keep noteStats/outline behavior unchanged.
3. knowledge.ts outlineFromBody (may require markdown.ts parseMarkdown heading regex fix): closing '#' is stripped without required preceding whitespace: '## C#' -> 'C' (should be 'C#'), '#### Título#' -> 'Título' (should be 'Título#'). Only strip closing hash sequences preceded by whitespace (CommonMark rule). Ensure spaced closing hashes like '### Título ###' still strip, and existing heading tests pass. If the regex lives in markdown.ts, fix consistently there.
4. knowledge.ts findDuplicates: non-finite threshold Infinity falls back to 0.75 (returns pair) instead of treating as no match. Use Number.isNaN check for default fallback; allow Infinity/positive finite thresholds properly (clamp/validate: negative => no pairs; Infinity => only score 1 with threshold <= 1? Actually score<=1 so threshold Infinity should match nothing; implement: if !Number.isNaN(threshold) and threshold > 1 -> return []).
Add regression tests for all four in the owned test files (assert the fixed behavior). Run both test files + full unit suite + typecheck. Report.`,
  },
  {
    key: 'docs-refresh',
    prompt: RULES + `

TASK: Refresh project docs to match the new architecture (docs only). OWN ONLY: README.md, docs/DESIGN_QUALITY_GATES.md (read it first; append status section only), docs/ARCHITECTURE.md (update paths for new screen modules/repository split if needed after reading current tree). Do NOT edit code. You may read everything.
Read README.md, docs/ARCHITECTURE.md, docs/FILE_TAXONOMY.md, docs/PLATFORM_NOTES.md, docs/BENCHMARKS.md, app tree (find src -type f), package.json scripts.
Deliver:
1. README.md refresh (Spanish, concise): update feature table / what exists (custom dialog system, haptics, templates domain, outline pagination, tag search, statistics/utilities helpers, benchmark results pointer), architecture section pointing to docs/ARCHITECTURE.md and docs/FILE_TAXONOMY.md, commands (typecheck/lint/test/expo-doctor), platform notes pointer, keep it readable and accurate — do NOT claim unverified device testing or features not in code. Note custom overlays/menus instead of default OS dialogs.
2. docs/ARCHITECTURE.md: update to reflect the split directories now present (src/features/canvas/screen/*, src/features/editor/screen/*, src/features/sketch/screen/*, src/infrastructure/db/repositories/*, hooks, components dialog kit, domain templates/knowledge utilities). Keep dependency rules accurate.
3. docs/DESIGN_QUALITY_GATES.md: add a short dated status section at the end summarizing what is now implemented/verified (unit tests count from actual run, typecheck, lint clean, expo-doctor 20/20) and what still requires device/native verification (iOS/Android builds, VoiceOver/TalkBack, haptics, gestures, real performance). Run npm test and npm run typecheck yourself to get accurate numbers.
Report.`,
  },
]

phase('Micro3')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'micro3:' + t.key, phase: 'Micro3', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
