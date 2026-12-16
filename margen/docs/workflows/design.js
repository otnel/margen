export const meta = {
  name: 'margen-design-excellence',
  description: 'Design Excellence overhaul: tokens, note surfaces/typography, spatial connectors/ports, canvas chrome, editor experience, docs',
  phases: [
    { title: 'Tokens', detail: 'visual token foundation' },
    { title: 'Surface', detail: 'composition, notes, edges, chrome, editor, sketch' },
  ],
}

const RULES = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, ../goal.txt and docs/DESIGN_REVIEW.md first.
Direction: Design Excellence — blank-sheet simplicity + spatial-computing precision. Minimal editorial, flat surfaces, no gradients/shadows/glass, restrained blue accent, Spanish UI (tu), tokens only, accessible (WCAG 2.2 AA, 44pt iOS/48dp Android), reduce motion, performance inseparable from design.
Reference screenshots (look at them mentally): map = clean near-white canvas, white note cards with rounded corners, fine hairline border, clean 2-line large titles, thin grey curved connectors with small dots at card edges, selected note blue outline + blue tint, AI suggestion dashed blue line with subtle label chip. Editor = calm page: back chevron/more only in header, big bold title, body 17/26 with generous paragraphs, borderless sketch inline with real contrast, blue "Relacionar pensamientos ->" link after content, floating pill bottom toolbar (rounded, white, hairline) instead of full-width bar.
STRICT file ownership: only edit assigned files (other agents run concurrently). Keep exports/props backward compatible. Read LATEST files before editing.
Run npm run typecheck + relevant bun tests (ignore errors ONLY in unowned files). No repo-wide formatters. Return concise structured report.`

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

const TOKENS_TASK = `TASK: Update visual token foundation to Design Excellence spec. OWN ONLY: src/design/tokens.ts, src/design/theme.ts, tests/unit/design-contrast.test.ts.
Apply exact light palette:
- canvas #FCFCFC (app background, slightly warm off-white)
- surface #FFFFFF, subtle #F4F4F4
- text #171717, muted #666666
- divider #E6E6E6, controlBorder #767676, connector #767676
- noteSurface #FFFFFF (notes are white sheets on #FCFCFC canvas)
- noteHairline #E2E2E2
- accent #0066CC, accentSoft #EAF3FF, highlight #FFF0A8, onAccent #FFFFFF, danger #B42318, success #146C43 unchanged
- backdrop/scrim/scrimSoft/scrimStrong keep rgba values; disabledText #6B6B6B, disabledIcon #858585, mediaBackdrop/onMedia unchanged.
Dark equivalents (keep AA and coherent inversion): canvas #101010, surface #171717, subtle #242424, text #F5F5F5, muted #B0B0B0, divider #333333, controlBorder #929292, connector #929292, noteSurface #1A1A1A, noteHairline #2E2E2E, disabledText #909090, disabledIcon #7A7A7A, accent #80BFFF, accentSoft #182C42, others unchanged.
Radii: add radius.note = 14 (notes 12-16dp). Keep all existing keys (none/sm/control/md/lg/card/sheet/pill/full); set lg 12, card 12, md 8 unchanged.
Typography (line-height 1.4-1.5, readable hierarchy):
- noteBody 17/26 400 (keep)
- noteHeading 28/36 600 (was 26/34)
- nodeTitle 19/26 600 (was 15/21)
- nodeText 16/23 400 (was 15/21)
- nodeExcerpt 15/22 400 (was 13/18)
- label 14/20 500, metadata 13/19 400, caption 12/16 400, code 14/21 keep
- keep sheetTitle/rowLabel/searchTitle/inputBody/canvasHint; add noteTitleCompact? keep additive.
nodeMetrics: width 260, padding 16, gap 8, minHeight 88, maxTitleLines 3, maxExcerptLines 4, thumbnailHeight 96. Keep all keys.
Verify/add color contrast tests: text, muted (>=4.5 on canvas/surface/subtle), disabled tokens, accent, danger, light/dark key parity; noteHairline is decorative (no requirement) but validate palette parse and key parity. Update design-contrast.test.ts accordingly (do not touch other test files). Run tests + typecheck. Report exact token values + any test assumptions other agents must update (e.g. redesign.test.ts).`

const SURFACE_TASKS = [
  ['composition', `Update note composition to editorial scale. OWN ONLY: src/features/canvas/composition.ts, tests/unit/redesign.test.ts (and new tests under tests/unit/composition-*.test.ts if useful). Read tokens.ts (just updated) and current composition.ts tests first.
Specs: note padding 16 uniformly (paddingX=paddingY=16); radius 14 (use radius.note from tokens or 14); gap 8; line-height 1.4-1.5; reading-scale titles 18-22:
- fragment: width clampInt(64 + title.length*9, 144, 232); padding 16; title 20/28 600 letterSpacing -0.3; maxTitleLines 2; surface 'ink' (no card) as before.
- prose: width 272; padding 16; gap 8; title 19/27 600; excerpt 16/24 400; maxTitleLines 3; maxExcerptLines 5; surface paper.
- heading: width 280; padding 16; gap 8; title 22/30 600; excerpt 15/23; maxTitleLines 3; maxExcerptLines 5.
- code: width 292; padding 16; gap 8; title 15/23 500 monospace; excerpt 14/22 monospace; maxTitleLines 6.
- media: width 288; padding 16; gap 6; title 18/26 500; excerpt 15/23; maxTitleLines 3; maxExcerptLines 4; mediaHeight 184 (prominent integrated preview).
Keep composition caching (WeakMap + LRU), all exports/types/shape identical (NoteComposition fields same names), canvasText behavior, splitMultilineParagraph. Update estimated heights automatically. Update tests/unit/redesign.test.ts expectations to the new spec (colors come from tokens agent; keep color assertions consistent with new tokens: canvas #FCFCFC, noteSurface #FFFFFF, noteHairline #E2E2E2, radius.note 14). Add assertions for prose width 272, padding 16, title 19/27 excerpt 16/24, mediaHeight 184. Run tests + typecheck.`],
  ['note-visual', `Polish note cards to editorial paper identity. OWN ONLY: src/features/canvas/NoteNode.tsx, src/features/canvas/CanvasSketchPreview.tsx, tests/unit/redesign.test.ts ONLY if note styling tests exist there (do not overwrite other agents' composition edits: coordinate by only editing note-node-related assertions if any; if unsure, report).
Read latest tokens/composition. Changes:
- Card surface: white noteSurface on #FCFCFC canvas, 1px noteHairline border, borderCurve continuous, radius comp.radius (14), padding 16 from composition. No heavy shadows.
- Selected state unmistakable: 2px accent border (instead of 1px), accentSoft tint fill, check badge 20px top-right with accent bg + onAccent check, keep accessibilityState selected. Targeted (connection target) similarly strong accent border 2px + accentSoft fill. Non-selected border noteHairline.
- Compact level: readable on screen: compactFont = max(comp.titleFontSize, 14 / max(0.34, zoom)) capped at comp.titleFontSize*1.6 so titles never smaller than ~14dp on screen; adjust compactLine/compactLines accordingly; hide meta/excerpt at compact (current behavior keeps title + maybe excerpt on multi-line; keep identity).
- Media/sketch: ensure preview fills media block with real contrast: CanvasSketchPreview stroke uses theme.colors.text (ink #171717 light / #F5F5F5 dark) not faint; give media block slight vertical rhythm; image contain no grey container.
- Selected badge/touch/long-press/haptics unchanged; keep memo/gesture/shared value perf untouched.
Typecheck + tests.`],
  ['edges-spatial', `Intelligent connectors + distributed ports. OWN ONLY: src/features/canvas/spatial.ts, src/features/canvas/layout.ts, src/features/canvas/EdgesLayer.tsx, tests/unit/canvas-layout.test.ts, tests/unit/spatial-canvas.test.ts, tests/unit/canvas-performance.test.ts (and new port tests in new file tests/unit/port-allocation.test.ts ok).
Read latest spatial/layout/EdgesLayer + tests + docs/DESIGN_REVIEW.md.
Deliver:
1. PORT ALLOCATION: upgrade allocateConnectorPorts so connections on the same side of a note distribute across the full face with breathing room, never clustering at one point: order by preferred target position (natural y/x) and spread evenly with spacing = clamp(usable/(n), 16..32 world units) centered on the face, bounded margin 18 from corners; when many (>6) connections on a side, use up to full usable span; keep deterministic edgeId tiebreak. Ensure buildCanvasRoutes/routeEdge actually use offsets for start/end anchor points (inspect current usage; currently offsets map may need wiring into anchor computation in routeEdge or buildCanvasRoutes — implement robustly; keep exports/signatures and existing options).
2. ENDPOINT DOTS: in EdgesLayer draw small connection port dots (radius ~3 world units, fill surface with connector border or solid connector) at each route endpoint on the note edge, hidden for suggestion/connect preview; subtle, not competing with notes. Keep world-coordinate batching and performance (dots can batch into one Path or use compact Circles; keep bounded).
3. EDGE WIDTH/COLOR/SELECTION per spec: normal connector ~1.25px screen-constant (vectorEffect non-scaling-stroke or width/zoom as existing), highlighted/focused/selected edge 2px screen-constant and accent color for focused/selected (focusedEdgeId / relation popover / selected notes related), normal connector #767676 (token connector) with slightly softer opacity at dense/compact levels; AI suggestion dashed accent + label chip remains, ensure dash pattern crisp; arrowheads open chevrons 8px only directed (existing); keep contradiction bar.
4. HIT TESTING: ensure connector tap tolerance gives 24-32dp effective width on screen (convert screen tolerance ~14-16 to world: tolerance/zoom) in nearestEdge/hitCanvasRoutes and callers in CanvasStage/useCanvasGestures if those callers are outside your ownership — only adjust spatial/layout APIs additively and report needed caller change if any (but prefer existing hitCanvasRoutes tolerance handling). Provide helper screenToleranceToWorld if needed.
5. EDGE SEPARATION/ROUTING: in layout.ts routeEdge, keep obstacle avoidance (clearance 14, cornerRadius 12), curves short control points 18-88, straight when bands overlap; add gentle lane separation for ports so lines leaving adjacent ports diverge cleanly (they already start at distinct anchors once offsets wired). For multi-edges between same pair dedup already; ensure parallel curved edges don't overlap by small offset if two edges share both endpoints? not needed.
6. Keep all exports backward compatible; update tests for new widths/ports/dots; add tests asserting 5 edges on one side produce 5 distinct spaced anchors >= 12 units apart within face bounds, and deterministic order. Typecheck + canvas tests.`],
  ['canvas-chrome', `Canvas chrome, empty state, floating panels -> calm coherent composition. OWN ONLY: src/features/canvas/screen/CanvasTopBar.tsx, CanvasOverlaysHost.tsx, CanvasMenuSheet.tsx, NoteContextMenu.tsx, NoteStatsSheet.tsx, CanvasSheets.tsx, src/components/FloatingPanel.tsx (only if needed, additive). Do NOT edit CanvasScreen.tsx/useCanvas*.ts (except none), CanvasOverlays.tsx (edges agent), NoteNode.
Read latest files + tokens.
Deliver:
- Top bar: replace circular bordered buttons look with bare, coherent icon controls consistent with composition: workspace name (when >1 spaces) as calm 17/24 600 text button with chevron; right side search + more as IconButton variant canvas/plain transparent with subtle pressed bg (keep 44/48 touch targets, accessibility labels/testIDs). Remove heavy circular borders by using variant="plain" or style transparent; ensure pressed feedback visible (Android ripple + iOS pressed bg). Keep status bar safe insets.
- Empty state: centered hint "Toca para escribir" as 19/27 medium text in text color-ish muted (keep calm), below it a secondary single-line discoverability hint in metadata muted: "Mantén pulsada una nota para conectar · pellizca para acercar" (or shorter) with maxWidth and centered; subtle entrance only (no decorative motion). Tapping still creates note; accessibility label updated. When notes exist, don't show hints.
- Floating cards (suggestion card, move pad, selection bar, hint chip): use FloatingPanel component (radius 14, surface white, noteHairline or controlBorder hairline, comfortable padding 16, maxWidth 520) with safe-area left/right already handled; unify visual language across all floating panels; busy overlay use BusyOverlay already.
- Suggestion card: make it read like reference: dashed blue line is on canvas; card has subtle "Sugerencia de IA" eyebrow (metadata/accent small + sparkle icon), note titles line, concise reason, accept/reject buttons with clear hierarchy (primary accent for accept "Conectar", ghost/secondary for reject "Descartar", plus "Siguiente" if more). Keep all existing callbacks/testID/a11y/live region; add no new required props.
- CanvasMenuSheet + NoteStatsSheet + NoteContextMenu: adopt SectionLabel/StatTile spacing polish and radius/card consistency; keep rows/testIDs; menu copy remains short.
- Selection bar: clear count + actions with FloatingPanel; Move pad: compact arrows consistent with 48/44 targets; ensure horizontal insets on landscape.
Typecheck + tests (canvas tests untouched, UI only).`],
  ['editor-render', `Editor reading/editing typography + pill toolbars + inline sketch integration. OWN ONLY: src/features/editor/MarkdownPreview.tsx, spanStyle.ts, liveMarkdown.ts, documentPresentation.ts, EditorToolbar.tsx, WritingBar.tsx, NativeMediaBlock.tsx, src/features/sketch/SketchPreview.tsx (for document inline sketch rendering contrast; do NOT edit CanvasSketchPreview.tsx or sketch/screen/*).
Read latest files + tokens + reference description.
Deliver:
1. Typography hierarchy in preview & live editor: H1 28/36 weight 700 letterSpacing -0.4; H2 22/30 600; H3 19/26 600; H4-H6 17/24 600; body 17/26; paragraph spacing 14-16 (generous reading rhythm); blockquote italic muted with hairline left rule 2px noteHairline paddingLeft 14; lists comfortable 6 gap; tasks 17/26 with Checkbox; code block surface subtle radius 10 padding 14 mono 14/22; inline code subtle bg radius 4 padding 2/4; links accent with underline subtle; highlight highlight bg; callout !/? accent styling readable; horizontal rule hairline noteHairline margin 20. Ensure MarkdownPreview and live spanStyle/liveMarkdown (headings live while typing in InlineMarkdownEditor active block) match: a typed # heading must show big while typing (update liveMarkdown/spanStyle span sizes/weights to the new scale; check inline markdown tests/snapshots and update honestly).
2. EditorToolbar redesign as floating pill matching reference: floating rounded container (surface #FFFFFF, border noteHairline, radius pill 28, paddingHorizontal 10/12, minHeight 52, subtle marginBottom 10, maxWidth 380/420, alignSelf center, no full-width top hairline, no heavy shadow). Keep all tools/actions/modes/testIDs/accessibility: primary row in 'tools' mode: Aa (Formato), image + paperclip as compact attach actions? Keep all existing actions but present them as icon buttons inside pill; Done as check; format mode scroll inside pill with chevron exit; media mode actions inside pill. Ensure 44/48 touch targets, Dynamic Type safe, active state accent, Android ripple. Keep props identical.
3. WritingBar redesign as floating pill: surface white, border noteHairline, radius 24, margin bottom, horizontal scroll chips, same commands; keep accessibility/announce/testIDs/behavior (tag fast path, debounce) untouched; close button inside pill right.
4. NativeMediaBlock + SketchPreview: integrated editorial media: no grey container; sketch renders borderless with ink stroke colors and higher contrast (stroke uses theme.colors.text via SketchPreview/SketchStage color? read SketchPreview; adjust props/styles only in owned files) at comfortable width (fill column, aspect preserved, min height 180-220), caption quiet metadata only if multiple; ensure selected state still clear (accent outline 2px) and resize handle accessible; images contain.
5. Keep all existing tests passing; update only owned tests if any (none expected); add new tests for liveMarkdown heading scale if pure. Typecheck + tests.`],
  ['editor-screen', `Editor screen chrome + relation link. OWN ONLY: src/app/nota/[id].tsx, src/features/editor/screen/EditorHeader.tsx, EditorBanners.tsx, EditorLoading.tsx, EditorFooterBar.tsx, NoteEditorBody.tsx, and NEW src/features/editor/screen/RelationLink.tsx if useful. Do NOT edit editor top-level files (editor-render owns them) or useNote*.ts/useEditor*.ts (read them; additive props optional only if compatible with existing wiring in nota/[id].tsx which you own).
Read latest files + reference description.
Deliver:
1. EditorHeader minimal like reference: back control (chevron-down/back arrow) + right: save status subtle small muted (only while saving/error; maybe show "Guardado" faded briefly? current shows Guardado persistent; keep subtle and calm, right-aligned before undo/redo), undo/redo icon buttons only when history, more icon. Keep all props/testIDs/a11y/announce. Remove extra visual noise.
2. EditorBanners + EditorLoading restyle to new tokens/radius hairline cards (keep a11y/progressbar/retry).
3. NoteEditorBody: content column maxWidth 720 padding 24 (existing) with top spacing 12-16 so title starts cleanly; after the editable content (in live editing mode when body has content) add quiet blue relation link row "Relacionar pensamientos ->" (use Icon arrow-right or chevron-right) that opens the connect sheet (pass new optional prop onConnect: () => void from [id].tsx -> actions.openConnect(); only render when not preview/source, body.trim().length > 0, and no sheet; pressable 44/48 min height, accessibilityRole button/label "Relacionar pensamientos"; pressing triggers same openConnect flow). Also render it in preview mode? Reference shows while editing; keep in live editing only (and source mode optional skip).
4. EditorFooterBar: ensure footer area wraps pill bars with padding (horizontal 12, bottom handled) and background transparent so floating pill floats over canvas instead of full-width hairline; when WritingBar active same. Do not change trigger/toolbar logic.
5. [id].tsx: wire onConnect prop, keep all existing sheets/dialogs/handlers/navigation; ensure background canvas token used.
Typecheck + tests.`],
  ['sketch-surfaces', `Sketch editor surfaces cohesion + readable sketch rendering. OWN ONLY: src/features/sketch/screen/SketchHeader.tsx, SketchToolsBar.tsx, SketchEditorScreen.tsx (layout/styles only, no behavior changes), src/features/sketch/screen/SketchPrecisionPanel.tsx if needed for surface styling, src/features/sketch/SketchPreview.tsx ONLY if editor-render did not touch? (editor-render owns SketchPreview.tsx — do NOT edit it). Own SketchHeader.tsx, SketchToolsBar.tsx, SketchEditorScreen.tsx only.
Read latest files + tokens.
Deliver:
- SketchHeader minimal coherent with editor: back, save status subtle, undo/redo, more; title calm; keep props/testIDs/a11y/announce.
- SketchToolsBar: floating pill style matching EditorToolbar (surface white, noteHairline border, radius 28, centered maxWidth, compact primary tools; 'Mas' sheet secondary tools remains); selected state clear (accent tint + check/badge), 44/48 targets, ripple; remove unnecessary divider lines; keep behavior/tools/testIDs.
- SketchEditorScreen: canvas background #FCFCFC (theme.colors.canvas), sheet surface white paper with hairline / subtle boundary if any; precision/element panels restyle to card surface radius 14 border noteHairline padding 16 matching FloatingPanel; export hidden view accessibility hidden stays; keep all logic/back chain/gestures untouched. Ensure keyboard insets/ScrollView unchanged.
Typecheck + tests.`],
  ['docs-design', `Document the Design Excellence direction + updated tokens. OWN ONLY: ../DESIGN.md (root L:\\PROJECTS\\BlocDeNotas\\DESIGN.md), docs/DESIGN_EXCELLENCE.md (new). No code edits.
Read docs/DESIGN_REVIEW.md, goal.txt, updated tokens.ts, composition.ts, and user directive: add a "Design Excellence" section to DESIGN.md (Spanish, concise) with:
- philosophy statement (blank sheet simplicity + spatial computing precision) adapted from user's brief;
- updated color/typography/shape specs actually implemented (light canvas #FCFCFC, note surface #FFFFFF, border #E2E2E2, text #171717, muted #666666, note radius 14, padding 16, title 18-22/body 16-17 line-height 1.4-1.5, connector 1.25/2dp selected, connection touch area 24-32dp, 44/48 targets, AA contrast) in front matter tokens if format allows (update front-matter colors/typography/rounded/spacing/components to match new values, preserving valid YAML) and prose section;
- spatial intelligence requirements (port allocation distribution, obstacle avoidance, edge separation, semantic zoom, aggregation, spatial hit testing, progressive disclosure);
- interaction table (tap note opens, long-press actions, drag move, pinch zoom, tap connection inspect/edit, drag connector create, multi-select actions, screen reader linear view, reduced motion);
- 8-dimension excellence rubric with proposed weights (usability 20, accessibility 20, performance/stability 20, visual precision 10, interaction quality 10, spatial coherence 10, native behavior 5, continuity/motion 5) and gate: critical a11y/stability/data integrity failures block approval;
- detail obsession checklist (optical alignment, radius consistency, no position jumps, meaningful haptics, camera/selection restoration, stable anchors while dragging, no zoom flicker, accidental action prevention, dense-graph stability).
docs/DESIGN_EXCELLENCE.md: implementation checklist mapping each spec to files/modules + current status + what still requires device verification. Spanish, concise, accurate to final code (read files). Report.`],
]

phase('Tokens')
const tokenResult = await agent(RULES + '\n\n' + TOKENS_TASK, { label: 'design:tokens', phase: 'Tokens', schema: REPORT })

phase('Surface')
const results = await parallel(SURFACE_TASKS.map(([key, task]) => () =>
  agent(RULES + '\n\nTASK: ' + task, { label: 'design:' + key, phase: 'Surface', schema: REPORT })
))
return { tokens: tokenResult, surface: results.map((r, i) => ({ key: SURFACE_TASKS[i][0], ...(r || {}) })) }
