export const meta = {
  name: 'margen-identity-2',
  description: 'Identity wave 2: thinking lenses canvas UI (scene + chrome), visual continuity note open transition',
  phases: [{ title: 'Identity2' }],
}

const R = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, docs/DESIGN_EXCELLENCE.md, docs/IDENTITY_EXPLORATION.md and latest code first.
Minimal editorial design, Spanish UI (tu), tokens only, no new deps, accessible (44/48, VoiceOver/TalkBack, Dynamic Type, reduced motion), performant. STRICT file ownership — only edit assigned files (other agents run concurrently). Keep exports/props compatible. Read LATEST files. Run npm run typecheck + relevant bun tests (ignore errors ONLY in unowned files). No repo-wide formatters. Return structured report.`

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
  {
    key: 'lens-scene',
    prompt: R + `

TASK: Thinking lenses — scene emphasis integration. OWN ONLY: src/features/canvas/screen/useCanvasState.ts, src/features/canvas/screen/useCanvasScene.ts, src/features/canvas/screen/CanvasStage.tsx, src/features/canvas/screen/types.ts, src/features/canvas/NoteNode.tsx, src/features/canvas/EdgesLayer.tsx, NEW tests optional. Do NOT edit CanvasScreen.tsx, CanvasTopBar.tsx, CanvasSheets.tsx, CanvasOverlaysHost.tsx, useCanvasSession.ts, useCanvasActions.ts, or lens domain.
Read latest files + src/features/lenses/lensPresentation.ts exact API: LensId, LENS_META, evaluateLens({lens, notes, edges, selectedIds, now}), LensResult { lens, highlightedNoteIds, highlightedEdgeIds, highlightedCount, totalCount, hint }.
Deliver (contract for chrome agent working in parallel):
1. useCanvasState: add 'lens: LensId' state initialized 'explorar' and 'setLens: (lens: LensId) => void' (stable useCallback). Include in CanvasState type. Reset lens to 'explorar' in the existing resetTransient/reset function (used on workspace switch/load) — inspect useCanvasState reset helper; do not change other state semantics.
2. useCanvasScene: compute lensResult = useMemo(() => evaluateLens({ lens, notes, edges: drawnEdges, selectedIds, now: Date.now() }), [lens, notes, drawnEdges, selectedIds]); expose 'lensResult' on returned scene object (also lens is available via state). Cheap O(N+E); no SQL. Ensure no interference with visibility routing/budgets.
3. CanvasStage: pass lens emphasis to NoteNode and EdgesLayer:
   - NoteNode new optional additive prop 'lensState?: 'highlight' | 'muted' | 'normal'' default 'normal'. Compute in CanvasStage: if lensResult.lens === 'explorar' → 'normal'; else highlightedNoteIds.has(note.id) → 'highlight'; else 'muted'. Also always keep selected/targeted/moving/located priority visuals (highlight state must not override selection).
   - EdgesLayer new optional additive props: 'lensActive?: boolean' and 'lensHighlightIds?: ReadonlySet<string> | null'. In EdgesLayer styledRoutes: determine lensHighlighted = lensActive && lensHighlightIds?.has(edge.id). Visual rules: if focused/highlightIds selected → existing accent 2px; else if lensHighlighted → accent color, width 1.5, opacity 1; else if lensActive → normal color width 1.25, opacity 0.18 (recede); else existing connectorVisual. Keep memo/batch keys include lens state so batches update correctly; keep perf (no per-frame work; memoized). Dots/markers follow batch color/opacity (already) — ensure lens highlight dots/arrows accent too via styled color.
4. NoteNode lens visuals (accessibility-safe, no contrast loss):
   - 'highlight': non-selected non-targeted note gets borderColor c.accent, borderWidth 1.5 (selected keeps 2px + tint + check badge), background stays c.noteSurface; keep question/quote/list visuals.
   - 'muted': background c.subtle (light) / c.subtle dark; border c.noteHairline; text colors unchanged (contrast preserved); no opacity change on text. Selected/targeted overrides muted (existing selection styles win).
   - Keep compact mode; a11y label/hint optionally mention lens? Add optional accessibilityHint suffix? Keep simple: accessibilityState unchanged; maybe add accessibilityHint 'Atenuada por la lente activa' when muted? Optional.
5. Typecheck + canvas tests. Report exact props/contract so chrome wiring matches.`
  },
  {
    key: 'lens-chrome',
    prompt: R + `

TASK: Thinking lenses — canvas chrome + selection UI. OWN ONLY: NEW src/features/canvas/screen/LensControl.tsx, src/features/canvas/screen/CanvasTopBar.tsx, src/features/canvas/screen/CanvasSheets.tsx, src/features/canvas/screen/CanvasScreen.tsx, src/features/canvas/screen/CanvasOverlaysHost.tsx. Do NOT edit scene/state/NoteNode/EdgesLayer (another agent adds lens state + lensResult in parallel).
Read latest files + src/features/lenses/lensPresentation.ts API (LensId, LENS_ORDER, LENS_META with label/description/icon, evaluateLens result shape). Contract from scene agent: CanvasState gets lens: LensId + setLens(lens); scene gets lensResult: LensResult.
Deliver:
1. NEW LensControl.tsx exports:
   - LensPill({ lens, result, onPress, disabled? }): compact top-bar chip: shows lens icon + label (e.g. 'Explorar' or 'Preguntar') + when active (lens !== 'explorar') a muted count like '3/10'; subtle styling matching top bar bare controls: pill radius pill, surface/transparent bg (canvas top bar now opaque canvas background; chip subtle border noteHairline or transparent with pressed bg), minHeight 44/48, accessibilityRole button, accessibilityLabel e.g. 'Lente de pensamiento: Preguntar. 3 de 10 notas destacadas. Cambiar lente' / 'Lente: Explorar. Cambiar lente', accessibilityHint; pressed feedback + ripple. Active lens uses accent text/icon + subtle accentSoft background + controlBorder/accent hairline (non-color-only via count text).
   - LensSheet({ visible, lens, result, onSelect, onClose }): Sheet title 'Lentes de pensamiento' with intro line short ('Cambia cómo miras el espacio sin mover tus notas.') and 5 RadioRow options (from components/RadioRow) in a View accessibilityRole="radiogroup" accessibilityLabel; each row label LENS_META[label], description LENS_META.description; selected = current lens; onPress onSelect(id). Show result hint row when lens !== 'explorar': e.g. result.hint || '\${result.highlightedCount} de \${result.totalCount} notas destacadas'; quiet metadata text + Button 'Mostrar todo' (ghost) when active to reset to 'explorar'. RadioRow already accessible; row min heights 44/48.
2. CanvasTopBar: accept props lens, lensHighlightCount, lensTotal, onOpenLens; render LensPill at LEFT (before workspace button when multiple workspaces; keep workspace button; adjust max width calc accordingly); keep search/more right; maintain empty-space flex; accessible.
3. Canvas screen/state wiring: CanvasScreen reads state.lens, state.setLens, scene.lensResult; add 'lenses' to SheetName type? types.ts owned by scene agent — do NOT edit types.ts; instead handle lens sheet with local state in CanvasScreen (const [lensSheet, setLensSheet] = useState(false)) and render LensSheet directly in CanvasScreen (no need to touch CanvasSheets) OR pass optional; simplest: render LensSheet in CanvasScreen with visible={lensSheet} onClose={()=>setLensSheet(false)} onSelect={(id)=>{ setLens(id); announce(...); haptics.selection(); setLensSheet(false); }}. Use useAnnounceChange for active lens summary (coalesce): e.g. active: 'Lente Preguntar. 3 de 10 notas destacadas.' + result.hint when present. Haptics selection on change only.
   Pass lens props to CanvasTopBar; pass onOpenLens={() => setLensSheet(true)}.
   Ensure back priority (handleHardwareBack) closes lens sheet? LensSheet is a Modal (Sheet) which handles Android back via onRequestClose; hardware back handler in CanvasScreen checks busy/noteMenu etc. — add lensSheet? Sheet visible is modal so hardware back should close it via Modal onRequestClose; ensure hardware back priority does not override? Existing handleHardwareBack returns false when nothing else, which could exit app before Modal onRequestClose? On Android Modal consumes back itself; fine, but check ordering: if lensSheet true return true after closing? Add explicit: if (lensSheet) { setLensSheet(false); return true; } before others? Actually topmost should win: put first. Also Escape key handler close lensSheet.
4. Lens hint chip: in CanvasOverlaysHost (or CanvasScreen overlay) when lens active and result.hint (e.g. 'Selecciona una nota para enfocar', 'Sin preguntas abiertas') show a discreet FloatingPanel-like pill near top under top bar (safe area, centered, maxWidth 480) with lens label + hint and a quiet 'Salir' action button (resets setLens('explorar')); accessibleLiveRegion polite + useAnnounceChange once; don't show when sheet open; ensure it doesn't block canvas taps (only panel area). Also when lens active without hint maybe show nothing extra (pill count in top bar suffices). Add optional props to CanvasOverlaysHost (lens, lensHint, onExitLens?) additive; render with existing FloatingPanel/theme tokens. Keep safe-area left/right.
5. Selection interplay for Enfocar: evaluateLens uses selectedIds (already passed). When lens==='enfocar' and no selection, hint appears; user tapping a note opens it (normal behavior) unless selectionMode; maybe to make Enfocar easy, when lens === 'enfocar' and user hasn't selected, tapping a note should still open; user can long-press/select? Selecting via long-press menu is available. Add in hint 'Mantén pulsada una nota y elige Seleccionar para enfocarla' if simple; use domain hint or override? Prefer domain hint plus hint chip. Keep behavior unchanged.
6. Typecheck + relevant tests; report props added to CanvasTopBar/CanvasOverlaysHost.`
  },
  {
    key: 'visual-continuity',
    prompt: R + `

TASK: Visual continuity opening a note from canvas: note expands from its canvas position into the editor (and back returns to original camera/position, already persisted). OWN ONLY: src/features/canvas/screen/useCanvasActions.ts, src/app/nota/[id].tsx, NEW src/features/editor/screen/enterTransition.ts (pure math + tests) and NEW tests/unit/enter-transition.test.ts. Do NOT edit other files.
Read latest useCanvasActions.ts (openNote), nota/[id].tsx, useCanvasCamera/useCanvasScene contracts, layout rectForNote, camera coords (screen = world*z + camera.x/y; camera.x/y are pan offsets), reduceMotion hook. Note: detach-ui agent just edited [id].tsx; read latest.
Deliver:
1. enterTransition.ts pure helper:
   export interface OriginRect { x: number; y: number; w: number; h: number }
   export interface ScreenFrame { width: number; height: number }
   export function parseOriginRect(params: { originX?: string; originY?: string; originW?: string; originH?: string }): OriginRect | null (finite, w/h>0, clamp reasonable)
   export function originTransform(origin: OriginRect, screen: ScreenFrame): { translateX: number; translateY: number; scaleX: number; scaleY: number } — transform that maps full-screen content to the origin rectangle (scaleX = origin.w/screen.width, scaleY = origin.h/screen.height, translate so origin center aligns to origin rect center relative to screen center; document coordinate convention: React Native transform origin center; translate applied before/after scale — define exactly and test with known values; e.g. scale around center then translate = (originCenterX - screenCenterX), similarly y).
   export function clampOriginForAnimation(origin: OriginRect): OriginRect maybe not needed.
   Tests: parse valid/invalid/missing/nan; originTransform center/sides math; identity when origin equals full screen; scale invariants.
2. useCanvasActions openNote: compute origin screen rect for the note before navigating: use rectForNote(note, level?) with camera state (get camera from useCanvasCamera passed? inspect useCanvasActions signature; it receives camera object with getCameraState or camX/camY/camZ shared values; use current camera values) and route push params { id, workspaceId, origen?, originX, originY, originW, originH } (keep existing params, additive strings rounded). Ensure other callers unaffected; openNote used from sheets/tools too (origin rect computed with current camera fine). If camera unavailable skip params.
3. [id].tsx: read origin params via params; wrap screen content (the main View containing header/banners/body/footer, NOT sheets modals) in Animated.View with enter animation: shared value progress 0→1 on mount via withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }) unless reduceMotion (progress=1 immediate); animated style: opacity = 0.4 + 0.6*p? (smooth fade) and transform [{ translateX: (1-p)*tx }, { translateY: (1-p)*ty }, { scaleX: 1 + (sx-1)*(1-p) }, { scaleY: 1 + (sy-1)*(1-p) }] using originTransform(origin, {width,height} from useWindowDimensions). If no valid origin or reduceMotion, render without animation (no wrapper cost or identity). Must not affect keyboard avoiding/layout, autoFocus, or modal sheets. Make sure transform doesn't cause content clipped by root overflow (overflow visible on wrapper? ensure parent flex1). Keep accessibility unaffected (animation decorative). On unmount no work needed.
4. Verify typecheck + new tests + editor tests. Report params added and behavior. Do not attempt shared-element library; this is a lightweight continuity approximation.`
  },
]

phase('Identity2')
const results = await parallel(T.map(t => () =>
  agent(t.prompt, { label: 'identity2:' + t.key, phase: 'Identity2', schema: REPORT })
))
return results.map((r, i) => ({ key: T[i].key, ...(r || {}) }))
