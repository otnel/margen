export const meta = {
  name: 'margen-perf-100',
  description: '100-agent optimization program: profiling, 73 disjoint micro-optimizations, checks, fixes, review, tests for smooth 60Hz',
  phases: [
    { title: 'Profile', detail: '12 read-only profiling agents' },
    { title: 'Optimize', detail: '73 disjoint file-ownership optimization agents' },
    { title: 'Checks', detail: 'typecheck/lint/tests + benchmark' },
    { title: 'Final', detail: 'fixers, reviewers, perf tests, device profile, docs' },
  ],
}

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    optimizations: { type: 'array', items: { type: 'string' } },
    measurements: { type: 'string' },
    risks: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'filesChanged', 'optimizations', 'measurements', 'risks'],
}

const BASE = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Goal: smooth 60Hz performance (16.67ms frame budget) and low latency across canvas, editor, sketch, sheets, startup, DB.
Read ../DESIGN.md, docs/PERFORMANCE_AUDIT.md, docs/RESEARCH_GUIDELINES.md (sections 1,3,4), and docs/perf/*.md when present.
Spanish UI copy only if needed; tokens only; no new dependencies; preserve behavior, visuals, accessibility, exports/props. STRICT file ownership: only edit assigned files (other agents run concurrently in disjoint files). Read LATEST files before editing. Run npx tsc --noEmit (ignore errors ONLY in unowned files) and targeted bun tests. No repo-wide formatters, no git commits. Return structured report with concrete optimizations and expected impact; if no safe measurable win exists, report that honestly instead of churning.`

function auditPrompt(focus, files, extra = '') {
  return BASE + `

AUDIT TASK (READ-ONLY for code): do NOT edit src or tests. Write ONE file docs/perf/${focus.key}.md (Spanish, concise <= 120 lines).
Focus: ${focus.desc}
Key files: ${files}
Inspect current code and existing docs. Identify the top concrete performance problems for 60Hz smoothness and responsiveness: per-frame JS work, expensive re-renders/prop instability, allocations in hot loops, O(n)/O(n^2) scans on keystroke/gesture/render, synchronous IO, list virtualization gaps, SVG work, startup/boot delays, cache/memo misses, effect churn, unnecessary state updates. For each finding: file:line, why it costs ms, exact minimal fix (function/approach), expected impact, risk. Prioritize P0 (per-frame/blocking) / P1 (interaction latency) / P2 (niceness). Also list 5-10 fast wins implementable by a single-file micro-task. Optionally run read-only measurements (bun tests/benchmarks/spatial.ts, bun -e micro-benchmarks of pure functions) and cite measured numbers honestly. ${extra}
Create docs/perf dir via Write path. Return structured report.`
}

const AUDITS = [
  ['canvas-render', 'Canvas render pipeline: useCanvasScene derived data (indexNotes, canvasEdges, allocateConnectorPorts, routes, routeRevision, visible notes, overview groups), CanvasStage/CanvasScreen render tree, NoteNode memo/render, EdgesLayer batching, lens evaluation.', 'src/features/canvas/screen/useCanvasScene.ts, CanvasStage.tsx, CanvasScreen.tsx, src/features/canvas/NoteNode.tsx, EdgesLayer.tsx, layout.ts, spatial.ts, composition.ts, useCanvasState.ts'],
  ['canvas-gestures', 'Canvas interaction hot paths: camera shared values/reactions/persist, gesture worklets, drag commit, connect drag preview, height measurement batching, hit testing, haptics/announces, sheet serializers, selection/move logic.', 'src/features/canvas/screen/useCanvasCamera.ts, useCanvasGestures.ts, useCanvasConnections.ts, useCanvasActions.ts, CanvasScreen.tsx, CanvasOverlaysHost.tsx, CanvasOverlays.tsx, layout.ts, spatial.ts'],
  ['editor-typing', 'Editor keystroke path: useNoteDocument (handleChangeText, history record, cursor, save scheduling), InlineMarkdownEditor (buildFlow/parse/anchor/selection restore/render), MarkdownPreview parse+render, WritingBar trigger/scan, commands, liveMarkdown, editorFlow/anchorRecovery.', 'src/features/editor/screen/useNoteDocument.ts, useWritingTrigger.ts, src/features/editor/InlineMarkdownEditor.tsx, MarkdownPreview.tsx, WritingBar.tsx, EditorToolbar.tsx, commands.ts, liveMarkdown.ts, editorFlow.ts, anchorRecovery.ts, markdownCache.ts, sourceRanges.ts'],
  ['editor-media', 'Editor media pipeline: attachment refresh/load, sketch doc loading, NativeMediaBlock rendering/resize, SketchPreview strokes path building, ImageViewer, useNoteMedia (detach/attach/share/retention), media token scans.', 'src/features/editor/screen/useNoteMedia.ts, NativeMediaBlock.tsx, ImageViewer.tsx, src/features/sketch/SketchPreview.tsx, src/application/attachments.ts, src/infrastructure/files/fileStore.ts, src/domain/mediaTokens.ts'],
  ['sketch', 'Sketch editor perf: touch gesture handlers (pen/eraser/select/pan/zoom), SketchStage SVG rendering and path caching, live ink layer, viewport transforms, document history clones/undo, persistence debounce/clone, panel renders.', 'src/features/sketch/screen/SketchEditorScreen.tsx, SketchStage.tsx, useSketchGestures.ts, useSketchDocument.ts, useSketchViewport.ts, sketchViewport.ts, liveInk.ts, SketchToolsBar.tsx, SketchPrecisionPanel.tsx, SketchElementPanel.tsx, src/domain/sketch.ts'],
  ['db', 'SQLite & repository hot paths: startup migrations/verification/backfill, saveNote transaction/FTS/tags, search FTS/LIKE/tag, loadWorkspaceGraph, suggestions, sketches, attachments, restore, write queue serialization, query plans.', 'src/infrastructure/db/database.ts, schema.ts, repository.ts, src/infrastructure/db/repositories/*.ts'],
  ['lists-export', 'Sheets/lists/export perf: SearchSheet pagination/render, OutlineSheet derived lists, ExportSheet selection/stats/build, ToolsSheet/Connect/Connections/Workspace sheets, packService/zipService memory/CPU, ModalSurface scroll.', 'src/features/search/*, src/features/outline/*, src/features/export/ExportSheet.tsx, src/features/tools/*, src/features/graph/*, src/features/workspaces/*, src/infrastructure/export/packService.ts, zipService.ts, src/domain/contextPack.ts'],
  ['startup-shell', 'Startup, shell and providers: _layout boot sequence, splash, theme/context providers, Dialog/Toast providers, app routes, error boundaries, ModalSurface/buttons render overhead, font/asset loading, initial workspace load and camera restore.', 'src/app/_layout.tsx, src/app/index.tsx, src/app/nota/[id].tsx, src/app/boceto/[id].tsx, src/design/theme.ts, src/components/*.tsx, src/features/canvas/screen/useCanvasSession.ts, src/infrastructure/db/database.ts'],
  ['pure-domain', 'Pure domain hot functions: markdown parse/format, text deriveSummary/truncate, composition/canvasText caches, mediaTokens scans, knowledge noteLinks/canvasEdges, graph, suggestions, sha256, geometry/sketch math. Optionally run bun -e micro-benchmarks and tests/benchmarks/spatial.ts.', 'src/domain/*.ts, src/features/canvas/composition.ts, src/features/canvas/layout.ts, src/features/canvas/spatial.ts, src/features/editor/commands.ts, tests/benchmarks/spatial.ts'],
  ['svg-render', 'SVG & native drawing performance: EdgesLayer batches/markers/dots/edge previews, SketchStage paths/guides, SketchPreview stroke path rebuilds, CanvasSketchPreview, camera matrix animated props, vectorEffect usage, SVG viewport bounding.', 'src/features/canvas/EdgesLayer.tsx, src/features/sketch/screen/SketchStage.tsx, src/features/sketch/SketchPreview.tsx, src/features/canvas/CanvasSketchPreview.tsx, cameraMatrix.ts, src/domain/sketch.ts, src/domain/geometry.ts'],
  ['react-rerenders', 'React re-render and prop stability audit across all screens/components: inline callbacks/objects breaking memo, context value churn, state placement causing subtree re-renders, expensive calculations in render, list keys/items, Modal/Sheet remounts.', 'src/features/canvas/screen/*.tsx, src/features/editor/screen/*.tsx, src/features/editor/*.tsx, src/features/sketch/screen/*.tsx, src/components/*.tsx, src/features/**/*Sheet.tsx'],
  ['device-baseline', 'Real emulator baseline profile. The app runs on emulator-5554 (Metro active). Use adb (C:\\Users\\lejze\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe) read-only-ish: ensure app is foreground (am start -n com.margen.notas/.MainActivity), run dumpsys gfxinfo com.margen.notas reset, then script 4-6 non-destructive gestures (horizontal/vertical swipes on empty canvas area, pinch not required) via adb shell input swipe, then dumpsys gfxinfo framestats to compute frame counts, jank %, p50/p90/p99 frame time, and note any dropped-frame patterns. Do NOT wipe data, kill emulator, uninstall, or edit app state destructively; if app is on a sheet press keyevent 4 first. If adb unavailable report that.', 'adb + installed app com.margen.notas on emulator-5554; write docs/perf/device-baseline.md only.'],
]

phase('Profile')
const auditResults = await parallel(AUDITS.map(([key, desc, files, extra]) => () =>
  agent(auditPrompt({ key, desc }, files, extra || ''), { label: 'profile:' + key, phase: 'Profile', schema: REPORT })
))

const OPT = [
  // Canvas 22
  ['c01-scene', 'src/features/canvas/screen/useCanvasScene.ts', 'Incremental derived data: avoid rebuilding indexNotes/canvasEdges/ports/routes when only selection/lens changes; stable route revision; memoize lens eval separately; reduce O(N) work per render; avoid new Set/Map every render; useLayoutEffect hitContext; bounds.'],
  ['c02-camera', 'src/features/canvas/screen/useCanvasCamera.ts', 'Reduce camera reaction crossings/re-renders, batch zoom label updates, avoid persist writes on every tick, stabilize callbacks; keep worklets pure.'],
  ['c03-gestures', 'src/features/canvas/screen/useCanvasGestures.ts', 'Height measurement batching (rAF + thresholds), avoid redundant setNotes, cheap X/Y checks, hit test tolerance, worklet->JS calls minimal; ensure blank tap/drag logic unchanged.'],
  ['c04-connections', 'src/features/canvas/screen/useCanvasConnections.ts', 'Coalesce connect drag target updates, stable handlers, suggestion flow token, avoid recreating Sets/arrays per move; keep UI-thread preview.'],
  ['c05-session', 'src/features/canvas/screen/useCanvasSession.ts', 'refreshGraph diff/merge reuse objects when unchanged, avoid full reloads on focus, debounce camera/state writes, seq guards; reduce per-focus work.'],
  ['c06-actions', 'src/features/canvas/screen/useCanvasActions.ts', 'Stabilize callbacks (useCallback deps) to keep memoized children from re-rendering, avoid recomputing note rects/serializers, findFreeSpot spatial use; keep behavior.'],
  ['c07-canvas-screen', 'src/features/canvas/screen/CanvasScreen.tsx', 'Reduce parent re-renders (state grouping, memoized handlers, stable props to TopBar/Host/Stage), avoid repeated lens announcements/haptics; keep back priority and sheets.'],
  ['c08-canvas-stage', 'src/features/canvas/screen/CanvasStage.tsx', 'Memoize rendered tree, stable keys and props to NoteNode/EdgesLayer, avoid inline object/callback creation per render, cluster/overview rendering cost; keep lens/selection.'],
  ['c09-note-node', 'src/features/canvas/NoteNode.tsx', 'Custom memo comparator; stabilize gesture config; avoid per-render object creation; keep worklets UI-thread; ensure lens/props stable; reduce text/span render cost.'],
  ['c10-edges-layer', 'src/features/canvas/EdgesLayer.tsx', 'Memo/batch caches invalidate only on real changes; avoid rebuilding styles/batches; stable marker/dot keys; reduce animated wrapper overhead; SVG path grouping; keep arrows/dots/lens.'],
  ['c11-overlays-host', 'src/features/canvas/screen/CanvasOverlaysHost.tsx', 'Memoize subpanels; avoid re-render on every drag state change; isolate suggestion/selection/move panels; stable callbacks; keep announcements.'],
  ['c12-lens', 'src/features/canvas/screen/LensControl.tsx', 'Memo components; avoid recreating labels/objects; keep pill/radios accessible; reduce sheet rows work.'],
  ['c13-topbar', 'src/features/canvas/screen/CanvasTopBar.tsx', 'Memo top bar/lens pill; avoid per-render text metrics; stable callbacks; width calc cheap; keep accessibility.'],
  ['c14-canvas-menus', 'src/features/canvas/screen/CanvasMenuSheet.tsx, src/features/canvas/screen/CanvasSheets.tsx, src/features/canvas/screen/NoteContextMenu.tsx, src/features/canvas/screen/NoteStatsSheet.tsx', 'Memoize sheet content/rows; avoid recreating arrays; stable callbacks; reduce redundant renders when unseen.'],
  ['c15-layout', 'src/features/canvas/layout.ts', 'Optimize hot geometry (naturalGeometry/routeEdge/arrow bases/dots/rounded polylines): fewer allocations, inline math, fast paths, worklet-friendly; keep exact outputs/tests.'],
  ['c16-spatial', 'src/features/canvas/spatial.ts', 'Optimize buildCanvasRoutes/selectRoutes/index/group/port allocation/RouteCache: reduce allocations, single-pass loops, cache keys cheap, retain/evict; keep tests.'],
  ['c17-composition', 'src/features/canvas/composition.ts', 'Speed composeNote/canvasText/detectNoteNature caches & parsing: lower per-call overhead, avoid duplicate parsing, cache by string cheaply; keep outputs.'],
  ['c18-overlays', 'src/features/canvas/CanvasOverlays.tsx, src/features/canvas/RelationPopover.tsx', 'Memo popover rows/connection handle; reduce re-renders; keep back handler cleanup; keep accessibility.'],
  ['c19-preview-popover', 'src/features/canvas/CanvasSketchPreview.tsx, src/features/canvas/cameraMatrix.ts, src/features/canvas/popover.ts', 'Cheap preview path math, cached geometry, avoid worklet allocations; keep behavior.'],
  ['c20-state', 'src/features/canvas/screen/useCanvasState.ts, src/features/canvas/screen/constants.ts, src/features/canvas/screen/types.ts', 'Reduce state object churn; stable setters; ensure minimal context/prop spreading; keep API.'],
  ['c21-arrange-lens', 'src/features/canvas/arrange.ts, src/features/lenses/lensPresentation.ts', 'Optimize grid arrangement & lens evaluation: single pass, avoid sets/arrays copies, early exits, memo-friendly; keep tests.'],
  ['c22-routes', 'src/app/index.tsx, src/app/boceto/[id].tsx', 'Verify thin route wrappers are minimal; tiny cleanup only; no behavioral changes.'],
  // Editor 17
  ['e01-note-doc', 'src/features/editor/screen/useNoteDocument.ts', 'Keystroke path: cheaper handleChangeText/history/cursor (caretAfterTextChange), debounce/save scheduling, avoid scans per keystroke; keep durability/tests.'],
  ['e02-inline-editor', 'src/features/editor/InlineMarkdownEditor.tsx', 'Reduce buildFlow/parse/renders per keystroke: memoize blocks, stable keys, avoid re-rendering before/after blocks, cheaper selection restore rAF, active spans; keep IME/undo.'],
  ['e03-markdown-preview', 'src/features/editor/MarkdownPreview.tsx', 'Memoize parsed blocks/block components; avoid re-parse/re-render; cheaper task/link rendering; keep accessibility.'],
  ['e04-writing-bar', 'src/features/editor/WritingBar.tsx', 'Avoid re-render/scan per keystroke, memo OptionRow/lists, cheap filtering, cancel stale async; keep debounce/announce.'],
  ['e05-toolbars', 'src/features/editor/EditorToolbar.tsx, src/features/editor/screen/EditorFooterBar.tsx', 'Memo toolbar/footer, stable items, avoid moveMediaBlock recompute, reduce layout/style object allocations; keep props.'],
  ['e06-handlers', 'src/features/editor/screen/useNoteEditorHandlers.ts', 'Stabilize callbacks and deps to avoid child re-renders; reduce per-render closures; keep detach/undo/back logic.'],
  ['e07-note-media', 'src/features/editor/screen/useNoteMedia.ts', 'Parallel/cached sketch/attachment loading, avoid repeat scans on body change, stable callbacks; keep behavior.'],
  ['e08-native-media', 'src/features/editor/NativeMediaBlock.tsx', 'Reduce rerenders; memoize pan responder/visuals; cheaper sketch bounds/preview sizing; keep a11y.'],
  ['e09-sketch-preview', 'src/features/sketch/SketchPreview.tsx', 'Cache stroke path strings by stroke identity/length; memo element paths; avoid rebuilding all paths on unrelated renders; keep export output.'],
  ['e10-doc-presentation', 'src/features/editor/documentPresentation.ts, src/features/editor/spanStyle.ts, src/features/editor/liveMarkdown.ts, src/features/editor/commands.ts', 'Pure hot helpers: cache style objects/heading metrics, optimize liveMarkdown/commands/trigger regexes, cheap summarize/writingChoices; keep outputs/tests.'],
  ['e11-editor-flow', 'src/features/editor/anchorRecovery.ts, src/features/editor/editorFlow.ts, src/features/editor/markdownCache.ts, src/features/editor/sourceRanges.ts', 'Optimize flow/anchor/range parsing hot paths and LRU cache ops; avoid repeated regex/allocations; keep tests.'],
  ['e12-editor-chrome', 'src/features/editor/screen/EditorHeader.tsx, src/features/editor/screen/EditorBanners.tsx, src/features/editor/screen/EditorLoading.tsx, src/features/editor/screen/NoteEditorBody.tsx', 'Memo/cheap renders, avoid layout thrash/measure churn, stable callbacks/styles; keep a11y.'],
  ['e13-editor-sheets', 'src/features/editor/screen/NoteMenuSheet.tsx, src/features/editor/screen/NoteInfoSheet.tsx, src/features/editor/screen/NoteOutlineSheet.tsx, src/features/editor/screen/noteTools.ts, src/features/editor/screen/enterTransition.ts', 'Memoize sheets/content and helper computations; reduce enterTransition re-renders; keep behavior.'],
  ['e14-note-route', 'src/app/nota/[id].tsx', 'Reduce parent renders and inline closures; memoize child props; keep detach/continuity/back/announce behavior.'],
  ['e15-editor-misc', 'src/features/editor/caretTracking.ts, src/features/editor/draftPolicy.ts, src/features/editor/toolbarPolicy.ts, src/features/editor/mediaInteraction.ts, src/features/editor/detachThought.ts, src/features/editor/screen/sheetTransition.ts', 'Pure micro-opts: cheap helpers, avoid allocations; keep tests.'],
  ['e16-editor-ui', 'src/features/editor/screen/DetachActionBar.tsx, src/features/editor/screen/RelationLink.tsx, src/features/editor/screen/useEditorKeyboard.ts, src/features/editor/screen/useEditorUiState.ts, src/features/editor/screen/useWritingTrigger.ts, src/features/editor/screen/ImageViewer.tsx', 'Reduce re-renders/state churn; stable callbacks; keyboard listener efficiency; cheap derived values; keep behavior.'],
  ['e17-shell', 'src/app/_layout.tsx', 'Startup path: single boot, avoid duplicate work, minimize root re-renders, stable providers; keep error boundary/splash.'],
  // Sketch 10
  ['s01-sketch-screen', 'src/features/sketch/screen/SketchEditorScreen.tsx', 'Reduce re-renders per stroke/gesture/panel; stable callbacks; cheap derived props; keep back/export/panels.'],
  ['s02-sketch-stage', 'src/features/sketch/screen/SketchStage.tsx', 'Path cache/memo, fewer SVG nodes, avoid full rebuild on eraser/pan, stable handlers, guide rendering cheap; keep a11y/gestures.'],
  ['s03-sketch-gestures', 'src/features/sketch/screen/useSketchGestures.ts', 'rAF batching for pen/eraser/move, avoid setState per move, cheaper hit tests, pointer math; keep behavior/tests.'],
  ['s04-sketch-doc', 'src/features/sketch/screen/useSketchDocument.ts', 'Reduce clone/history/persist cost, debounce/serialize efficiently, avoid deep copies when not needed; keep durability.'],
  ['s05-sketch-viewport', 'src/features/sketch/screen/useSketchViewport.ts, src/features/sketch/screen/sketchViewport.ts, src/features/sketch/screen/liveInk.ts', 'Cheaper viewport transforms/live ink incremental path, avoid re-render/state per pan event; keep tests.'],
  ['s06-sketch-tools', 'src/features/sketch/screen/SketchToolsBar.tsx', 'Memo tools/rows, avoid recreating arrays/styles; keep a11y.'],
  ['s07-sketch-panels', 'src/features/sketch/screen/SketchPrecisionPanel.tsx, src/features/sketch/screen/SketchElementPanel.tsx', 'Memo panels/row components; avoid recomputing forms; reduce re-renders; keep a11y/behavior.'],
  ['s08-sketch-misc', 'src/features/sketch/screen/SketchHeader.tsx, src/features/sketch/screen/useSketchInstruments.ts, src/features/sketch/screen/useSketchExport.ts, src/features/sketch/screen/useSketchBackGuard.ts, src/features/sketch/screen/sketchExport.ts, src/features/sketch/screen/sketchScreenTypes.ts', 'Memo header/cheap derived values, export path efficiency, stable callbacks; keep tests.'],
  ['s09-sketch-domain', 'src/domain/sketch.ts, src/domain/sketchRevision.ts, src/features/sketch/sketchTools.ts, src/features/sketch/sketchPresentation.ts', 'Optimize stroke path building/bounds/sanitize/revision helpers; fewer allocations; keep outputs/tests.'],
  ['s10-geometry', 'src/domain/geometry.ts', 'Optimize geometry hot helpers (distance/hit/snap/arc/bounds/path); pure single-pass math; keep tests.'],
  // Infra/domain 14
  ['i01-db-core', 'src/infrastructure/db/database.ts, src/infrastructure/db/schema.ts', 'Startup/migration/verify/backfill efficiency, transaction queue, cheap checks; keep tests/data safety.'],
  ['i02-repo-notes', 'src/infrastructure/db/repositories/notes.ts', 'saveNote/getNote/placement/delete/count efficiency: fewer queries, batch FTS/tags, index usage; keep behavior/tests.'],
  ['i03-repo-search', 'src/infrastructure/db/repositories/search.ts', 'searchNotes/listWritingCandidates/listTagCandidates query efficiency, limits, FTS/LIKE/tag plans, avoid scans; keep shapes.'],
  ['i04-repo-graph', 'src/infrastructure/db/repositories/graph.ts, src/infrastructure/db/repositories/edges.ts', 'loadWorkspaceGraph + edge ops query plans/subqueries/index use; keep output identical.'],
  ['i05-repo-suggestions', 'src/infrastructure/db/repositories/suggestions.ts', 'Candidate selection/scoring/insert efficiency; bounded scans, maps, transaction scope; keep behavior.'],
  ['i06-repo-media', 'src/infrastructure/db/repositories/sketches.ts, src/infrastructure/db/repositories/attachments.ts, src/infrastructure/db/repositories/internal.ts', 'Sketch/attachment query + mapper efficiency, fewer roundtrips; keep tests.'],
  ['i07-repo-rest', 'src/infrastructure/db/repositories/workspaces.ts, src/infrastructure/db/repositories/restore.ts, src/infrastructure/db/repositories/settings.ts, src/infrastructure/db/repository.ts', 'Workspace/restore/settings efficiency; restore loops use maps; facade zero overhead; keep behavior.'],
  ['i08-export-infra', 'src/infrastructure/export/packService.ts, src/infrastructure/export/zipService.ts', 'Reduce sync/blocking work, avoid repeated hashing/allocations, chunk/stream-friendly, size guards; keep tests/limits.'],
  ['i09-context-pack', 'src/domain/contextPack.ts', 'Optimize buildContextPack loops/copies/hashing/media handling; fewer allocations; keep limits/tests.'],
  ['i10-files', 'src/application/attachments.ts, src/infrastructure/files/fileStore.ts, src/infrastructure/files/filePolicy.ts', 'Reduce file IO/hash roundtrips, avoid redundant directory ops, fast path helpers; keep tests/safety.'],
  ['i11-markdown', 'src/domain/markdown.ts', 'Parser/format hot paths: fewer regex/allocations, cache parse results where safe, cheap ranges; keep tests.'],
  ['i12-text-knowledge', 'src/domain/text.ts, src/domain/knowledge.ts', 'deriveSummary/canvasEdges/noteLinks hot paths: cache bounded derivations, avoid re-parsing bodies repeatedly; keep outputs/tests.'],
  ['i13-domain-misc', 'src/domain/mediaTokens.ts, src/domain/suggestions.ts, src/domain/graph.ts, src/domain/sha256.ts, src/domain/ids.ts, src/domain/templates.ts', 'Pure hot functions: single-pass scans, cheaper regex/caching, avoid allocations; keep tests.'],
  ['i14-history-ops', 'src/domain/documentHistory.ts, src/domain/documentOperations.ts', 'History/op diffs: cheaper grouping/capping/cloning; keep tests.'],
  // Features/components 10
  ['f01-search', 'src/features/search/SearchSheet.tsx, src/features/search/searchPresentation.ts', 'Memo rows/derived results, cheaper excerpts/filtering, reduce per-render work; keep pagination/a11y.'],
  ['f02-outline', 'src/features/outline/OutlineSheet.tsx, src/features/outline/outlinePresentation.ts', 'Memo entries/sorted/title maps, reduce recompute on selection toggle, cheaper render slices; keep pagination/a11y.'],
  ['f03-export-sheet', 'src/features/export/ExportSheet.tsx', 'Memo metrics/maps, avoid scans per toggle, cheap stats/formatting; keep flow/a11y.'],
  ['f04-tools', 'src/features/tools/ToolsSheet.tsx, src/features/tools/toolsPresentation.ts', 'Memo hub builders, avoid recompute on unrelated state, cheaper summary/duplicates/tags; keep a11y.'],
  ['f05-graph-sheets', 'src/features/graph/ConnectSheet.tsx, src/features/graph/ConnectionsSheet.tsx', 'Memo rows/filtered lists, cheaper sorting/search, avoid re-render on selection; keep a11y.'],
  ['f06-workspaces', 'src/features/workspaces/WorkspaceSheet.tsx', 'Memo filtered list/rows, avoid expensive re-renders; keep behavior.'],
  ['f07-modal-kit', 'src/components/ModalSurface.tsx, src/components/Sheet.tsx, src/components/CenteredModal.tsx, src/components/ConfirmDialog.tsx, src/components/Dialog.tsx, src/components/ModalHeader.tsx, src/components/dialogHost.ts', 'Reduce modal re-renders/effect churn, memo content/headers, cheaper focus effects; keep a11y/timing.'],
  ['f08-overlay-kit', 'src/components/Toast.tsx, src/components/BusyOverlay.tsx, src/components/ErrorBoundary.tsx, src/components/FloatingPanel.tsx, src/components/ActionMenu.tsx', 'Memo providers/values, avoid re-render of children, cheaper animations; keep a11y.'],
  ['f09-controls-kit', 'src/components/buttons.tsx, src/components/TextField.tsx, src/components/Checkbox.tsx, src/components/ChoiceChip.tsx, src/components/RadioRow.tsx, src/components/SectionLabel.tsx, src/components/StatTile.tsx, src/components/Icon.tsx, src/components/interaction.ts', 'Memo components/icon paths, cache styles, avoid recreating handlers; keep a11y/props.'],
  ['f10-design-hooks', 'src/design/theme.ts, src/design/motion.ts, src/design/haptics.ts, src/hooks/useAnnounce.ts, src/hooks/useHardwareBack.ts', 'Cache theme objects, cheap hooks/subscriptions, no-op fast paths; keep tests/API.'],
]

phase('Optimize')
const optResults = await parallel(OPT.map(([key, files, hint]) => () =>
  agent(BASE + `

OPTIMIZATION TASK: ${key}
OWN ONLY: ${files}
Hints (verify against latest code; apply only safe wins): ${hint}
Read relevant docs/perf/*.md first (written by profiling agents) + your files. Preserve exact behavior, visuals, accessibility, exports, props, and tests. Do NOT edit tests or other files. Add no dependencies. If file(s) contain nothing safely optimizable, report that clearly and leave them unchanged.
After edits run: npm run typecheck (ignore errors only in unowned files) and targeted bun tests for your domain. Return structured report: summary, filesChanged, optimizations (each with before -> after idea and expected impact), measurements (what you ran), risks.`,
    { label: 'opt:' + key, phase: 'Optimize', schema: REPORT })
))

phase('Checks')
const checkAgent = agent(BASE + `

CHECK TASK (read-only for code): Run from margen/:
1) npm run typecheck
2) npm run lint
3) npm test
4) npx expo-doctor
Capture exact outputs (tail + error lines). Write docs/perf/checks.md (Spanish) with: commands run, pass/fail counts, every error/warning with file:line, and a categorized list of files/areas that need fixing by final-phase fixers. Do NOT edit src/tests/config. Return summary.`, { label: 'checks', phase: 'Checks', schema: REPORT })

const benchAgent = agent(BASE + `

BENCHMARK TASK: OWN ONLY: tests/benchmarks/spatial.ts, docs/BENCHMARKS.md.
Read docs/perf/pure-bench.md and device-baseline if present. Run bun run tests/benchmarks/spatial.ts twice (note variance; concurrency may exist). Compare with documented previous numbers in docs/BENCHMARKS.md. If useful add lightweight editor/pure benchmarks in the same file only if runtime stays under ~60s total (do not break CLI). Update docs/BENCHMARKS.md with fresh measured numbers/date/methodology/limitations (no invented numbers). Return measurements.`, { label: 'benchmark', phase: 'Checks', schema: REPORT })

const checksOut = await parallel([() => checkAgent, () => benchAgent])

phase('Final')
const FINAL = [
  ['fixer-canvas', BASE + `

FIX TASK: Read docs/perf/checks.md (or run npm run typecheck + npm run lint + npm test yourself if missing). Fix ALL failures/warnings in your ownership: src/features/canvas/**, src/features/lenses/**, src/app/**. Also fix tests failures caused by your owned files only if the test file is tests/unit/*canvas*/*lens*/*connector*/*port*/*spatial*/*redesign*/*composition*/*arrange*/*enter-transition* (do not edit other test files; report them). Re-run typecheck/lint/tests to confirm zero failures in owned files. Do not change behavior/visuals. Return summary.`, 'src/features/canvas/**, src/features/lenses/**, src/app/**, related tests/unit files listed'],
  ['fixer-rest', BASE + `

FIX TASK: Read docs/perf/checks.md (or run checks yourself if missing). Fix ALL failures/warnings in your ownership: src/features/{editor,sketch,export,graph,outline,search,tools,workspaces}/**, src/components/**, src/design/**, src/domain/**, src/application/**, src/infrastructure/**, src/hooks/**, tests/unit/** (only tests whose failures stem from your owned files). Never touch files owned by fixer-canvas (src/features/canvas, lenses, app). Re-run typecheck/lint/tests; confirm green. Return summary.`, 'everything except src/features/canvas/**, src/features/lenses/**, src/app/**'],
  ['reviewer-canvas', BASE + `

READ-ONLY REVIEW: Inspect git diff of optimization changes (git -C .. diff --stat 0531690..HEAD or working tree) for canvas/editor/sketch render paths. Write docs/perf/review-canvas.md: confirmed perf wins, regressions/bugs introduced, remaining hotspots with file:line + concrete next fixes, and honest 60Hz risk assessment. Do NOT edit src/tests.`, 'docs/perf/review-canvas.md'],
  ['reviewer-data', BASE + `

READ-ONLY REVIEW: Inspect diff for DB/infra/domain/export/components/sheets. Write docs/perf/review-data.md: wins, correctness/perf regressions, remaining hotspots (file:line + fix), DB query risks, export blocking, list virtualization gaps. Do NOT edit src/tests.`, 'docs/perf/review-data.md'],
  ['reviewer-60hz', BASE + `

READ-ONLY REVIEW: Against docs/RESEARCH_GUIDELINES.md §4 budgets and §5 checklist, evaluate current code for 60Hz/120Hz smoothness (canvas gestures, SVG, editor typing, sketch ink, lists, modals, startup). Write docs/perf/review-60hz.md with pass/fail/gap table and top 10 remaining optimizations ranked by impact. Do NOT edit src.`, 'docs/perf/review-60hz.md'],
  ['reviewer-react', BASE + `

READ-ONLY REVIEW: React render performance of current tree: identify remaining unstable props/callbacks, context churn, expensive render computations, missing memo, list key issues across screens/components (file:line + fix). Write docs/perf/review-react.md. Do NOT edit src.`, 'docs/perf/review-react.md'],
  ['reviewer-platform', BASE + `

READ-ONLY REVIEW: Native smoothness & platform perf: Android/iOS gesture/thread behavior, Reanimated worklets correctness/perf, Modal/Sheet animations, keyboard, haptics overhead, startup, memory leaks/timers, SVG vs native. Write docs/perf/review-platform.md (prioritized actionable list). Do NOT edit src.`, 'docs/perf/review-platform.md'],
  ['tests-perf-1', BASE + `

TEST TASK: OWN ONLY NEW file tests/unit/perf-regressions-a.test.ts. Read changed modules (composition caches, markdown/text caches, layout/spatial route/port/arrow pure math, geometry, editor flow/anchor/markdownCache) and add regression tests for performance invariants and correctness: cache hits/eviction/invalidation, idempotence, memoized results identical to fresh computation, route budget caps, port determinism, no mutation, large-input linear sanity. Avoid flaky wall-clock thresholds; if timing used, use generous bounds. Run new test + typecheck. Do NOT edit src.`, 'tests/unit/perf-regressions-a.test.ts'],
  ['tests-perf-2', BASE + `

TEST TASK: OWN ONLY NEW file tests/unit/perf-regressions-b.test.ts. Cover pure modules: lenses, detachThought, enterTransition, contextPack limits/estimates, mediaTokens, sha256, knowledge/noteStats, graph, suggestions, toolsPresentation, arrange, motion tokens sanity. Test caching/determinism/invalidation + edge cases important for perf (large lists, repeated calls, bounded outputs). Run new test + typecheck. Do NOT edit src.`, 'tests/unit/perf-regressions-b.test.ts'],
  ['device-after', BASE + `

DEVICE PROFILE: Emulator-5554 has app com.margen.notas + Metro. Follow same safe protocol as docs/perf/device-baseline.md (read it). Run dumpsys gfxinfo reset -> scripted swipes on canvas -> dumpsys gfxinfo framestats; compute frame/jank/p50/p90/p99; compare with baseline. Do not wipe/kill/uninstall; press back if sheet open. Write docs/perf/device-after.md with real numbers & limitations. No src edits.`, 'docs/perf/device-after.md'],
  ['summary-docs', BASE + `

DOCS TASK: OWN ONLY docs/perf/SUMMARY.md + README.md (perf section only + test counts). Read all docs/perf/*.md, docs/BENCHMARKS.md, docs/DESIGN_QUALITY_GATES.md. Write SUMMARY.md (Spanish, concise): goals, baseline vs after metrics, optimizations applied grouped by area, test/bench evidence, remaining risks/hotspots, how to measure on device, 60Hz checklist status. Update README performance/test numbers (run npm test/typecheck/lint for current counts). No code edits.`, 'docs/perf/SUMMARY.md, README.md'],
  ['gates-docs', BASE + `

DOCS TASK: OWN ONLY docs/DESIGN_QUALITY_GATES.md, docs/PERFORMANCE_AUDIT.md (append status section), docs/DESIGN_EXCELLENCE.md (perf status only). Read docs/perf/*.md and run checks (npm test/typecheck/lint/expo-doctor) for final numbers. Append a dated performance-optimization status with real results and remaining device verification items. No code edits.`, 'docs/... listed'],
  ['reviewer-integrity', BASE + `

READ-ONLY INTEGRITY REVIEW: Inspect optimization diff for data integrity, workspace isolation, save durability, undo/history, SQLite migration/transaction safety, export/import limits, and behavior regressions (not performance). Run targeted tests if useful. Write docs/perf/review-integrity.md with confirmed issues (file:line + fix) and pass notes. Do NOT edit src/tests.`, 'docs/perf/review-integrity.md'],
]

const finalResults = await parallel(FINAL.map(([key, prompt, own]) => () =>
  agent(prompt + `

OWNERSHIP: ${own}`, { label: 'final:' + key, phase: 'Final', schema: REPORT })
))

return {
  profiles: auditResults.map((r, i) => ({ key: AUDITS[i][0], ...(r || {}) })),
  optimizations: optResults.map((r, i) => ({ key: OPT[i][0], ...(r || {}) })),
  checks: checksOut.map((r, i) => ({ key: ['checks', 'benchmark'][i], ...(r || {}) })),
  final: finalResults.map((r, i) => ({ key: FINAL[i][0], ...(r || {}) })),
}
