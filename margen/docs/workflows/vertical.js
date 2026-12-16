export const meta = {
  name: 'margen-vertical',
  description: 'Wave 3: screen refactors into modules, repository split, sheets/dialog adoption, components/tokens polish, tests',
  phases: [{ title: 'Vertical' }],
}

const RULES = `Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read DESIGN.md and goal.txt first.
Minimal editorial design, Spanish UI (tú), no new dependencies. Other agents edit OTHER files CONCURRENTLY — STRICT file ownership: only edit the files/dirs assigned to you; never run repo-wide formatters.
Keep all existing exported names/signatures backward compatible unless explicitly allowed. Read the LATEST files first: a foundation wave just added tokens, DialogProvider/useDialog/ConfirmDialog, updated Sheet/CenteredModal/Toast/buttons/Icon, haptics (src/design/haptics.ts), useHardwareBack (src/hooks/useHardwareBack.ts), ErrorBoundary, canvas/sketch engine APIs, and more. Use them where relevant (inspect the files before use).
Comments concise, only where they help. After editing: run npm run typecheck and the relevant bun tests (ignore typecheck errors ONLY in files you do not own). Return structured report.`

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
    key: 'canvas-screen',
    prompt: RULES + `

TASK: Refactor the canvas route (1655-line god file) into cohesive modules + fix its bugs. OWN ONLY: src/app/index.tsx and NEW files under src/features/canvas/screen/ (or src/features/canvas/session/) that you create. Do NOT edit existing files in src/features/canvas/ (engine files were just improved), components, domain, db, or other screens.
Read src/app/index.tsx fully, and the latest canvas engine exports (spatial.ts, layout.ts, CanvasOverlays.tsx, NoteNode.tsx, composition.ts, EdgesLayer.tsx), components/Dialog.tsx, hooks/useHardwareBack.ts, design/haptics.ts, components/Outlet/Sheet APIs.
Deliver:
1. SPLIT: src/app/index.tsx must become a thin route (roughly < 120 lines) that composes extracted modules. Suggested taxonomy:
   - src/features/canvas/screen/CanvasTopBar.tsx (workspace button, search, menu buttons)
   - src/features/canvas/screen/CanvasOverlaysHost.tsx (empty hint, loading/error, move pad, selection bar, suggestion card, busy, hint chip)
   - src/features/canvas/screen/NoteContextMenu.tsx (main + more popover content)
   - src/features/canvas/screen/CanvasMenuSheet.tsx (Acciones del lienzo rows)
   - src/features/canvas/screen/useCanvasSession.ts (workspaces/load/refresh/reset + seq race fix)
   - src/features/canvas/screen/useCanvasCamera.ts (shared values, applyCamera, persist, fit, zoom)
   - src/features/canvas/screen/useCanvasGestures.ts (pan/pinch/blank tap/long press/drag handling)
   - src/features/canvas/screen/useCanvasConnections.ts (connect mode/drag/finalize/relation popover + suggestion flow)
   Use clear dependency direction: hook -> hook -> component. Keep pure helpers in domain/features existing modules; do not re-export from route.
2. FIX workspace race + stale state: replace boolean loadingWorkspaceRef with monotonically increasing loadSeqRef (newest request wins; older awaits bail). Add resetCanvasSession() clearing ALL transient canvas state (selection, moving, connectMode/Drag, relationPopover, focusedEdgeId, connectState, connectionsNoteId, exportConfig, suggestionFlow, noteMenu, locatedNoteId, sheet etc.) called at start of loadWorkspace and on unmount. loadWorkspace should return success/error result (throw or result object) so WorkspaceSheet/handleImport can surface failure; do not report success when load failed. Add graphRevisionRef/seq to discard stale refreshGraph results (merge-preserve local placements or drop stale). Fix connect-mode deadlock after workspace switch.
3. CUSTOM DIALOGS: replace every Alert.alert in index.tsx with useDialog().confirm / notice (destructive styling for delete note / remove relation). For async failures show persistent inline error (toast or action banner) with retry where sensible. Ensure DialogProvider exists in app shell later — assume useDialog is safe.
4. HARDWARE BACK: use useHardwareBack from src/hooks/useHardwareBack.ts with priority order: busyLabel -> noteMenu -> relationPopover -> connectMode/connectDrag -> suggestionFlow -> movingNoteId -> selectionMode/selectedIds -> focusedEdgeId -> false (allow exit). Web Escape key similarly if simple.
5. HAPTICS: call haptics helpers from src/design/haptics.ts at sensible discrete moments ONLY (long-press menu open -> impactMedium, drag start/end -> impactLight, connection saved -> success, selection toggle -> selection, destructive confirm -> warning). Never per frame/keystroke.
6. INTEGRATE NEW ENGINE APIs: use route budget / stable route keys / render budget helpers added by foundation canvas-engine agent; ensure detail mode at low zoom does not mount unbounded nodes (when entering selection/connect/suggest from overview/compact, animate camera to >=0.68 around target unless reduceMotion, or cap rendered nodes with priority). Pass onRequestClose/next props to AnchoredPopover/RelationPopover if added. Remove the unreachable return null lint warning.
7. CANVAS MENU UTILITIES: add high-value rows to the canvas menu sheet: "Nuevo boceto" (router.push('/boceto/[id]', { id: 'nuevo', workspaceId })), "Lista de notas" existing, plus quick zoom/fit existing. In note "Mas..." popover add: "Copiar referencia" (expo-clipboard setStringAsync(noteLink(note)) + toast), "Crear nota enlazada" (new note at free spot containing reference link to source, open editor), "Ver estadísticas" if a stats helper/sheet exists later — don't invent missing modules; only implement using existing helpers. If OutlineSheet gained onLocate, wire it (close sheet, center note, locatedNoteId, toast/undo back to prior camera if easy).
8. Keep all behaviors/tests working. Typecheck. Report new file taxonomy + API of hooks for other agents.`,
  },
  {
    key: 'note-screen',
    prompt: RULES + `

TASK: Refactor the note editor route (1093-line god file) into modules + fix bugs. OWN ONLY: src/app/nota/[id].tsx and NEW files under src/features/editor/screen/ that you create. Do NOT edit existing src/features/editor/* files (another agent owns them), components, repository, or other screens.
Read src/app/nota/[id].tsx fully, latest components/Dialog.tsx, Sheet.tsx, Sheet APIs, haptics.ts, useHardwareBack.ts, InlineMarkdownEditor props, toolbarPolicy/draftPolicy, repository exports.
Deliver:
1. SPLIT: src/app/nota/[id].tsx becomes a thin route (<120 lines) composing modules:
   - src/features/editor/screen/useNoteDocument.ts (load, draft, debounced save worker, flush on blur/back/appstate/unmount, error/retry, history + undo/redo, external edits)
   - src/features/editor/screen/useNoteMedia.ts (attachments list, refresh, sketches cache, insert/remove/move media, retained media, preview, sharing)
   - src/features/editor/screen/EditorHeader.tsx (back button, save status slot, undo/redo, preview toggle, more)
   - src/features/editor/screen/NoteMenuSheet.tsx (Nota sheet + Medios retirados sheet)
   - src/features/editor/screen/ImageViewer.tsx (custom fullscreen image preview overlay: animationType none + fade animated, reduceMotion aware, StatusBar light, insets left/right/top, accessibilityViewIsModal, onAccessibilityEscape, close on backdrop, 44/48 buttons; uses mediaBackdrop/onMedia tokens)
   Keep behavior identical for save durability (never lose text). Preserve all route params and back semantics.
2. FIX native back gesture: use usePreventRemove from expo-router (verified exported) with callback: when prevented, flushSave()/kickSave(); if it succeeds repeat the pop action; if fails stay and show existing retry banner. App shell re-enabled gesture swipe; keep the visible back button using the same handleBack. Only intercept when leaving this route.
3. FIX save status flicker: reserve fixed-width slot always rendered so undo/redo icons never shift; set 'saving' only when actual write starts (or after ~400ms idle) while keeping debounce durable schedule unchanged; keep 'No se guardó' persistent with retry.
4. FIX keyboard: use keyboardWillShow/WillChangeFrame on iOS and didShow on Android (listener per platform) for bottom inset; toolbar visibility decision should use inputFocused (not keyboardVisible) so hardware keyboards still show tools; keep bottomInset fallback max(insets.bottom, 8) when height <=120 or 0. Use behavior padding on iOS, height on Android is existing; verify.
5. FIX WritingBar dismissal: track dismissedTrigger {start, kind} so dismissing sticks until caret/query changes; clear on blur/edit that changes trigger. Keep existing writingTrigger behavior.
6. CUSTOM DIALOGS: replace all Alert.alert in this screen with useDialog().confirm/notice (delete note, purge media, etc.) with inline error state where async failure occurs. Haptics: selection on toggleTask; success on saved? avoid noisy; warning on delete confirm.
7. Refresh media performance: parallelize sketch document loading with Promise.all and cache by attachment id + sketchUpdatedAt; avoid reloading unchanged sketches on every focus.
8. Typecheck + relevant tests. Report new module taxonomy and hook APIs.`,
  },
  {
    key: 'editor-components',
    prompt: RULES + `

TASK: Fix editor feature components (perf/focus/formatting) — NOT the route file. OWN ONLY: src/features/editor/InlineMarkdownEditor.tsx, MarkdownPreview.tsx, WritingBar.tsx, EditorToolbar.tsx, documentPresentation.ts, toolbarPolicy.ts, draftPolicy.ts, NativeMediaBlock.tsx, mediaInteraction.ts (and new files under src/features/editor/ if needed, EXCEPT src/features/editor/screen/ which another agent owns). Do NOT edit commands.ts/liveMarkdown.ts/spanStyle.ts/sourceRanges.ts (foundation edited them) or src/app/nota/[id].tsx.
Read these files and their tests (editor-toolbar.test.ts, document-presentation.test.ts, draft-policy.test.ts, media-interaction.test.ts, writing.test.ts).
Deliver:
1. InlineMarkdownEditor: every keystroke currently re-parses the whole document and rebuilds flow blocks with offset-based keys, remounting all blocks below cursor. Fix:
   - Use stable block keys that don't depend on absolute offsets (e.g. ordinal per flow position + media identity occurrence key) so earlier text growth doesn't remount later blocks/media.
   - Memoize parsing per block: wrap MarkdownPreview rendering in memo and/or module-level bounded cache parseMarkdown(text) keyed by string with LRU cap (e.g. 200 entries) so unchanged blocks skip re-parse. Use parseMarkdown directly where liveMarkdown is needed.
   - Undo/redo/external edits invalidate anchors (rangeFromAnchors returns null) causing active input unmount + keyboard close. Recover: when anchors resolve null and an effective selection exists (forcedSelection/lastSelectionRef / selection prop), find containing block in new value via markdownRanges and re-anchor WITHOUT incrementing editSession/key (keep the same TextInput mounted when possible). Preserve UTF-16 offsets and emoji.
   - Keep selection handling / IME / pendingParagraph semantics intact. Add pure helper + tests if extracted (e.g. resolveAnchorBlock in its own module).
2. MarkdownPreview: memo component, parse once via useMemo/parseMarkdown; avoid work when markdown unchanged; keep safe (no HTML injection). Ensure styles use tokens where reasonable (no new deps; existing token names only).
3. EditorToolbar: Dynamic Type: change fixed height control to minHeight/minWidth (44 iOS / 48 Android), allowFontScaling={false} on symbol glyph Texts (Aa, H2, B, I, S, ❝, </>), replace opacity disabled with c.disabledText/disabledIcon from tokens (new tokens exist), add android_ripple, active state accessible; keep API.
4. WritingBar: memoize item list, prevent heavy re-render on body change (only query/trigger changes matter); minHeight targets; use new tokens; avoid setState loops; keep API.
5. documentPresentation.ts: use typography tokens/lineHeight instead of magic numbers where feasible; keep exports/tests. Update tests only to match documented token values if needed.
6. NativeMediaBlock/mediaInteraction: verify accessibility and press states; fix any obvious issues; keep API.
Run typecheck + tests. Report behavior/API changes.`,
  },
  {
    key: 'sketch-screen',
    prompt: RULES + `

TASK: Refactor the sketch editor route (1243-line god file) into modules + fix bugs/perf + expose richer tools. OWN ONLY: src/app/boceto/[id].tsx and NEW files under src/features/sketch/screen/ that you create. Do NOT edit existing src/features/sketch/* files (foundation agent just updated them) or other screens.
Read src/app/boceto/[id].tsx fully, latest src/domain/sketch.ts, geometry.ts, features/sketch/SketchPreview.tsx, SketchToolStrip.tsx, sketchPresentation.ts, sketchTools.ts (new), components/Dialog.tsx, haptics.ts, useHardwareBack.ts.
Deliver:
1. SPLIT: route becomes thin (<120 lines) composing modules under src/features/sketch/screen/: useSketchDocument.ts (load/persist/undo/redo/history/flush/retry), useSketchGestures.ts (touch/responder state machine for pen/eraser/select/ruler/compass/pan), SketchHeader.tsx, SketchStage.tsx (Svg + live layer + guides), SketchPrecisionPanel.tsx, SketchElementPanel.tsx, export/save helpers. Keep behavior and route params (id 'nuevo', workspaceId, noteId, x, y).
2. LIVE INK PERF: remove React state copy of points per pointer move. Hold live stroke in ref/shared value and incremental path string (append segment per move, throttle by distance + rAF); render live layer in a separate component that only receives the growing path (AnimatedPath/worklet or local state at rAF cadence) so the full screen and committed paths do not re-render per move; commit once on release. Preserve pressure widths.
3. FIX save-error lock: do not block drawing gestures when saveState==='error'; keep updating docRef and scheduling retry; banner says "Sin guardar — tus cambios siguen aquí" with Reintentar; only handleBack blocks leaving until persisted (confirm discard via custom dialog if needed).
4. SELECT MODE tools: support move by dragging selected geometry element (single undo entry), plus visible Eliminar and Duplicar buttons (using new geometry helpers moveElement/duplicateElement/hitTestElement); numeric editing remains. Use new pure helpers from sketchTools (protractor/measure/snap if added) — integrate any new tool (measure, protractor, grid snap) into tool strip/panel only if the helpers exist; keep it clean.
5. CONTENT BOUNDS: fitView, preview export, PNG export use paddedSketchBounds/sketchToSvg viewBox (new APIs) instead of fixed 1000x1000; keep empty fallback. Fix PNG export race by waiting for SketchPreview onReady/onLayout rather than fixed 160ms timeout (if API exists; else use rAF after layout state).
6. CUSTOM DIALOGS + BACK: replace Alert.alert with useDialog().confirm/notice (save failure, discard). usePreventRemove from expo-router to flush on native swipe back; hardware back via useHardwareBack. Haptics: impactLight on stroke end, selection on tool change, success on save? keep subtle. Set leavingRef on all back paths (fix double-pop).
7. Accessibility: tool strip labels/state, modal panels, safe areas, Dynamic Type min sizes, 44/48 targets. Keyboard avoidance in precision panels (ScrollView keyboardShouldPersistTaps handled).
Typecheck + sketch tests. Report module taxonomy + APIs.`,
  },
  {
    key: 'repo-split',
    prompt: RULES + `

TASK: Split the 1200+ line SQLite repository into cohesive modules with facade. OWN ONLY: src/infrastructure/db/repository.ts and NEW files under src/infrastructure/db/repositories/ (or db/ submodules). Do NOT edit other files.
Read src/infrastructure/db/repository.ts fully (foundation may have modified it; read latest), schema.ts, database.ts, and how callers import it.
Deliver:
1. Move implementations into domain-focused modules with clear names: repositories/workspaces.ts, notes.ts, graph.ts, edges.ts, suggestions.ts, search.ts, attachments.ts, sketches.ts, restore.ts, settings.ts (group sensibly; shared sql helpers/row mappers in repositories/shared.ts or internal.ts).
2. repository.ts becomes a facade that re-exports every existing public export with the SAME names/signatures/types. No behavior change intended in this task (keep foundation's fixes).
3. Keep internal helpers shared (not duplicated); avoid circular imports. Each module imports getDb from ../database.
4. Verify with typecheck and grep that all imports across src still resolve. Report module map + any public exports you noticed that should be removed (don't remove).`,
  },
  {
    key: 'sheets-adopt',
    prompt: RULES + `

TASK: Custom dialogs/sheets adoption in workspace/connect/connections sheets. OWN ONLY: src/features/workspaces/WorkspaceSheet.tsx, src/features/graph/ConnectSheet.tsx, src/features/graph/ConnectionsSheet.tsx (and new small components under src/features/graph/ or workspaces/ if needed). Do NOT edit index.tsx, components/*, SearchSheet, OutlineSheet, ExportSheet.
Read these files + latest components/Dialog.tsx (useDialog), Sheet.tsx, CenteredModal.tsx, buttons, tokens, haptics.
Deliver:
1. Replace ALL Alert.alert calls with custom dialogs: useDialog().confirm/notice (destructive styling for edge removal / workspace delete) and inline persistent error text with retry where async errors occur.
2. WorkspaceSheet: convert to the refined Sheet or CenteredModal (it already uses CenteredModal); ensure 48dp Android targets for edit/delete icon buttons (size prop min), confirm delete via dialog, busy states, search field when >5 spaces, accessible radio semantics, error inline; keep props/API identical.
3. Chained-modal safety: avoid state handoff that opens a second Modal in same commit; use onDismiss/state sequencing where needed; keep behavior.
4. ConnectSheet: paginate/virtualize long note lists in chunks (e.g. 40 + "Mostrar más") with memoized summaries; search filter input; prevent duplicate/self connections; accessible labels; custom dialog free (no Alerts); keep props same.
5. ConnectionsSheet: replace Alert with dialog; memoize derived rows; group/label directions ("Enlaza a", "Enlace desde", "Enlace mutuo") clearly; remove action via confirm dialog with haptic warning; keep props same.
6. Adopt new tokens where trivial (disabledText/disabledIcon, typography roles) without API changes. Use haptics sparingly (selection on add/remove confirm, warning for destructive).
Typecheck + tests. Report changes.`,
  },
  {
    key: 'attachments-app',
    prompt: RULES + `

TASK: Harden attachment/application/file storage layer. OWN ONLY: src/application/attachments.ts, src/infrastructure/files/fileStore.ts (and NEW pure helper module under those dirs + new tests tests/unit/files-*.test.ts). Do NOT edit repository.ts (another agent splits it) or screens.
Read both files, repository attachment functions (signatures), and callers in nota screen.
Deliver:
1. File store: path traversal protection (reject/normalize relative paths, ensure resolved path inside app dir; validate ids/file names), safe filename sanitization, unique naming, size constants (MAX_ATTACHMENT_BYTES), space checks, robust delete (ignore missing), atomic-ish write (write temp then move/rename if API supports; otherwise document), cleanup helpers. Keep exported API/signatures compatible (additive okay).
2. attachments.ts: robust copy/import flow: validate file size before copy, check free space where API allows, compute sha256, insert attachment + revision in safe order, cleanup copied file on DB failure, preserve original on error, clear errors in Spanish. Avoid giant base64. Add AbortSignal/cancel if API supports cheaply. Keep exported signatures compatible.
3. Extract pure helpers (sanitizeFileName, relativePathIsSafe, formatBytes, extensionForMime, mimeForExtension, size check) into module and write bun:test tests for them.
Run typecheck + new tests. Report API additions/fixes.`,
  },
  {
    key: 'design-adopt',
    prompt: RULES + `

TASK: Adopt the new design tokens across the UI kit and polish components visually. OWN ONLY: src/components/Sheet.tsx, CenteredModal.tsx, Dialog.tsx, ConfirmDialog.tsx, ModalSurface.tsx, Toast.tsx, buttons.tsx, TextField.tsx, Icon.tsx, ErrorBoundary.tsx (and new files under src/components/ only). Do NOT edit tokens.ts/theme.ts (foundation owns, read new APIs), screens, features.
Read latest tokens.ts (new: typography.sheetTitle/rowLabel/searchTitle/inputBody/canvasHint, iconSizes, iconStroke, layout, radius.control, motion.slow, colors.disabledText/disabledIcon/mediaBackdrop/onMedia/scrimSoft/scrimStrong), theme.ts, and every file in src/components.
Deliver:
1. Replace hardcoded values with tokens wherever semantics fit: typography roles, icon sizes/stroke, layout.maxReadingColumn/sheetMaxWidth/editorPadding, radius.control, mediaBackdrop/onMedia, scrim tokens, motion durations.
2. Replace opacity-based disabled styles for text/icons with disabledText/disabledIcon color tokens (keep opacity only for container dimming if needed). Audit contrast.
3. Visual polish pass on Sheet, CenteredModal, Dialog, Toast, buttons, TextField, Icon, ErrorBoundary: refined editorial spacing, hairline borders, consistent 8-grid, 44/48 touch targets, Android ripple, iOS press feedback, pressed states visible in both themes, focus rings for web/keyboard if feasible (accessible), modal header alignment, footer buttons layout (stacking on narrow widths or flex row with equal weight), no heavy shadows/gradients.
4. Ensure Icon has consistent optical bounds/stroke across all new icons added by foundation UI agent; keep names/APIs.
5. Keep all component exported APIs backward compatible (additive props only). Typecheck. Report changes and any token misuse found in other files (without editing them).`,
  },
  {
    key: 'tests-db',
    prompt: RULES + `

TASK: Test infrastructure + DB/schema tests. OWN ONLY: tsconfig.json, tests/unit/db-*.test.ts (new), tests/helpers/* (new), package.json only if adding a script (do not upgrade deps). Do NOT edit src files or other tests.
Read tsconfig.json, package.json, src/infrastructure/db/schema.ts, database.ts, repository.ts (latest after foundation), and the new repositories/ modules if present.
Deliver:
1. Ensure tests are typechecked: adjust tsconfig.json include to cover tests/**/*.ts (with proper types for bun/node if needed) WITHOUT breaking the app build or requiring new deps. If tests need Bun types, @types/bun exists in devDependencies (verify). Run npm run typecheck and fix test-related type errors in your own test files only. If existing tests have pre-existing type errors, note them in risks without editing other files.
2. Add SQLite tests using bun:sqlite (bun:sqlite is built-in) that execute SCHEMA_V1_SQL + SCHEMA_V2_SQL + FTS_SQL + any new schema migrations in an in-memory DB and verify:
   - foreign keys cascade if PRAGMA foreign_keys=ON is set; test explicit delete behavior from your reading of database.ts.
   - note_tags table/index exists (if foundation added it) and constraints work.
   - FTS5 table tokenize config, insert/query behavior (MATCH), unicode/diacritics.
   - any pure query-builder helpers exported from repository modules can be tested directly (if exportable without expo-sqlite import). Check if importing repository works under bun; if it pulls expo-sqlite and fails, test schema strings only and note it.
3. Add tests/helpers/db.ts that opens in-memory bun:sqlite and applies schema strings, returns db; export helper. Make tests deterministic (no Date.now randomness needed).
Run npm run typecheck + bun test tests/unit. Report results and gaps.`,
  },
]

phase('Vertical')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'vertical:' + t.key, phase: 'Vertical', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
