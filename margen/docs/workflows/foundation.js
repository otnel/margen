export const meta = {
  name: 'margen-foundation',
  description: 'Wave 2: 8 foundation agents (tokens, UI kit, domain, DB, shell, export, canvas engine, sketch engine)',
  phases: [{ title: 'Foundation' }],
}

const RULES = `You are implementing part of the Margen app at L:\\PROJECTS\\BlocDeNotas\\margen (cwd is already margen/).
Product vision (DESIGN.md at L:\\PROJECTS\\BlocDeNotas\\DESIGN.md + goal.txt): minimal invisible interface, editorial typography,
monochrome + restrained single accent, content dominates controls, custom menus (never default OS Alert dialogs), many quiet utilities/tools,
iOS/Android native feel via Expo SDK 58 / RN 0.88, performance is design, never lose user data.
STRICT OWNERSHIP: You may ONLY edit the files/modules assigned in your task. Other agents are editing other files CONCURRENTLY.
Never edit files outside your ownership. Do not run repo-wide formatters or auto-fixers. Do not add dependencies unless told.
Preserve all existing public exported names/signatures unless your task explicitly changes them (callers you don't own rely on them).
UI copy is Spanish (tú form, no voseo). Comments concise and only where they help.
Read the relevant files carefully before editing. After editing run: cd into margen and run npm run typecheck and targeted bun test tests/unit/<relevant>.test.ts.
If typecheck shows errors ONLY in files you do not own, ignore them (concurrent work) but make sure your own files are internally consistent.
Return a structured report.`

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
    key: 'tokens',
    prompt: RULES + `

TASK: Design tokens & theme foundation. OWN ONLY: src/design/tokens.ts, src/design/theme.ts, tests/unit/design-contrast.test.ts (and you may add new pure test files under tests/unit/ named tokens-*.test.ts).
Read DESIGN.md tokens, src/design/tokens.ts, src/design/theme.ts, tests/unit/design-contrast.test.ts, and skim components to see what tokens are used.
Deliver:
1. Make tokens the single source of truth for the visual system without breaking any existing exported token names/types (ColorTokens, lightColors, darkColors, spacing, radius, touchTarget, touchTargetAndroid, controlPressedOpacity, motion, typography, nodeMetrics, Theme, buildTheme, useTheme).
2. Add missing semantic tokens:
   - typography roles: sheetTitle (20/26/600), rowLabel (15/20/500), searchTitle (17/24/600), inputBody (17/26/400), canvasHint (16/24/400). Keep existing keys.
   - disabled tokens: disabledText, disabledIcon meeting WCAG AA (>=4.5:1 text / >=3:1 icon) on canvas/surface/subtle in both light and dark. Verify with contrast math.
   - overlay/media tokens: mediaBackdrop, onMedia, scrim strong/soft if needed; keep existing.
   - icon sizing: iconSizes = { sm:16, md:18, lg:20, xl:22, xxl:24 }, iconStroke = 1.7.
   - motion: keep existing numeric keys (feedback, transition) and add slow: 280.
   - radius: keep existing and add control: 8.
   - layout tokens: maxReadingColumn 720, editorPadding 24, sheetMaxWidth 520.
3. Update Theme interface/buildTheme so new token groups are exposed (spacing, radius, typography, motion, colors, iconSizes, iconStroke, layout). Preserve compatibility.
4. Update tests/unit/design-contrast.test.ts (or add tokens-contrast.test.ts) to assert WCAG contrast for new disabled tokens and existing critical pairs, and to assert light/dark token key parity.
Do not edit components — only tokens/theme/tests. Note in report any new token names other agents should adopt.`,
  },
  {
    key: 'ui-kit',
    prompt: RULES + `

TASK: Custom overlay/menu UI kit + accessible primitives. OWN ONLY: src/components/Sheet.tsx, src/components/CenteredModal.tsx, src/components/Toast.tsx, src/components/buttons.tsx, src/components/TextField.tsx, src/components/Icon.tsx, and NEW files under src/components/ (e.g. Dialog.tsx, ConfirmDialog.tsx, ActionMenu.tsx, ModalSurface.tsx). Do NOT edit screens or tokens.ts (another agent owns tokens; use existing token names only).
Goal: User explicitly wants NO default OS menus/dialogs — build our own coherent custom menu system with an incredible minimal editorial look (hairlines, generous spacing, crisp typography, no heavy shadows/gradients/glass).
Requirements:
1. New custom confirmation/notice system in src/components/Dialog.tsx:
   - Export DialogProvider and useDialog() with:
     confirm({ title, message?, confirmLabel, cancelLabel?, destructive?, onConfirm: () => void | Promise<void> }): void
     notice({ title, message?, closeLabel? }): void
   - Also export a low-level ConfirmDialog component (visible, title, message, confirmLabel, cancelLabel, destructive, busy?, error?, onConfirm, onCancel) for direct controlled use.
   - Render token-themed centered dialog (c.surface, 1px hairline border c.divider, radius.sheet, maxWidth 400, safe-area padding), backdrop press cancels (unless busy), accessibilityViewIsModal, onAccessibilityEscape, accessibilityRole dialog + header role header, 48pt Android / 44pt iOS targets, loading/error state when onConfirm is async and rejects (show error inline, keep dialog open).
   - DialogProvider safe default no-op when provider missing.
2. Upgrade Sheet.tsx (keep API: visible, title, onClose, children, footer?, scroll?, testID?) and CenteredModal.tsx (same props) into shared custom animated surface:
   - RN Modal transparent animationType "none"; animate backdrop opacity (0->1, 200ms) and panel translateY/scale with RN Animated or Reanimated respecting useReducedMotion (instant when reduced).
   - Sheet: drag handle, swipe-down-to-dismiss via Gesture.Pan (on handle/header at minimum), rounded top radius.sheet, top hairline border, maxHeight 88%, safe-area bottom padding, tablet maxWidth 560 centered, horizontal safe areas, accessibilityRole="dialog", accessibilityViewIsModal, onRequestClose Android back.
   - Keep scroll behavior; content bottom safe area.
   - CenteredModal: shared visual language, fade/scale in, accessible.
3. Extend Toast.tsx: showToast(message, options?: { actionLabel?: string; onAction?: () => void; duration?: number }). Render inline action button (min 44pt, accessible), pause timer while pressed, dismiss after action. Keep showToast('texto') working.
4. buttons.tsx: use disabled colors instead of opacity 0.45 where informational; add android_ripple to Pressables (IconButton borderless, Button/RowAction); add optional variant="canvas" for floating canvas icon buttons; keep APIs. RowAction refined (minHeight 52).
5. Icon.tsx: add clean new icons needed across app: tag, stats, copy, duplicate, clock, info, grid, measure, template, filter, bookmark, pin, expand, collapse, warning, protractor, lasso, backlink. Keep existing names. 24 viewBox, stroke 1.7, consistent optical bounds.
6. TypeScript must compile. Report exact new APIs so later agents integrate them.`,
  },
  {
    key: 'domain-writing',
    prompt: RULES + `

TASK: Domain correctness fixes for writing, text, knowledge utilities. OWN ONLY: src/domain/markdown.ts, src/domain/text.ts, src/domain/knowledge.ts, src/domain/suggestions.ts, src/domain/graph.ts, src/domain/ids.ts, src/features/editor/commands.ts, src/features/editor/liveMarkdown.ts, src/features/editor/spanStyle.ts, src/features/editor/sourceRanges.ts, and tests/unit/text-markdown.test.ts, tests/unit/writing.test.ts, tests/unit/graph-suggestions.test.ts, tests/unit/markdown-ranges.test.ts, tests/unit/document-presentation.test.ts. Do NOT edit editor screens/components or repository.
Deliver these fixes with regression tests:
A. markdown.ts heading formatting: toggling 'heading' must transform each selected line independently: existing '# '..'###### ' markers replaced with '## ' (and when already '## ' toggle it off), no marker -> prepend '## '. Recompute selection from actual cumulative deltas. Currently destroys existing headings.
B. markdown.ts inline formatting: delimiter-run-aware toggling. Compute contiguous delimiter run before selection start and after selection end. Only unwrap when exact matching pair; adding emphasis inside existing bold must not strip outer markers; handle *** correctly; escaped delimiters and multi-backtick code spans stay literal. Add tests for bold/italic nesting, partial selection, triple emphasis.
C. text.ts deriveSummary: make block-aware using parseMarkdown. Skip media/rule blocks; title from first heading/paragraph/list/task/callout/quote using parsed span text (no '! ' '? ' '[ ]' syntax leakage); excerpt joins remaining block text; code-only notes fall back to title 'Código' with first code line as excerpt. Keep output shape identical to current. Keep performance (called for every node) — bounded memo cache allowed.
D. text.ts truncate: grapheme-aware truncation (Intl.Segmenter if available else code points via for..of), never split surrogate pairs/graphemes; preserve max<=0 and max===1 behavior. Fix normalizeText/stripMarkdownInline as needed. Tests with emoji ZWJ, flags, combining accents.
E. commands.ts summarize(): skip code fences/media blocks, preserve sentence punctuation, never mid-sentence truncate, join with space. Tests.
F. suggestions.ts: canonicalize unordered pair key; filter previous suggestions by workspace and pair; direction-aware revision comparison for rejected pair; tests.
G. knowledge.ts: add pure, tested utilities keeping existing exports (noteLinks, noteLink, remapNoteLinks, CanvasEdge, canvasEdges):
   - noteStats(body): { characters, words, readingMinutes, tokens } (media tokens/code fences handled; Unicode words; 200 wpm; documented token estimate).
   - buildTagIndex(notes): Array<{ key, label, count, noteIds }> sorted count desc then label.
   - extractBacklinks(notes): map of target noteId -> array of { noteId, title } (same workspace, exclude self).
   - findDuplicates(notes, threshold?): deterministic bounded candidate duplicate pairs.
   - outlineFromBody(body): headings [{ level, text, offset }].
   Add unit tests. Keep writingChoices signature unchanged.
Run tests. Report new helpers + semantics.`,
  },
  {
    key: 'data-layer',
    prompt: RULES + `

TASK: SQLite data-layer reliability, security, performance. OWN ONLY: src/infrastructure/db/database.ts, src/infrastructure/db/schema.ts, src/infrastructure/db/repository.ts, src/application/attachments.ts, tests/unit/db-*.test.ts (new). Do NOT edit screens/features.
Read database.ts, schema.ts, repository.ts fully, plus callers to keep APIs identical.
Fix in priority order (preserve all exported function names/signatures unless adding optional params):
1. CRITICAL transaction/FK bug: withExclusiveTransactionAsync opens a separate connection in expo-sqlite lacking PRAGMAs. Read node_modules/expo-sqlite to understand. Implement safe approach: e.g. open a dedicated write DB connection in database.ts with foreign_keys=ON, journal_mode=WAL, busy_timeout=4000, serialize writes; or add explicit child-row deletes inside deleteWorkspace/deleteNote/restore. Ensure ON DELETE CASCADE actually works. Do NOT risk data loss. Keep safe migration path.
2. Schema v3 (incremental non-destructive): add note_tags(workspace_id, note_id, tag_key, tag_label, PRIMARY KEY(workspace_id, note_id, tag_key)) + index; add idx_attachments_note_state_kind ON attachments(note_id, document_state, kind, created_at); idempotent migration + version bump; backfill note_tags from existing note bodies batched, tolerate failure (retry later), never lose data. Update database.ts migration runner + FTS verification/backfill on init.
3. saveNote/deleteNote/restore maintain note_tags + FTS atomically in same transaction as note write (use existing domain noteLinks, code spans excluded). searchNotes: when query starts with '#', use note_tags index; else existing FTS/LIKE. Keep SearchPage shape.
4. loadWorkspaceGraph: remove 5 correlated subqueries per note; use grouped aggregate subquery or summary columns; keep WorkspaceGraph return shape identical. Keep body available if canvas needs it.
5. createSuggestionsForNote: do not hold long transaction across whole workspace scan; bound candidates (~200 by recency/FTS terms), precompute Maps/Sets, re-validate source revision inside short write transaction. Keep behavior.
6. listWritingCandidates: stream/cursor, limited fields required by writingChoices (id/body); keep AsyncIterable API.
7. Search correctness: workspace isolation in every query; safe FTS escaping.
8. If practical add pure tests (extract helpers to pure modules) using bun:sqlite for schema/FK/cascade/tag sync. If expo-sqlite cannot run under bun test, test pure helpers only.
Typecheck. Report API changes and migration notes.`,
  },
  {
    key: 'shell-platform',
    prompt: RULES + `

TASK: App shell, platform configuration, haptics and error recovery. OWN ONLY: app.json, src/app/_layout.tsx, src/design/haptics.ts (new), src/components/ErrorBoundary.tsx (new), src/hooks/useHardwareBack.ts (new), docs/PLATFORM_NOTES.md (new), new unit tests only (tests/unit/recovery-*.test.ts). Do NOT edit other files. expo-haptics already installed in package.json.
Deliver:
1. app.json (Expo SDK 58) fixes:
   - expo-splash-screen plugin config object: { image: './assets/splash-icon.png', imageWidth: 160, resizeMode: 'contain', backgroundColor: '#FFFFFF', dark: { image: './assets/splash-icon.png', backgroundColor: '#101010' } }
   - android: "predictiveBackGestureEnabled": true, "allowBackup": false, "softwareKeyboardLayoutMode": "resize"; add blockedPermissions: ["android.permission.RECORD_AUDIO","android.permission.CAMERA","android.permission.READ_EXTERNAL_STORAGE","android.permission.WRITE_EXTERNAL_STORAGE"].
   - expo-image-picker plugin options: photosPermission existing + cameraPermission: false + microphonePermission: false.
   - Ensure valid JSON. Do not add plugins requiring nonexistent files.
2. _layout.tsx:
   - Deduplicate boot logic: one idempotent boot attempt with mounted guard + retry counter. SplashScreen.hideAsync always called (finally). Keep loading/error UI, improve error screen visuals.
   - Export ErrorBoundary (Expo Router route convention) rendering minimal recovery surface "Algo salió mal" + Reintentar (reset) that never destroys stored data. Implement generic class component in new components/ErrorBoundary.tsx.
   - Remove gestureEnabled:false from nota/[id] and boceto/[id] Stack.Screen options so native swipe back works (screens will opt into usePreventRemove later).
   - Keep fade animation 180ms + reduceMotion.
3. src/design/haptics.ts: wrap expo-haptics with safe no-op on unsupported/web: selection(), impactLight(), impactMedium(), success(), warning(), error(). Never throw. Export setHapticsEnabled(bool) optional.
4. src/hooks/useHardwareBack.ts: useHardwareBack(handler: () => boolean, enabled = true) using BackHandler on Android, no-op elsewhere; focus-aware (useFocusEffect from expo-router or useEffect); handler returns true if consumed.
5. docs/PLATFORM_NOTES.md: concise checklist of iOS/Android behaviors, permissions, backup policy, predictive back, haptics, Dynamic Type, safe areas, what remains for native verification.
Typecheck. Report new hook/helper APIs.`,
  },
  {
    key: 'export-context',
    prompt: RULES + `

TASK: Context Pack build/import correctness, limits, performance and ExportSheet UX. OWN ONLY: src/domain/contextPack.ts, src/infrastructure/export/packService.ts, src/infrastructure/export/zipService.ts, src/infrastructure/files/fileStore.ts, src/features/export/ExportSheet.tsx, tests/unit/contextPack.test.ts, tests/unit/document-media.test.ts (only if needed).
Read these files plus repository restorePackData/get* shapes. Do not edit repository.
Deliver:
1. contextPack.ts buildContextPack: enforce same limits importer enforces (MAX files, MAX total bytes, path safety). Single addFile helper incrementing counts/bytes and throwing clear domain error before exceeding; cover notes, sourceBody, attachments, sketches, root files. Export limits + lightweight preflight function.
2. zipService.ts: unify limits; add decompressed size guard (zip bomb protection), reject compressed payload over conservative cap; keep API compatible.
3. packService.ts: add AbortSignal/cancel support across build/import loops (throw recognizable abort error) + optional progress callback (done, total, phase). Enforce size caps before reading/sharing. Preserve restore validation, remapping, transaction behavior. No partial writes on error.
4. ExportSheet.tsx:
   - Cancel button during export; prevent close while busy; show progress (done/total/phase); do not auto-close on success — show completed state with "Listo"/share again; inline persistent error with retry; keep accessibility labels; touch targets >=48dp Android / 44pt iOS; use existing token names.
   - Paginate long note lists in chunks of 40 with "Mostrar más" (do NOT rely on new Sheet props; another agent rewrites Sheet concurrently). Precompute summaries map with useMemo.
   - Replace any Alert.alert with inline error banner.
5. Tests: update contextPack tests for limits + abort/preflight tests. Run them.
Typecheck. Report new APIs/props.`,
  },
  {
    key: 'canvas-engine',
    prompt: RULES + `

TASK: Canvas engine/rendering performance + visual polish (NOT src/app/index.tsx). OWN ONLY: src/features/canvas/layout.ts, spatial.ts, EdgesLayer.tsx, NoteNode.tsx, CanvasOverlays.tsx, composition.ts, cameraMatrix.ts, popover.ts, CanvasSketchPreview.tsx, RelationPopover.tsx, plus NEW modules under src/features/canvas/ that are NOT app/index.tsx (e.g. routing.ts, edgePaths.ts), and tests/unit/canvas-layout.test.ts, spatial-canvas.test.ts, canvas-performance.test.ts, redesign.test.ts, instrument-gestures.test.ts (canvas-related). Do NOT edit src/app/index.tsx, domain/*, components/*, tokens.ts.
Read files first; ADDITIVE API changes only where possible (index.tsx is refactored in the NEXT wave by a different agent). Keep old exports/props working.
Deliver:
1. NoteNode drag perf: add per-node local offset shared values written by own pan gesture; useAnimatedStyle depends only on local values + local dragging flag. Keep existing props (global dragId/dragX/dragY) accepted; still update globals in worklet so EdgesLayer works. Add optional prop for parent if useful; document.
2. EdgesLayer: wrap in React.memo; memoize batch/path string building; split static world line batches from zoom-dependent arrowheads so pan/zoom doesn't re-serialize strings; ensure SVG bounded by viewport. Keep props backward compatible.
3. layout.ts / spatial.ts:
   - routeEdge: skip sampleGeometry work when no obstacles intersect (analytic distance for straight/curve hit testing); add exported bounded route budget helpers (cap total routes keeping priority ids; internal edges bounded too). Add stable route caching helper keyed by positions/revision.
   - Optionally split layout.ts into cohesive routing.ts/ports.ts with re-exports from layout.ts; keep all existing exports/tests passing.
4. composition.ts prose class per DESIGN: separate title and excerpt (title 17/24 weight 600, excerpt 14/21, up to 4 lines, width ~236, displayExcerpt populated). canvasText prose returns { title: lines[0], excerpt: rest }. Verify/update tests honestly to spec.
5. CanvasOverlays.tsx:
   - ConnectionHandle: memoize; add optional UI-thread connect preview support (shared previewX/previewY or AnimatedConnectPreview using useAnimatedProps) OR coalesce onDragMove via requestAnimationFrame to reduce renders. Keep accessibility actions and existing props.
   - AnchoredPopover: use c.controlBorder for outer border, radius 12; optional onRequestClose prop; improved row press states, min height 48 Android/44 iOS.
   - RelationPopover: interactive chips/edges use c.controlBorder; 48dp Android targets; optional onRequestClose; keep API.
6. popover.ts: verify safe-area handling + tests.
Run canvas tests + typecheck. Report exact additive API changes for the next wave.`,
  },
  {
    key: 'sketch-engine',
    prompt: RULES + `

TASK: Sketch domain + preview/tool components (NOT src/app/boceto/[id].tsx). OWN ONLY: src/domain/sketch.ts, src/domain/sketchRevision.ts, src/domain/geometry.ts, src/features/sketch/SketchPreview.tsx, src/features/sketch/SketchToolStrip.tsx, src/features/sketch/sketchPresentation.ts, tests/unit/geometry-sketch.test.ts, tests/unit/sketch-presentation.test.ts, tests/unit/sketch-revision.test.ts, tests/unit/instrument-gestures.test.ts (sketch-related), plus NEW modules under src/features/sketch/ or src/domain/ (e.g. sketchTools.ts). Do NOT edit boceto/[id].tsx or components/*.
Read files. Keep exports/signatures backward compatible (additive only) since boceto screen is edited NEXT wave by another agent.
Deliver:
1. geometry.ts pure utilities:
   - moveElement(el, dx, dy); duplicateElement(el, offset?); hitTestElement(el, point, tolerance) or distance-based; snapPoint(point, targets, tolerance); angle snap/grid snap helpers; segmentLength/distanceToSegment/arcPointAt if missing; finite-number validation. Tests.
2. sketch.ts:
   - paddedSketchBounds(doc, paddingRatio); sketchToSvg(doc, options?: { viewBox?: string; width?; height? }) additive viewBox support (keep old behavior without options); elementBounds; validation helpers. Tests for bounds, empty docs, viewBox.
   - practical tool helpers for measure/protractor/grid snapping if appropriate (keep pure).
3. sketchPresentation.ts: labels/metadata for any new tools; keep exports.
4. SketchPreview.tsx: additive optional props bounds/viewBox/onReady; render SVG with given viewBox preserving aspect; keep old props working.
5. SketchToolStrip.tsx: controls minHeight/minWidth (44/48) instead of fixed height for Dynamic Type; better press feedback; keep API.
6. Tests updated; run them.
Report new additive APIs precisely for the boceto screen agent next wave.`,
  },
]

phase('Foundation')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'foundation:' + t.key, phase: 'Foundation', schema: REPORT })
))
return results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) }))
