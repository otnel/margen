export const meta = {
  name: 'margen-fixes',
  description: 'Wave 5: platform/a11y/perf/design fixes from audits + tools hub wiring',
  phases: [{ title: 'Fixes' }],
}

const RULES = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, ../goal.txt and the relevant audit docs in docs/ (ACCESSIBILITY_AUDIT.md, PERFORMANCE_AUDIT.md, DESIGN_REVIEW.md, PLATFORM_AUDIT.md) first.
Minimal editorial design, Spanish UI (tú), no new dependencies. STRICT file ownership — other agents edit OTHER files CONCURRENTLY. Never run repo-wide formatters.
Current state: typecheck/lint clean; 626 tests (1 expected fixed). New shared pieces available: src/hooks/useAnnounce.ts (useAnnounce/useAnnounceChange), components DialogProvider/useDialog/ConfirmDialog/ModalSurface/Sheet/ActionMenu/Checkbox... (read components before use), domain noteStats/buildTagIndex/extractBacklinks/findDuplicates/outlineFromBody/templates, features/tools/ToolsSheet.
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
    key: 'platform-dialog',
    prompt: RULES + `

TASK: Platform + a11y fixes in the component kit, plus shared control primitives. OWN ONLY: src/components/ModalSurface.tsx, Sheet.tsx, CenteredModal.tsx, Dialog.tsx, ConfirmDialog.tsx, ModalHeader.tsx, Toast.tsx, buttons.tsx, interaction.ts, TextField.tsx, Icon.tsx, and NEW files under src/components/ (Checkbox.tsx, RadioRow.tsx, ChoiceChip.tsx, SectionLabel.tsx, StatTile.tsx, FloatingPanel.tsx, BusyOverlay.tsx or similarly named). Do NOT edit hooks/useAnnounce.ts, screens, features, tokens.
Read docs/PLATFORM_AUDIT.md findings 1, 5, 6, 7, 11, 19 and docs/ACCESSIBILITY_AUDIT.md findings 4, 6, 8, 15 plus docs/DESIGN_REVIEW.md items 4-5.
Deliver:
1. NESTED MODAL DIALOG FIX (HIGH): DialogProvider's ConfirmDialog currently renders as a root RN Modal while a Sheet/Modal is open → iOS rejects second modal presentation. Fix architecture so dialogs opened while a ModalSurface is mounted render INSIDE that active ModalSurface overlay (not a nested native Modal), with root fallback when no surface is open. Suggested: a module-level overlay host registry or a DialogHostSlot rendered by ModalSurface; break import cycles (e.g. presentational ModalChrome or an inline dialog renderer). Keep useDialog().confirm/notice API identical and ConfirmDialog exported. Verify confirm-from-sheet flows still work (WorkspaceSheet delete, OutlineSheet/ConnectionsSheet remove edge, NoteMenuSheet delete, retained-media purge) at least structurally.
2. ModalSurface: add navigationBarTranslucent + supportedOrientations all orientations to RN Modal; render <StatusBar style="light" /> while modal visible (expo-status-bar) so icons stay legible over scrim; accessibilityLabel/title association on dialog role (accept optional accessibilityLabel prop, default from header/title if easy); initial accessibility focus on open + restore/announce on close if feasible; add discrete Android elevation in dark or use controlBorder as boundary per audit; ensure sheetRoot respects insets.top; respect reduceMotion everywhere; keep onHidden semantics.
3. Toast: when options.actionLabel present default duration >= 10000ms; respect useReducedMotion (skip/shorten animation); keep pause-on-press and existing API; add optional offset option if trivial (don't break callers).
4. interaction.ts: provide native-visible focus indicator too (not only web) — e.g. focused border/ring usable on iOS/Android web; keep useFocusRing/focusRingStyle API compatible.
5. buttons.tsx: ensure IconButton pressed feedback is not swallowed by caller style backgroundColor (apply pressed bg after style, or use overlay); variant canvas already exists; keep API; make RowAction support optional hideDivider already there; ensure 44/48.
6. ADD SHARED PRIMITIVES (new components, exported, accessible, tokens only, 44/48 targets):
   - Checkbox (checked, onToggle, label, disabled; 22x22 box radius 6 inside 44/48 hit target; check icon).
   - RadioRow (selected, label, description?, onPress, disabled; radio dot + optional trailing).
   - ChoiceChip (label, selected, onPress, disabled; min 44/48, selected state has icon/check or border — non color-only).
   - SectionLabel (uppercase small label token style optional).
   - StatTile (label, value, hint?; editorial stat tile).
   - FloatingPanel (canvas floating card wrapper: theme surface, controlBorder hairline, radius, padding, maxWidth 520, optional horizontal inset handling via props insetsLeft/insetsRight or built-in safe-area hook).
   - BusyOverlay (busyLabel text, accessible progressbar/dialog semantics, no-hide descendants behind, tokens).
   Document exported props in report so next wave can adopt them.
7. Do not break typecheck; run component-related tests (design-contrast, recovery-shell). Report exact new component APIs.`,
  },
  {
    key: 'editor-platform',
    prompt: RULES + `

TASK: Editor screen platform/a11y fixes (no top-level editor components). OWN ONLY: src/app/nota/[id].tsx and src/features/editor/screen/* (useNoteDocument, useNoteEditorHandlers, useNoteMedia, useEditorKeyboard, useEditorUiState, EditorHeader, EditorBanners, EditorLoading, NoteEditorBody, EditorFooterBar? NO — EditorFooterBar is owned by editor-writer; skip it; NoteMenuSheet, NoteInfoSheet, NoteOutlineSheet, ImageViewer, noteTools, useWritingTrigger).
Read docs/PLATFORM_AUDIT.md findings 2,3,8,10,12,13 and docs/ACCESSIBILITY_AUDIT.md findings 1,5,9,14,20 and docs/DESIGN_REVIEW.md items 2,10 plus latest screen modules.
Deliver:
1. usePreventRemove: only prevent when there is pending work (body !== saved, unpublished media, saving/worker active, dirty flag). Clean note must let native iOS swipe-back work interactively. Keep save flush before leaving when dirty and keep retry banner on failure. Update comments.
2. Android hardware back priority in editor: when no sheet open, close format palette -> writing trigger/suggestions -> selected media -> preview/source mode? -> otherwise allow leave. Implement via useHardwareBack in the screen or hook; ensure hook focus-aware. Do not break iOS.
3. EditorHeader 320dp overflow: remove fixed 88px status slot width; use flexible/compact status (icon/dot + short label or absolute positioning) so title/actions never overflow at 320dp/200%; keep save status announced (useAnnounceChange on label, plus live region); keep undo/redo accessible; unify copy to «No se guardó»/«Guardando…»/«Guardado» consistent with audit; consider hiding redo/undo labels? just fix layout.
4. EditorLoading: safe-area insets + ScrollView, progressbar role + label «Abriendo nota»; error state uses Button primary with retry/back.
5. Busy overlay: give accessibilityRole progressbar + accessibilityViewIsModal and hide background descendants (importantForAccessibility no-hide-descendants / accessibilityElementsHidden) or use BusyOverlay component if it exists (check components/BusyOverlay.tsx — another agent may create it concurrently; don't depend on it). Announce busy label.
6. ImageViewer: add navigationBarTranslucent + supportedOrientations; accessibilityRole dialog + label from attachment name/altText; header role; image accessibilityLabel = altText/description or 'Imagen'; keep StatusBar light; close backdrop accessible.
7. NativeMediaBlock (this file lives in features/editor/NativeMediaBlock.tsx — NOT owned here; skip). Instead fix in screen-level? skip media block.
8. useNoteEditorHandlers/useNoteMedia: await sheet-close before launching native picker/navigation where feasible (e.g. set a pending action and trigger after sheet closes, or defer with InteractionManager/setTimeout 220ms on iOS) — implement a small robust helper; avoid launching ImagePicker/DocumentPicker while Modal is still dismissing. Also remove haptic warning() on destructive confirms (audit platform #9: no vibration on destructive) — remove warning calls in your owned files.
9. Notifications: use useAnnounceChange for save state/errors and action errors in owned files.
10. Keep tests passing. Typecheck. Report.`,
  },
  {
    key: 'editor-writer',
    prompt: RULES + `

TASK: Writing performance + a11y in editor components and anchor recovery bugs. OWN ONLY: src/features/editor/WritingBar.tsx, EditorFooterBar.tsx, InlineMarkdownEditor.tsx, MarkdownPreview.tsx, EditorToolbar.tsx, commands.ts, anchorRecovery.ts, editorFlow.ts, markdownCache.ts, spanStyle.ts, documentPresentation.ts, plus tests/unit for these (writing.test.ts, editor-anchors.test.ts, extra-refactor-editor-pure.test.ts). Do NOT edit editor/screen/* or domain/*.
Read docs/PERFORMANCE_AUDIT.md findings 2,3,11; docs/ACCESSIBILITY_AUDIT.md findings 10,11,18,20; tests/unit/extra-refactor-editor-pure.test.ts (two real anchorRecovery bugs described).
Deliver:
1. WritingBar + EditorFooterBar perf: remove query from WritingBar key in EditorFooterBar so typing after @/# does not remount; debounce candidate scan ~180ms inside WritingBar effect with cancellation (active flag) and reset when trigger changes; avoid scanning when submenu not needing notes; use React.memo for OptionRow (already?) and keep results stable; do NOT call repository new APIs unless existing (listWritingCandidates exists; keep). Use latest commands filtering locally.
2. WritingBar a11y: role/accessibilityLabel on options scroll, announce results count via useAnnounceChange («N sugerencias», «Sin coincidencias»), emoji names in Spanish (map emoji -> name for screen reader label), allow 2 lines / avoid truncation at large text (numberOfLines=2 or remove maxWidth truncation), targets 44/48.
3. EditorFooterBar: memoize moveMediaBlock results per selected media/body (useMemo) instead of calling twice per render; fix key; adopt bottomInset; keep API.
4. InlineMarkdownEditor perf: memoize FlowTextBlock with custom comparator ignoring absolute start/end (pass current offsets via ref or include only when active) so later blocks don't rerender when earlier text grows; keep active editing correct. Inactive blocks: replace raw Markdown accessibilityLabel with rendered/plain text (stripMarkdownInline/stripMediaTokens or equivalent), set container accessible={false} for inactive blocks so nested links/tasks stay reachable, add block index label to active input («Bloque editable de la nota» + position); keep pendingParagraph/undo/selection/IME semantics. autoCorrect: enable in prose, disable only in code fences/blocks (inspect activeText). Unify selectionColor accent in MarkdownPreview.
5. MarkdownPreview: React.memo; memoized parse via markdownCache; task checkbox add pressed state/ripple and 44/48 visual hitSlop; unify monospace font family via helper: add monoFontFamily(platform) in documentPresentation.ts (iOS 'Menlo', android 'monospace', others monospace) and use in MarkdownPreview + spanStyle; keep exports.
6. commands.ts writingTrigger: avoid slicing/scanning whole document per keystroke for @/# triggers — limit to current line window (e.g. last 2000 chars or current line) while preserving correctness for code fences (check fence state using a lightweight line scan from start? If you scan entire prefix still O(n); at minimum limit regex to last line window and for code detection use scanDocumentLines only when a trigger candidate exists (already), and bound slice to line start; add tests). Also ensure summarize stays correct.
7. anchorRecovery.ts real bugs from tests: (a) inserting content at anchored block boundary must mark recovered / return only editable block (not swallow inserted text/media), (b) editableTextRanges must exclude media tokens adjacent to text on the same paragraph without blank line. Fix carefully preserving existing tests; update/add regression tests for repros in extra-refactor-editor-pure.test.ts or editor-anchors.test.ts.
8. Run typecheck + tests. Report.`,
  },
  {
    key: 'sketch-platform',
    prompt: RULES + `

TASK: Sketch screen platform/perf/correctness fixes. OWN ONLY: src/features/sketch/screen/useSketchBackGuard.ts, useSketchDocument.ts, useSketchExport.ts, useSketchInstruments.ts, useSketchViewport.ts, useSketchGestures.ts, SketchEditorScreen.tsx, SketchHeader.tsx, sketchScreenTypes.ts, sketchExport.ts, liveInk.ts, sketchViewport.ts, sketchTools.ts. Do NOT edit SketchStage.tsx, SketchElementPanel.tsx, SketchPrecisionPanel.tsx, SketchToolsBar.tsx (another agent owns those).
Read docs/PLATFORM_AUDIT.md findings 2,3,4,12,14,19; docs/PERFORMANCE_AUDIT.md findings 10,11; docs/ACCESSIBILITY_AUDIT.md 18; tests/unit/extra-refactor-sketch-*.test.ts.
Deliver:
1. useSketchBackGuard/usePreventRemove: only prevent when dirty/unsaved or export/save in flight; clean sketch gets native swipe-back. Keep flush-on-back and discard confirmation via useDialog. Android hardware back priority: close precision/open panel -> exit active guide/preview -> if tool not pen? maybe switch to pen or exit; then allow leave — implement via useHardwareBack with priority; don't swallow when nothing open.
2. parseNum: reject hex/binary/octal/exponent prefixes (e.g. /^[+-]?(\\d+(\\.\\d+)?|\\.\\d+)$/ after trim; allow comma decimal? existing behavior maybe; keep tests passing & update tests for 0x10 rejection).
3. useSketchExport: add timeout guard so exporting can't hang if onPreviewReady never fires; always reset exported state in finally; announce success/error/cancel via useAnnounce; ensure PNG capture waits layout readiness robustly.
4. Sketch persistence: debounce writes ~350ms retaining latest desired doc and serialized queue; flush on back/unmount; never lose strokes; save errors don't lock drawing.
5. SketchEditorScreen: keyboard avoidance under Android edge-to-edge (test logic; use KAV padding on iOS/height on Android or ensure focused NumField stays visible via scroll) — choose defensible cross-platform config; hide export offscreen view from accessibility (accessibilityElementsHidden + importantForAccessibility no-hide-descendants + pointerEvents none); safe insets.
6. SketchHeader: copy/labels consistent (back label context), safe-area horizontal insets for error banner, busy state on export, announce save state via useAnnounceChange; remove haptic warning on destructive confirm if any (in owned files).
7. Perf: cache SVG path per stroke id in document/stage? Stage owned elsewhere; in useSketchDocument/gestures avoid full doc clone on eraser moves if feasible (batch); debounce persistence covers; pan/hand currently setState per event — leave if risky, note.
8. Typecheck + sketch tests. Report.`,
  },
  {
    key: 'sketch-a11y-ui',
    prompt: RULES + `

TASK: Sketch UI accessibility + tool bar density + panel polish. OWN ONLY: src/features/sketch/screen/SketchStage.tsx, SketchElementPanel.tsx, SketchPrecisionPanel.tsx, SketchToolsBar.tsx, SketchElementPanel? yes, and src/features/sketch/SketchToolStrip.tsx + sketchPresentation.ts (only if needed). Do NOT edit SketchEditorScreen.tsx, SketchHeader.tsx, useSketch*.ts, sketchTools.ts (owned by another agent).
Read docs/ACCESSIBILITY_AUDIT.md findings 2,18; docs/PLATFORM_AUDIT.md 12,17; docs/DESIGN_REVIEW.md items 7,9; latest sketch screen files.
Deliver:
1. Accessible geometry access: add a compact accessible list/navigator in SketchElementPanel (or a new collapsible "Elementos" section in precision panel) listing geometry elements with descriptive labels (e.g. «Segmento 1», «Círculo 2», «Arco 3») and buttons Anterior/Siguiente + Seleccionar/Duplicar/Eliminar; wire via existing callbacks/props passed from SketchEditorScreen (check what element panel receives; if callbacks missing, add optional props and note exact required wiring to SketchEditorScreen owner in report — but prefer using existing onSelect/onDelete/onDuplicate/applyElementChanges props; you may need small additive props; coordinate by keeping optional).
2. SketchStage: add accessibilityRole/label describing the sheet (e.g. «Lienzo del boceto, N trazos, M elementos»), selected element state description; accessible actions for clearing selection; ensure hidden export not announced; don't change gesture behavior drastically.
3. SketchToolsBar density: keep primary tools visible (pen, eraser, ruler, compass, select, hand) + fit/zoom; move measure/protractor/grid toggle into a compact «Más» secondary popover/panel (Sheet or anchored panel) with labels and selected/checked states. Remove persistent horizontal scroll indicator where possible; ensure 44/48 targets; add android_ripple/visible pressed state; non-color-only selected indicator (background + check/border); Dynamic Type safe min sizes.
4. Precise panels: SketchPrecisionPanel + SketchElementPanel share maxWidth layout.maxReadingColumn (720) centered; labels «Posición X»/«Posición Y» instead of just X/Y; typography tokens instead of 16/22 literals; useAnnounceChange for measurement/live readouts and errors; keep fields accessible with keyboardType numeric/decimal-pad; ensure ScrollView keyboardShouldPersistTaps.
5. Tool icons: use sketchInstrumentMeta labels/hints; ensure new tools labeled in Spanish.
6. Keep tests passing; typecheck. Report new props required from screen (if any).`,
  },
  {
    key: 'canvas-a11y',
    prompt: RULES + `

TASK: Canvas overlays/a11y + pure spatial perf fixes. OWN ONLY: src/features/canvas/screen/CanvasTopBar.tsx, CanvasOverlaysHost.tsx, useCanvasGestures.ts, useCanvasScene.ts, useCanvasCamera.ts, and src/features/canvas/CanvasOverlays.tsx, RelationPopover.tsx, layout.ts, popover.ts. Do NOT edit CanvasScreen.tsx, CanvasMenuSheet.tsx, CanvasSheets.tsx, useCanvasActions.ts, useCanvasConnections.ts, NoteContextMenu.tsx, CanvasStage.tsx, NoteNode.tsx, EdgesLayer.tsx.
Read docs/ACCESSIBILITY_AUDIT.md 3,7,12,14,16,19,20; docs/PLATFORM_AUDIT.md 12,17; docs/DESIGN_REVIEW.md 1,3,8,11; docs/PERFORMANCE_AUDIT.md 4,5,7,11; latest canvas files.
Deliver:
1. CanvasTopBar: use IconButton variant="canvas" (remove inline style killing pressed state), add android_ripple; workspace button pressed/ripple; maxWidth responsive.
2. CanvasOverlaysHost: apply left/right safe-area insets (insets.left/right) to floating suggestion card, move pad, selection bar, hint chip; make floating cards maxHeight + scrollable or avoid overflow at 200% text; use FloatingPanel component if available (check; additive) or inline tokens; add useAnnounceChange for suggestions («Sugerencia de IA: … N conexiones»), selection count, move pad position (accessibilityValue/live announce on each arrow press), busy overlay accessibilityRole progressbar + modal/no-hide background; loading overlay progressbar label.
3. AnchoredPopover: accessibilityViewIsModal (when modal), accessibilityLabel, focus/announce on open; disabled rows use disabledText/disabledIcon not opacity; 44/48 targets; keep onRequestClose. RelationPopover: width flexible (max 300, allow wrap 2 lines), copy «de X a Y» via label/accessibilityLabel instead of arrow-only, ensure touch targets 48/44 (already), no opacity disabled.
4. layout.ts findFreeSpot: add optional spatial index / rects parameter (additive) and early-exit checks (skip compose when X doesn't overlap); optimize loop. Update useCanvasGestures callers to pass spatial index. Keep existing signature compat (optional param last).
5. useCanvasGestures: batch node height measurements (handleNodeHeight) with rAF/microtask and threshold to avoid a setNotes per node layout; ensure selected/moving note still updated immediately. Keep correctness.
6. useCanvasScene: hitContextRef update in useLayoutEffect; reduce overview route work (obstacle set built once; filter visible groups/edges cheaply); avoid rebuilding routeRevision O(N) every render if cheap (or keep).
7. Use useAnnounce in owned files for discrete announcements. Remove haptic warning() on destructive removal in owned files if any (audit #9).
8. Typecheck + canvas tests. Report.`,
  },
  {
    key: 'canvas-tools-wiring',
    prompt: RULES + `

TASK: Wire ToolsSheet into canvas + canvas utilities + stats sheet. OWN ONLY: src/features/canvas/screen/CanvasScreen.tsx, CanvasSheets.tsx, CanvasMenuSheet.tsx, useCanvasActions.ts, useCanvasConnections.ts, NoteContextMenu.tsx, useCanvasState.ts, types.ts. Do NOT edit CanvasTopBar, CanvasOverlaysHost, CanvasStage, useCanvasGestures, useCanvasScene, useCanvasCamera, engine files, components, editor.
Read src/features/tools/ToolsSheet.tsx (props documented: visible, onClose, notes, edges, onOpenTag(label with #), onNewNoteWithTemplate(templateId), onOpenNote(id), onLocateNote(id)), CanvasScreen and helpers, CanvasSheets, SearchSheet props (initialTag), domain/templates.ts, repository saveNote/loadWorkspaceGraph, domain/knowledge.ts noteStats/noteLinks.
Deliver:
1. Add new sheet name 'tools' to SheetName; add "Herramientas" RowAction in CanvasMenuSheet (icon 'stats' or 'template'; description short e.g. «Etiquetas, plantillas, duplicados y resumen») wired to open ToolsSheet. Render ToolsSheet in CanvasSheets with notes/edges from session.
   - onOpenTag(label): close tools, open search sheet with initialTag = label. Add state for search initial tag (e.g. searchTag) in useCanvasState; pass initialTag to SearchSheet; clear on close. Verify SearchSheet displays tag results immediately.
   - onNewNoteWithTemplate(templateId): create a new note with template body (templateBody(id)) at findFreeSpot near viewport center via saveNote (newId('note'), workspaceId, placement) then refresh/update local state and open editor (router.push /nota/[id]? with workspaceId) — follow existing openNewNoteAt flow where possible; ensure canvas refreshes when returning (focus refresh exists) and no duplicate note creation (create once before navigating; consider draft/empty-note semantics: saved note so editor loads existing). If simpler, open editor with params nuevo=1 and pass template body? Note editor doesn't accept initial body param; so save first. Keep robust error handling via dialog notice/toast.
   - onOpenNote(id): call existing openNote.
   - onLocateNote(id): close Sheet, center camera on note (like locateFromOutline/locateSearchResult), set located highlight + toast with "Volver" undo if simple (reuse existing locate camera logic).
2. Replace showNoteStats dialog paragraph with a clean Sheet (in CanvasSheets or new file under canvas/screen/NoteStatsSheet.tsx — allowed new file) showing noteStats metrics as labeled rows/tiles (palabras, caracteres, lectura, tokens, conexiones, etiquetas) + title, accessible, tokens; opened via state (statsNoteId) instead of dialog.
3. CanvasMenuSheet cleanup: reduce duplicate zoom descriptions (show zoom % once), keep rows calm; ensure "Herramientas" near top after Buscar; keep existing testIDs.
4. Ensure CanvasSheets renders all sheets without nested Modal conflict: DialogProvider now fixes confirm-inside-modal; sheet switching uses single `sheet` state as before (only one sheet visible at a time).
5. Remove any remaining haptic warning on destructive confirms in owned files (audit #9) — use haptics only on non-destructive/selection/impact feedback.
6. Fix NoteContextMenu sizes for new More items (height fit; popover measures content already but keep reasonable).
7. Typecheck + tests. Report new props/state/sheet names.`,
  },
  {
    key: 'export-perf-a11y',
    prompt: RULES + `

TASK: ExportSheet + pack/zip fixes (a11y/perf/tokens). OWN ONLY: src/features/export/ExportSheet.tsx, src/infrastructure/export/packService.ts, zipService.ts, src/domain/contextPack.ts, tests/unit/contextPack.test.ts (add tests). Do NOT edit components, other features, repository.
Read docs/ACCESSIBILITY_AUDIT.md 12,17,20; docs/DESIGN_REVIEW.md 3,8; docs/PERFORMANCE_AUDIT.md 6; docs/PLATFORM_AUDIT.md 7,8,18; latest files.
Deliver:
1. ExportSheet: replace all opacity:0.45 disabled styles on text/rows with disabledText/disabledIcon (+ subtle bg); add accessibilityRole="radiogroup" + label around scope selector; progress announcements phase-only (use useAnnounceChange on phase label, avoid announcing every %; keep polite live region on phase); narrow width (<360dp) stack action buttons vertically; precompute note summaries Map with useMemo once instead of deriveSummary in render/sort; incremental-ish stats (keep correct; avoid recomputing token estimate for every note on each toggle if cheap via memo Map<id, tokens>); ensure 44/48 targets; keep cancel/progress/result flow; remove toast call if rendered behind Modal — use inline success state (already) and avoid showToast while sheet open.
2. packService: replace O(N·A) loops with Maps/Sets when assembling notes/attachments/sketches; pass real UTI or omit UTI (use public.zip-archive for zip / net.daringfireball.markdown for md on iOS) or remove UTI param; keep abort/progress; ensure share flow.
3. contextPack/zipService: any perf improvements preserving limits; add tests for new pure helpers/UTI mapping if extracted.
4. Run typecheck + contextPack tests. Report.`,
  },
  {
    key: 'db-perf',
    prompt: RULES + `

TASK: SQLite hot paths performance. OWN ONLY: src/infrastructure/db/database.ts, schema.ts, src/infrastructure/db/repositories/*.ts (all), NEW db tests. Do NOT edit components/screens/other features/application.
Read docs/PERFORMANCE_AUDIT.md finding 9; latest database.ts and repositories/*; tests/helpers/db.ts + db tests.
Deliver (no behavior loss, schema changes incremental & idempotent, migrations safe):
1. Startup FTS/tag verification: avoid loading all FTS rows + all note bodies on every boot. Use cheap counts or a stored index marker/version in app_settings; verify only if mismatch/missing marker; keep background/bounded backfill (batched) and never block/corrupt. If schema needs a new version bump/backfill note it.
2. saveNote: reduce redundant work — avoid re-reading full row after write where possible; batch FTS/tag delete+insert in same transaction as now; keep atomic; check index usage.
3. getSketchRecord + other reads currently using runWrite should use read connection getDb (verify safety with WAL).
4. loadWorkspaceGraph/search attachment ROW_NUMBER subqueries: optimize to avoid scanning all workspace attachments per note/query — e.g. LEFT JOIN grouped aggregate subquery per workspace_id, or maintain/derive per-note summary; ensure workspace filters and indexes used (EXPLAIN reasoning). Keep output identical.
5. Add helper query for tag candidates from note_tags: export listTagCandidates(workspaceId: string, prefix: string, limit?: number): Promise<{ tag: string; count: number }[]> in repositories/search.ts re-exported from repository.ts (additive) — not wired yet (next wave may use it). Also ensure listWritingCandidates remains compatible (maybe add optional field limit?).
6. searchNotes tag path uses note_tags; verify prefix/case normalization works with schema data; fix if not.
7. Add pure/DB tests if helpers extracted; run typecheck + db tests + full suite if feasible.
Report changes and measured/expected gains.`,
  },
  {
    key: 'sheets-copy-a11y',
    prompt: RULES + `

TASK: Sheet consistency + a11y copy fixes in outline/graph/workspaces/search. OWN ONLY: src/features/outline/*, src/features/graph/*, src/features/workspaces/*, src/features/search/*. Do NOT edit components, canvas/editor/sketch screens, export, repository.
Read docs/ACCESSIBILITY_AUDIT.md 1,6,13,16,20; docs/DESIGN_REVIEW.md 3,4,20; latest files.
Deliver:
1. ConnectionsSheet: selected relation type must not rely on color only — add check icon or selected border/marker; copy «de X a Y» instead of arrow-only in text/labels; 44/48 targets; remove opacity disabled if any (use tokens); keep Alert-free custom dialog; use useAnnounceChange for count/error updates.
2. ConnectSheet: copy direction "de X a Y" if arrows used; ensure selected target visible beyond color; 44/48; announce connection result/errors via useAnnounce.
3. SearchSheet: use useAnnounceChange for result count and errors; allow 2 lines for titles/actions at large text where one-line truncation hurts; keep memo ResultRow.
4. OutlineSheet: numberOfLines adjustments for large text; announce count changes (useAnnounceChange); keep pagination/locate/custom dialog.
5. WorkspaceSheet: allow name wrapping (numberOfLines 2) and larger touch targets for edit/delete icons (min target); remove opacity disabled; announce switch/create errors via useAnnounce; keep props.
6. Remove any remaining haptic warning() on destructive confirmation or destructive actions in owned files (audit #9); keep selection haptics/confirm impacts non-destructive.
7. Typecheck + related tests. Report.`,
  },
]

phase('Fixes')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'wave5:' + t.key, phase: 'Fixes', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
