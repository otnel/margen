export const meta = {
  name: 'margen-features',
  description: 'Wave 4: tools hub, note/sketch/canvas tools, accessibility/perf/design/platform audits, tests for new modules',
  phases: [{ title: 'Features' }],
}

const RULES = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md and ../goal.txt first.
Minimal editorial design, Spanish UI (tú), no new deps unless explicitly allowed. STRICT file ownership — other agents edit OTHER files CONCURRENTLY. Never run repo-wide formatters.
Read the LATEST files first (screens were just split into modules under features/*/screen/, components has DialogProvider/useDialog, ModalSurface, ActionMenu, IconButton variant canvas, Sheet; domain has noteStats/buildTagIndex/extractBacklinks/findDuplicates/outlineFromBody/templates; tokens has new roles).
Keep existing exports/signatures backward compatible (additive only) unless explicitly allowed. Run npm run typecheck (ignore errors ONLY in files you do not own) + relevant bun tests. Return structured report.`

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    newFiles: { type: 'array', items: { type: 'string' } },
    apiChanges: { type: 'array', items: { type: 'string' } },
    fixes: { type: 'array', items: { type: 'string' } },
    testsRun: { type: 'string' },
    risks: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'filesChanged', 'newFiles', 'apiChanges', 'fixes', 'testsRun', 'risks'],
}

const TASKS = [
  {
    key: 'tools-hub',
    prompt: RULES + `

TASK: Create a minimal, high-utility "Herramientas" feature module (pure presentation + sheet) for workspace-wide tools. OWN ONLY: NEW files under src/features/tools/ and NEW tests tests/unit/tools-*.test.ts. Do NOT edit screens or other modules (wiring happens next wave).
Read src/domain/knowledge.ts (noteStats, buildTagIndex, extractBacklinks, findDuplicates, outlineFromBody), src/domain/templates.ts (NOTE_TEMPLATES), src/domain/types.ts, src/components/Sheet.tsx, buttons.tsx, Icon.tsx, tokens.ts, DESIGN.md.
Deliver:
1. src/features/tools/toolsPresentation.ts (pure, tested): types + builders for the tools hub:
   - WorkspaceToolsSummary from notes + edges: noteCount, edgeCount, wordCount, characterCount, readingMinutes, tagCount, notesWithMedia? (derive from NoteWithPlacement fields available), largestNotes (top 3 by words), mostConnectedNotes (top 3 by edge count).
   - Tag entries from buildTagIndex (top N with counts).
   - Duplicate entries from findDuplicates (formatted with titles).
   - Template entries from NOTE_TEMPLATES mapped to icon names (IconName-safe with fallback).
   - Helper to format counts/numbers in Spanish (es-ES Intl.NumberFormat fallback safe for RN/Hermes; simple manual grouping if Intl unavailable) and pluralization (nota/notas, palabra/palabras, conexión/conexiones).
2. src/features/tools/ToolsSheet.tsx: a Sheet-based hub (title "Herramientas") with sections (scrollable, minimal editorial):
   - "Resumen" compact stat grid (notas, conexiones, palabras, etiquetas) + reading time.
   - "Etiquetas": horizontal/wrapped chips with label + count; tapping calls props.onOpenTag(tagLabel) (e.g. '#viaje'). If no tags, quiet hint.
   - "Plantillas": list of templates with label + description; tapping calls props.onNewNoteWithTemplate(templateId).
   - "Duplicados": candidate duplicate pairs ("¿Son la misma idea?") with button to open/locate each note via props.onOpenNote(noteId) / props.onLocateNote(noteId); collapse after 5 with "Mostrar más".
   - "Más conectadas": top notes list.
   - All rows accessible (labels, 44/48 targets), no Alerts, use existing tokens, no new deps.
   Props interface (exported ToolsSheetProps): { visible; onClose; notes: NoteWithPlacement[]; edges: Edge[]; onOpenTag: (label: string) => void; onNewNoteWithTemplate: (templateId: string) => void; onOpenNote: (noteId: string) => void; onLocateNote: (noteId: string) => void; }.
3. Tests for toolsPresentation (summary math, sorting, empty workspace, pluralization, top-N limits, duplicate formatting, big numbers formatting).
Typecheck. Report exact props/API so next wave can wire it into canvas.`,
  },
  {
    key: 'note-tools',
    prompt: RULES + `

TASK: Add quiet high-utility tools to the note editor. OWN ONLY: src/app/nota/[id].tsx and src/features/editor/screen/* (NoteMenuSheet.tsx, useNoteEditorHandlers.ts, useNoteDocument.ts, useEditorUiState.ts, etc.) plus optionally NEW files under src/features/editor/screen/ (e.g. NoteInfoSheet.tsx). Do NOT edit src/features/editor/* top-level files, domain, components, canvas or sketch.
Read the recent split modules fully (all files in src/features/editor/screen/), domain/knowledge.ts noteStats + outlineFromBody + extractBacklinks, domain/templates.ts NOTE_TEMPLATES + insertTemplate, components/Sheet, Dialog, Toast, Icon, domain/documentOperations/history.
Deliver (all via custom Sheet/menus, no Alerts, accessible, Spanish):
1. PLANTILLAS: Add "Plantillas…" row in NoteMenuSheet (when not preview). New sheet listing NOTE_TEMPLATES (label + description, icon), selecting inserts via insertTemplate(body, selection, id) at current cursor/selection (fallback end), applies as ONE undoable document edit, closes sheets, restores focus/cursor to returned selection. Works for empty note and mid-text.
2. ESTADÍSTICAS DE LA NOTA: Add "Estadísticas" row. New sheet NoteInfoSheet showing noteStats(body): palabras, caracteres, tiempo de lectura, tokens estimados, y enlaces internos/etiquetas count (noteLinks). Also backlinks: load workspace graph once (loadWorkspaceGraph(workspaceId) or lightweight notes) and show extractBacklinks titles linking to this note; rows tappable to open note (router.push with origen nota, same as openLink). Handle loading/error inline quietly.
3. ESQUEMA: Add "Esquema de la nota" row when outlineFromBody(body) has headings; show list of headings with level indentation in a Sheet. Tapping a heading is optional (if easy, close sheet); display is enough.
4. COPIAR: Add "Copiar Markdown" (expo-clipboard setStringAsync(body)) and "Insertar fecha de hoy" (insert localized es date like '16 dic 2026' or ISO? Use Spanish short date via Intl.DateTimeFormat('es', { day:'numeric', month:'long', year:'numeric' }) with fallback; insert at cursor as one undoable edit via existing applyDocumentEdit/onEdit pipeline).
5. DUPLICAR NOTA (optional if clean): Add "Duplicar nota" row that saves a copy with fresh id + same body/placement offset nearby via repository saveNote and navigates to it; if risky/invasive skip and note in report.
6. Keep existing rows/behavior intact; ordering should stay calm/minimal (group tools logically, not a wall of 20 rows — use sub-sheets for Plantillas/Estadísticas/Esquema).
7. use EditorSheetName union extended with new sheet names cleanly. All async errors inline or toast; never lose text.
Typecheck + tests. Report new files/API/sheet names.`,
  },
  {
    key: 'sketch-tools',
    prompt: RULES + `

TASK: Integrate advanced sketch instruments (measure, protractor, grid/snap) into the sketch editor. OWN ONLY: src/features/sketch/screen/* and src/features/sketch/sketchTools.ts, sketchPresentation.ts, SketchToolStrip.tsx. Do NOT edit boceto route (thin re-export), domain/*, other features, components.
Read all src/features/sketch/screen/* files + src/features/sketch/sketchTools.ts (measureBetween, measureSegment, measureAngle, formatMeasurement, formatAngle, gridLines, snapDrawingPoint), sketchPresentation.ts (sketchInstrumentMeta aux tools), geometry.ts helpers (snapPointToGrid etc.), domain/sketch.ts (sketchSnapTargets).
Deliver:
1. Add an optional grid + snap toggle in sketch tools (grid rendered subtly on canvas when enabled; snapping applied to pen/geometry creation using snapDrawingPoint against sketchSnapTargets + grid step DEFAULT_GRID_SIZE when enabled; tolerance in screen units converted to doc units). Default OFF for minimalism; state in tools bar popover/panel, accessible label + selected state. Do not alter existing strokes/elements when switching.
2. Add "Medir" (measure) tool: drag/select two points or tap an element; show live distance readout (document units 'u') using measureBetween; commits nothing to doc (transient guide) or adds a transient measurement overlay that clears on tool change/back. Accessible textual readout.
3. Add "Transportador" (protractor) tool: pick vertex + two rays (drag or taps); show angle readout using measureAngle; transient overlay; optional numeric input in precision panel for angle? Keep practical: visual live readout + ability to insert an arc element at vertex with that radius/angles via existing createArc when user confirms "Añadir arco". Avoid accidental ink.
4. Update SketchToolsBar / precision panel so instrument row includes measure + protractor + grid (compact icons from Icon set: 'measure', 'protractor', 'grid'), respecting 44/48 targets, horizontal scrolling, no permanent extra clutter (secondary row or panel section is fine).
5. Haptics on tool selection/commit; reduce-motion safe.
6. Keep existing pen/eraser/select/ruler/compass/pan behaviors and undo/persistence intact. Tests for any pure helpers added (can update sketchTools tests).
Typecheck + sketch tests. Report tool states/behavior.`,
  },
  {
    key: 'canvas-ui-thread',
    prompt: RULES + `

TASK: Canvas follow-up: finish UI-thread connect preview + drag/render perf integration, fix token/size leftovers. OWN ONLY: src/features/canvas/screen/* (CanvasScreen.tsx, CanvasStage.tsx, CanvasOverlaysHost.tsx, useCanvasConnections.ts, useCanvasGestures.ts, useCanvasScene.ts, useCanvasCamera.ts, etc.) and src/features/canvas/EdgesLayer.tsx, NoteNode.tsx, CanvasOverlays.tsx, RelationPopover.tsx. Do NOT edit domain, components, tokens, other features, or app routes.
Read these files fully (recently refactored). Note foundation added: ConnectionHandle optional previewX/previewY shared values; EdgesLayer optional previewX/previewY/previewSourceId for UI-thread AnimatedConnectPreview; NoteNode local drag values; spatial selectRoutes/boundRouteList/RouteCache.
Deliver:
1. Connect drag preview on UI thread: use shared values previewX/previewY (world coords) written in ConnectionHandle worklet, pass to EdgesLayer as previewSourceId + previewX/Y when dragging; avoid runOnJS setConnectDrag per frame for rendering (keep final target detection on end, or coarse). Remove per-frame parent re-renders. Ensure connect-to-target hit test still works on release/tap fallback, haptics fire on start/end, and cancellation via back works. Keep accessibility.
2. While dragging a note: confirm NoteNode local transform + EdgesLayer live reroute behavior works without per-node worklets. If EdgesLayer needs drag world position use global dragX/dragY as designed. Verify drag end commits placement and resets.
3. Adopt UI-thread arrowheads/zoom-dependent sizing if not already; avoid JS recompute on pan/zoom buckets where possible; verify route cache revision key invalidates properly on note moves.
4. Fix remaining audit/token items in owned files: CanvasOverlays PopoverRow disabled opacity -> disabledText/disabledIcon tokens; ensure popover min heights 44/48; hint action min height 44/48; check focus/accessible labels; ensure selected/active states visible; remove any dead code/unused imports.
5. Update/extend canvas unit tests only if pure helpers changed (tests/unit/spatial-canvas.test.ts, canvas-performance.test.ts). Run typecheck + canvas tests.
Report what changed and any behavior notes.`,
  },
  {
    key: 'a11y-audit',
    prompt: RULES + `

TASK: Accessibility audit (READ-ONLY code) + report. OWN ONLY: docs/ACCESSIBILITY_AUDIT.md (new). Do NOT edit code.
Read DESIGN.md Accessibility section, AGENTS.md, docs/DESIGN_QUALITY_GATES.md, and audit the current code: src/app/*, src/features/*/screen/*, src/features/**/*.tsx (sheets, editor, sketch, canvas), src/components/*, tokens.
Check systematically against WCAG 2.2 / HIG / Android a11y goals:
- Every interactive control: role, label, hint, state (selected/disabled/checked/expanded), accessible actions, touch target >=44pt iOS / 48dp Android, hitSlop not sole target; focus visible / order / restoration.
- Canvas: NoteNode accessible labels/actions, connector alternatives (outline/connections), hardware back/Escape, modal semantics, live regions for save/toasts/suggestions, reduced motion handling.
- Editor: TextInput labels/hints, task toggle, media blocks, WritingBar item announcements, toolbar states, image viewer modal.
- Sketch: tool strip labels/states, precision panel numeric fields alternative to gestures, canvas semantics/descriptions, alerts via custom dialogs.
- Dialogs/sheets: accessibilityViewIsModal, onAccessibilityEscape, focus management, backdrop semantics, title role.
- Color contrast: disabled tokens, placeholder, borders, selected states; check dark mode.
- Dynamic Type: fixed heights, font scaling, allowFontScaling misuse, truncation; text at 200%.
- Localization/Spanish copy clarity; no color-only signals.
Report findings ranked by severity with exact file:line and concrete fix, plus "what to verify on device with VoiceOver/TalkBack". Keep concise (<= 150 lines). No code edits.`,
  },
  {
    key: 'perf-audit',
    prompt: RULES + `

TASK: Performance audit (READ-ONLY code) + report. OWN ONLY: docs/PERFORMANCE_AUDIT.md (new). Do NOT edit src; you MAY run benchmarks/tests.
Read DESIGN.md performance/scalability sections, docs/BENCHMARKS.md, and audit current code after refactors: src/features/canvas/screen/*, src/features/canvas/*.ts(x), src/features/editor/screen/*, src/features/editor/*.ts(x), src/features/sketch/screen/*, src/features/sketch/*.tsx, src/features/search/*, src/features/outline/*, src/features/export/*, src/infrastructure/db/*, src/app/_layout.tsx.
Look for: work on JS thread per frame/keystroke/gesture (runOnJS loops, per-render heavy derivations, unmemoized context values causing whole-tree rerenders, inline callbacks breaking memo), unbounded lists/arrays, SQLite queries on hot paths, re-created gestures/Animated styles, cache invalidation/correctness, memory leaks (timers/listeners), effect cleanup, save worker races. Verify with reasoning + cite file:line. Optionally run bun run tests/benchmarks/spatial.ts (report results) and unit tests.
Deliver a concise report (<=150 lines) with findings ranked by impact, exact file:line, why it matters, concrete fix, and estimated risk/effort. Mark what still needs device profiling (frame time, memory). No code edits.`,
  },
  {
    key: 'design-review',
    prompt: RULES + `

TASK: Design/UX audit against DESIGN.md + goal.txt (READ-ONLY code) + report. OWN ONLY: docs/DESIGN_REVIEW.md (new). Do NOT edit code.
Read DESIGN.md + goal.txt + tokens.ts + components/* + all current screen files (src/features/canvas/screen/*, editor/screen/*, sketch/screen/*, search, outline, export, workspaces, graph, tools if present) and docs/ARCHITECTURE.md.
Evaluate:
- "Maximum clarity. Minimum interface.": hierarchy, whitespace, typography scale/roles, monochrome + restrained accent, hairlines, no decorative clutter/shadows/gradients; do notes feel like paper? Does editor feel like a blank page?
- Content dominates controls; progressive disclosure; calm default states; custom menus/overlays coherent across canvas/editor/sketch; pressed/selected/disabled states; motion discipline; Spanish copy tone (short, no slogans, no anthropomorphism).
- Specific concrete polish recommendations for next wave: token misuse, inconsistent spacing/radii, inline styles/hardcoded sizes, awkward control density, duplicate patterns that should be shared components (e.g. chip, row, section header, stat tile), visual bugs likely on small screens/safe areas/tablets/dark mode.
- Compare against "incredible minimalistic design": name 10 highest-leverage design improvements with file:line and concrete before -> after proposals.
Concise report <= 150 lines. No code edits.`,
  },
  {
    key: 'platform-audit',
    prompt: RULES + `

TASK: iOS/Android platform audit of the refactored app (READ-ONLY) + report. OWN ONLY: docs/PLATFORM_AUDIT.md (new). Do NOT edit code.
Read docs/PLATFORM_NOTES.md, app.json, _layout.tsx, all screen modules (features/canvas/screen, editor/screen, sketch/screen), components/ModalSurface, Sheet, buttons, hooks/useHardwareBack, src/design/haptics, platform branches in domain/features.
Check concretely:
- iOS: safe areas all edges, keyboard insets/behavior (keyboardWillShow etc.), native swipe back + usePreventRemove flow, 44pt targets, Dynamic Type (fixed heights, allowFontScaling), haptics, status bar on image viewer, modal presentation/backdrop, share sheet, iPad max widths/rotation.
- Android: hardware back priority on all screens (canvas, editor, sketch, modals, dialogs, popovers), predictive back, 48dp targets, ripple/press feedback, keyboard resize/insets, edge-to-edge content insets, permissions, back from dialogs/sheets, status bar, font family fallbacks.
- Expo SDK 58: any deprecated API usage, missing config, plugin alignment, RN Modal + nested Modals issue (DialogProvider over Sheet), performance of Animated/Reanimated usage per platform.
Report findings ranked severity with exact file:line + concrete fix; list what requires device verification. Concise <=150 lines. No code edits.`,
  },
  {
    key: 'tests-new-modules',
    prompt: RULES + `

TASK: Add tests for the pure modules extracted in the vertical refactor (no src edits). OWN ONLY: NEW files tests/unit/extra-refactor-*.test.ts. Do NOT edit src or other tests.
Read and test:
- src/features/editor/editorFlow.ts, anchorRecovery.ts, markdownCache.ts (if pure/testable without RN imports — if a module imports react-native, test only exported pure functions that can be imported in bun; if import fails due to RN, note it and skip without editing src).
- src/features/sketch/screen/sketchViewport.ts, sketchExport.ts, liveInk.ts, sketchScreenTypes.ts pure helpers (fmt/parseNum/elementToForm etc.).
- src/features/canvas/screen/constants.ts, types.ts (type-only skip), plus any pure helpers in new canvas/sketch modules.
- src/infrastructure/db/repositories/internal.ts mappers if not fully covered by db-repository-helpers.test.ts.
Write thorough bun:test regression tests for edge cases (anchor recovery with repeated text/emoji/empty, markdown cache LRU bounds/invalidations if accessible, sketch viewport fit/zoom math, live ink incremental path equivalence to buildStrokePath, export bounds/viewBox, parse numbers/angles).
Run your new tests + full unit suite. Do NOT fix source; report real bugs in risks with repro. Report counts.`,
  },
]

phase('Features')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'wave4:' + t.key, phase: 'Features', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
