export const meta = {
  name: 'margen-design-research',
  description: 'Web research: Apple HIG, Material 3, WCAG 2.2, spatial note UX patterns, RN/Expo smoothness; synthesize actionable Margen guidelines',
  phases: [
    { title: 'Research' },
    { title: 'Synthesize' },
  ],
}

const RULES = `You are researching for Margen, a minimal local-first spatial note-taking app (Expo SDK 58 / RN 0.88 / Reanimated 4 / RNGH 3, SQLite) at L:\\PROJECTS\\BlocDeNotas\\margen. Vision: blank-sheet simplicity + spatial-computing precision; editorial minimalism; calm; direct manipulation; interactive margin; thinking lenses; quiet intelligence.
Use WebSearch and WebFetch to consult CURRENT official guidelines and high-quality references. Prefer official sources (developer.apple.com, developer.android.com, m3.material.io, w3.org, docs.expo.dev, reactnative.dev, shopify.github.io/react-native-skia, software-mansion.github.io). Verify facts from fetched pages; do not rely on memory. Cite exact URLs for every claim/recommendation.
Return concrete, actionable rules (not generic fluff), tailored to Margen's screens (canvas, note editor, sketch editor, sheets/dialogs, tools) and current stack. Keep Spanish for user-facing copy examples, but the document can be Spanish (preferred) with technical terms in English.
STRICT ownership: only write your assigned docs/research/*.md file (create docs/research dir via Write path if needed). No code edits. Other agents run concurrently.`

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    file: { type: 'string' },
    topRecommendations: { type: 'array', items: { type: 'string' } },
    sources: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'file', 'topRecommendations', 'sources'],
}

const TASKS = [
  {
    key: 'apple-hig',
    prompt: RULES + `

TASK: Apple Human Interface Guidelines research for iOS/iPadOS. Write docs/research/apple-hig.md.
Research and extract concrete, current guidance for:
- Gestures & direct manipulation on canvas (tap, drag, long-press context menu, pinch zoom, pan, drag-and-drop detach thought, undo, edge swipe/back, accidental activation avoidance).
- Contextual menus / popovers vs sheets vs alerts; when each is appropriate; menu item ordering/destructive actions; haptics usage (when/when not).
- Haptics & feedback (UIImpactFeedbackGenerator patterns, system haptic setting respect, meaningful haptics only).
- Accessibility: VoiceOver focus order/modality, accessibility actions/rotor, Dynamic Type (allowFontScaling, maxFontSizeMultiplier guidance), Reduce Motion, Reduce Transparency, contrast, 44pt targets, Switch Control.
- Typography & layout: system fonts, SF Pro usage, fluid columns, iPad multitasking/split view, safe areas, landscape, pointer/keyboard.
- Visual continuity & transitions: shared element-like continuity, zoom/expand from card to detail, interruption handling, spring duration guidance, respecting Reduce Motion.
- Spatial/creative apps guidance: Freeform/Notes-like canvas patterns, zoomable content, progressive disclosure, content-first chrome.
Format: sections with numbered actionable rules (imperative: "Usar...", "Evitar..."), each tied to Margen surface (lienzo/editor/boceto/hojas), plus a short "checklist verificable" and "fuentes" with official URLs. Target ~150-220 lines. Do not invent quotes; cite URLs.`,
  },
  {
    key: 'material-android',
    prompt: RULES + `

TASK: Android / Material 3 & platform conventions research. Write docs/research/material-android.md.
Research current official guidance for:
- Material 3 motion system (easing & duration tokens, spatial vs effects motion, emphasized transitions, shared axis / container transform equivalents for note->editor), and how to implement with Reanimated 4 without jank.
- Touch targets 48dp, touch feedback (ripple vs state layer), long-press/context menus conventions, bottom sheets & dialogs M3, navigation/back (predictive back, edge-to-edge Android 15/16, navigationBarTranslucent), keyboard/IME insets.
- Typography scale, large screens/foldables (window size classes), adaptive layouts, safe areas, gesture navigation insets.
- Android haptics (performAndroidHapticsAsync, system setting, HapticFeedbackConstants mapping).
- Accessibility (TalkBack focus/roles/state, font scaling 200%, color contrast, reduced motion, content descriptions, accessibility live regions, custom actions).
- Canvas/drawing apps conventions (stylus, palm rejection, pan/zoom, toolbar placement), floating pill vs M3 expressive.
Format: numbered actionable rules mapped to Margen surfaces (lienzo/editor/boceto/hojas), checklist verificable, fuentes oficiales con URLs. ~150-220 lines.`,
  },
  {
    key: 'wcag-a11y',
    prompt: RULES + `

TASK: Accessibility standard research: WCAG 2.2 AA, WCAG2ICT, mobile/screen-reader patterns. Write docs/research/wcag-accessibility.md.
Research official W3C/other standards and extract actionable requirements for Margen:
- Contrast (1.4.3, 1.4.11), non-text contrast, focus appearance (2.4.11/2.4.13), target size (2.5.8 minimum 24 vs our 44/48), dragging movements (2.5.7 single pointer alternative), pointer cancellation, label in name, status messages, timing/pausing (toasts with undo), reduced motion.
- Screen reader navigation for a 2D spatial graph: accessible linear/outline alternative, headings, list semantics, custom actions, focus management in modal/popovers, announcing live changes without spam (coalescing), keyboard interaction & focus restoration, virtual cursor and canvas.
- Cognitive accessibility: consistency, sensory characteristics, error prevention/confirmation, undo; progressive disclosure without hiding essential actions.
- Math/graph data tables, canvas alternatives, multi-select semantics, long descriptions for sketches/images (alt text editing).
- Testing protocol: VoiceOver iOS, TalkBack Android, keyboard/Switch Control, 200% text, contrast verification, automated tooling limits.
Format: numbered actionable rules mapped to Margen surfaces (canvas, editor, sketch, dialogs, export), a11y acceptance checklist, and official source URLs. ~150-220 lines.`,
  },
  {
    key: 'spatial-ux',
    prompt: RULES + `

TASK: Spatial canvas, note-taking, knowledge tools and quiet AI UX research. Write docs/research/spatial-note-ux.md.
Use web research (product teardown articles, design engineering blogs, papers/HCI, official docs, app store descriptions, credible reviews) to extract patterns from best-in-class tools: Apple Freeform/Notes, Miro, FigJam/Whimsical, Heptabase, Obsidian Canvas, Scrintal, Kosmik, Muse, Craft, Logseq/Notion, Napkin, Endel/calm tech. Focus on:
- Infinite canvas interaction: semantic zoom levels, progressive disclosure, edge routing/ports avoiding clutter, clustering/constellations, minimap or not, frame/regions without rigid folders, selection/multi-select, keyboard shortcuts, discoverability of gestures, onboarding hints.
- Note/document composition: content-driven shapes/typographic fragments vs uniform cards; inline drawing/sketch with text; margin notes; backlinks; block/linked references; templates; writing calm.
- Thought detachment / transclusion / block references: how products implement extract-to-new-note with back-reference, split/merge, daily notes, tags vs folders.
- Thinking lenses / views (filter & emphasis without moving spatial content): focus mode, graph filters, tag lenses, recency/old-thought resurfacing, question tracking.
- Peripheral intelligence patterns: contextual suggestions in margins/edges, distinguishability of AI suggestions, accept/reject flows, no chat dominance, trust/privacy.
- What to avoid (feature bloat, modal dialogs, graph hairballs, hidden gestures, AI noise).
Output: patterns table (pattern, what makes it satisfying, source URL), 10-15 concrete opportunities for Margen aligned with minimalism and current architecture (canvas/screen, editor, domain), plus anti-patterns and references. ~150-220 lines. Cite URLs.`,
  },
  {
    key: 'rn-smoothness',
    prompt: RULES + `

TASK: React Native / Expo smoothness & performance research. Write docs/research/rn-expo-smoothness.md.
Research official Expo SDK 58 / React Native 0.88 / Reanimated 4 / Gesture Handler 3 / react-native-screens docs, performance guides, and community best practices:
- Frame budget & jank: UI thread worklets, avoiding JS re-renders per gesture/keystroke, useAnimatedProps/useAnimatedStyle, shared values, runOnJS costs, worklet rules, React Compiler/memoization, FlatList/Memory.
- Gesture handling: RNGH 3 composition (Race/Simultaneous/Exclusive), pan/pinch/tap/long-press tuning, touch slop/minDistance, velocity/dismiss, conflicts with ScrollView/TextInput/keyboard, pointer events.
- Lists & large data: FlashList vs FlatList (Expo compatible), windowing, getItemLayout, keys, avoiding nested VirtualizedList; SQLite pagination/keyset, FTS performance.
- SVG performance in RN: viewport-bounded surfaces, batching paths, vectorEffect non-scaling-stroke, avoiding per-frame string building, when Skia is warranted vs SVG.
- Animations: Reanimated layout animations, entering/exiting shared transitions, withSpring/withTiming configs, reduce motion, avoiding layout thrash.
- Startup & storage: Expo Router startup, splash handling, SQLite WAL/transactions, file IO off JS thread, image caching (expo-image).
- Measurement: Flipper/React DevTools, perf monitor, Systrace/Perfetto, JS frame logs, custom p95 instrumentation without logging content; benchmarks in bun for pure logic.
Output: prioritized actionable checklist for Margen (with code-pattern do/don't snippets), pitfalls, measurement plan, official URLs. ~150-220 lines.`,
  },
]

phase('Research')
const results = await parallel(TASKS.map(t => () =>
  agent(t.prompt, { label: 'research:' + t.key, phase: 'Research', schema: REPORT })
))

phase('Synthesize')
const files = results.filter(Boolean).map(r => r.file).join(', ')
const synthPrompt = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen. Read all research docs just written (${files || 'docs/research/*.md'}) plus ../DESIGN.md, docs/DESIGN_EXCELLENCE.md, docs/DESIGN_REVIEW.md, docs/ACCESSIBILITY_AUDIT.md, docs/PLATFORM_AUDIT.md, docs/PERFORMANCE_AUDIT.md, docs/IDENTITY_EXPLORATION.md if present.
Write docs/RESEARCH_GUIDELINES.md (new; own ONLY this file) — a focused, prioritized, actionable synthesis for Margen (Spanish, ~180-260 lines):
1) 12-20 non-negotiable rules (grouped: Visual/Editorial, Motion & Haptics, Spatial canvas & connectors, Writing & interactive margin, Accessibility, Android/iOS native behavior, Performance, Quiet AI) — each rule imperative + concrete implementation note tied to real files/modules in margen/src.
2) Interaction specs table: tap/long-press/drag/pinch/double-tap/selection/detach thought/lenses/undo/haptics — expected behavior on iOS vs Android + accessible alternative + reduced motion behavior.
3) Motion tokens proposal (durations/easings for spatial vs effects; spring configs) compatible with Reanimated 4 and respecting reduce motion.
4) Performance budgets & measurement plan (frame time, tap->editor, save p95, search p95, SVG rules, list windows).
5) Checklist for 'obsessively beautiful & smooth' acceptance per surface (canvas, editor, sketch, sheets, empty states, error states, dark mode, Dynamic Type 200%, landscape/tablet).
6) Anti-patterns to prohibit in Margen.
Use only claims supported by the research docs; include a short 'Fuentes clave' list of URLs. No code edits. Return structured report.`
const synth = await agent(synthPrompt, { label: 'research:synthesize', phase: 'Synthesize', schema: REPORT })

return { studies: results.map((r, i) => ({ key: TASKS[i].key, ...(r || {}) })), synthesis: synth }
