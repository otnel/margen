export const meta = {
  name: 'margen-fix2',
  description: 'Fix burst: P1/P2 review findings + source bugs from coverage tests',
  phases: [{ title: 'Fix2' }],
}

const R = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, docs/FINAL_REVIEW.md and docs/AUDIT_RESOLUTION.md first.
Spanish UI, tokens, no new deps. STRICT file ownership — others run concurrently. Keep APIs compatible. Read LATEST files. Run typecheck + relevant tests (ignore unowned errors). Return structured report.`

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
  ['modal-p1', 'Fix P1/P2 modal regressions in src/components/ModalSurface.tsx, Sheet.tsx, CenteredModal.tsx, dialogHost.ts and busy sheets src/features/export/ExportSheet.tsx, src/features/graph/ConnectSheet.tsx: (1) pan.onEnd when swipe dismissed but onClose is a no-op/visible still true: reset dragY with timing so sheet never strands off-screen; (2) add optional dismissible prop to Sheet/CenteredModal (default true) forwarded to ModalSurface; pass dismissible={!busy} from ExportSheet and ConnectSheet (and any busy state in owned callers); (3) unregister surface from dialogHost / only register while visible so a closing sheet (120ms exit) is never targeted by a new dialog; (4) StatusBar style: use light only when variant dialog OR theme.scheme dark; for light sheet use dark icons (check contrast over scrimSoft); (5) Android keyboard inside native Modal: avoid double compensation — match audit suggestion (Platform.OS === ios ? padding : undefined for outer KAV in ModalSurface, keep embedded behavior consistent) and verify typecheck; (6) keep onHidden, accessibility, animations intact.'],
  ['announce-choice', 'Fix src/hooks/useAnnounce.ts useAnnounceChange: update previous ref even when message is null/empty so A->null->A announces again. Fix src/components/ChoiceChip.tsx accessibility: add optional radio?: boolean (or role override) and description?: string props so it can expose role radio / checked state and descriptive label; keep existing API. Update src/features/canvas/RelationPopover.tsx and src/features/graph/ConnectionsSheet.tsx to use radio semantics + description where appropriate (preserve tests/source assertions, no API breaks).'],
  ['editor-sheets', 'Fix editor sheet/trigger issues. OWN: src/app/nota/[id].tsx, src/features/editor/screen/NoteMenuSheet.tsx, NoteInfoSheet.tsx, NoteOutlineSheet.tsx, useNoteEditorHandlers.ts, useEditorUiState.ts, useNoteMedia.ts, src/features/editor/NativeMediaBlock.tsx. (1) Serialize sheet-to-sheet transitions (menu -> templates/info/outline/retained-media) using existing sheetTransition helper or Sheet onHidden so two native Modals never overlap on iOS; (2) when formatOpen is true and a writing trigger is active, WritingBar currently wins and hides the format toolbar — prevent trigger while format toolbar open OR prioritize toolbar; fix Android back priority so it never consumes hidden formatOpen; (3) pass from:"nota" when opening a new sketch from a note (useNoteMedia); (4) wire NativeMediaBlock onRemove callback to remove action in NoteEditorBody/useNoteMedia if props allow (else add optional prop and pass it); (5) keep all behavior/tests.'],
  ['editor-trigger', 'Fix src/features/editor/commands.ts writingTrigger lookahead: currently checks body.slice(end, end + 2) so "hola /res,mundo" at caret 9 returns null; inspect only the next code point (and preserve existing boundary rules/tests). Add regression tests in tests/unit/writing.test.ts for punctuation after trigger, emoji/surrogate next char, end of body, and existing cases. Small task.'],
  ['canvas-sheets-p1', 'Fix canvas P1/P2. OWN: src/features/canvas/screen/useCanvasActions.ts, useCanvasSession.ts, useCanvasConnections.ts, CanvasScreen.tsx, CanvasSheets.tsx, CanvasMenuSheet.tsx, NoteContextMenu.tsx. (1) duplicateNote P1: block duplicating notes containing media (referencedAttachmentIds non-empty) with clear Spanish notice like editor, OR clone attachments safely — prefer blocking to avoid broken adjunto:// tokens; (2) serialize canvas sheet transitions (tools -> search/connect/export/outline/workspace) via onHidden/sheetTransition to avoid overlapping native Modals on iOS; (3) canvas importPack: wait until menu sheet hidden before launching DocumentPicker (use onHidden/pending action); similarly navigation from search/outline/connections if closing sheet then router.push (best-effort); (4) handleSuggestionDecision: guard with flow token so back/dismiss during await cannot resurrect suggestions; (5) keep tests/typecheck.'],
  ['sketch-wiring', 'Fix sketch wiring. OWN: src/features/sketch/screen/SketchEditorScreen.tsx, SketchStage.tsx. Pass onClearSelection into SketchStage from the screen (so accessibility clear-selection action works); verify Android back priority and no hidden state consumed; keep all behavior/typecheck. Small task.'],
  ['writingbar-tag-fallback', 'Fix tag suggestion readiness in src/features/editor/WritingBar.tsx: listTagCandidates may be empty/stale while note_tags backfill runs after upgrade. Check repository/database exports for readiness (isNoteTagsReady or similar); if not ready, fallback to writingChoices scanning via listWritingCandidates (existing path) for "#" so suggestions still work; if ready use listTagCandidates fast path. Keep debounce, announcements, API. Small task.'],
  ['graph-prototype', 'Fix src/domain/graph.ts canonicalEdgeEndpoints (and any EDGE_TYPE_INFO lookups in file) to use own-property check (Object.prototype.hasOwnProperty.call / Object.hasOwn) so types like "toString"/"__proto__" are rejected with "Tipo de conexión desconocido."; also make connectionCounts self-loop parity match documented behavior (inspect toolsPresentation and tests; if intended count once, fix and test). Add/extend tests in tests/unit/graph-suggestions.test.ts (new tests allowed in that file). Keep exports.'],
  ['filepolicy-bugs', 'Fix src/infrastructure/files/filePolicy.ts sanitizeFileName/truncateFileName: truncate by code points/graphemes never splitting surrogate pairs; enforce maxLength even when maxLength <= extension length; formatBytes rounding thresholds (1023.6 -> 1 KB not 1024 B, 1048575 -> 1 MB not 1024 KB). Fix src/features/editor/screen/noteTools.ts formatStatCount(-0) -> "0". Add tests new file tests/unit/files-policy-fixes.test.ts (do not edit extra-coverage-final.test.ts). Keep exports.'],
  ['numeric-edge', 'Fix numeric edge bugs: src/features/tools/toolsPresentation.ts formatToolsNumber(1e21) -> Spanish-safe formatting without exponent (or large-number grouping) and buildToolsTags limit negative Infinity -> treat like invalid/0 consistently (inspect other negative handling; choose consistent clamp); src/features/canvas/arrange.ts gridColumnsForViewport NaN/Infinity -> clamp to valid 1..count. Update tests/unit/tools-presentation.test.ts and tests/unit/arrange.test.ts plus add cases. Keep exports.'],
  ['kav-audit-check', 'Small static check + doc: verify ModalSurface KAV change (being made concurrently) is not conflicting? DO NOT edit source. Instead add tests/unit/source-guards.test.ts? No. SKIP this task.'],
]

const filtered = T.filter(([k]) => k !== 'kav-audit-check')
phase('Fix2')
const results = await parallel(filtered.map(([key, task]) => () =>
  agent(R + '\n\nTASK: ' + task, { label: 'fix2:' + key, phase: 'Fix2', schema: REPORT })
))
return results.map((r, i) => ({ key: filtered[i][0], ...(r || {}) }))
