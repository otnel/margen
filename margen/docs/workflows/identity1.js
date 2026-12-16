export const meta = {
  name: 'margen-identity-1',
  description: 'Identity wave 1: thinking lenses domain, detach-thought domain + editor UI, note natures',
  phases: [{ title: 'Identity' }],
}

const R = `Margen at L:\\PROJECTS\\BlocDeNotas\\margen (cwd margen/). Read ../DESIGN.md, docs/DESIGN_EXCELLENCE.md, docs/IDENTITY_EXPLORATION.md (if present) and current code first.
Minimal editorial design, Spanish UI (tu), tokens only, no new deps, accessible (44/48, VoiceOver/TalkBack, Dynamic Type, reduced motion), performant. STRICT file ownership — only edit assigned files (other agents run concurrently). Keep existing exports/props backward compatible. Read LATEST files before editing. Run npm run typecheck + relevant bun tests (ignore errors ONLY in unowned files). No repo-wide formatters. Return concise structured report.`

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
    key: 'lenses-domain',
    prompt: R + `

TASK: Pure domain for "Lentes de pensamiento" (perception modes, never move notes/content). OWN ONLY: NEW src/features/lenses/lensPresentation.ts and NEW tests/unit/lens-presentation.test.ts. Do NOT edit other files.
Read domain/types.ts, domain/knowledge.ts, domain/graph.ts, domain/text.ts, canvas/screen/useCanvasScene.ts (for available inputs).
Deliver:
- Types/constants:
  export type LensId = 'explorar' | 'preguntar' | 'relacionar' | 'recordar' | 'enfocar';
  export const LENS_ORDER: readonly LensId[] = ['explorar','preguntar','relacionar','recordar','enfocar'];
  export interface LensMeta { id: LensId; label: string; description: string; icon: 'eye'|'question'? — use existing IconName strings that exist in components/Icon.tsx (check! e.g. 'eye','compass','link','clock','fit' or 'lasso'); pick valid IconName. }
  export const LENS_META: Record<LensId, LensMeta> with Spanish labels: Explorar («Todas las ideas y sus relaciones»), Preguntar («Preguntas abiertas»), Relacionar («Ideas conectadas y sus enlaces»), Recordar («Pensamientos antiguos»), Enfocar («Una idea y su entorno»).
- Pure evaluator:
  export interface LensInput { lens: LensId; notes: readonly NoteWithPlacement[]; edges: readonly Edge[]; selectedIds?: ReadonlySet<string>; now?: number; }
  export interface LensResult { lens: LensId; highlightedNoteIds: ReadonlySet<string>; highlightedEdgeIds: ReadonlySet<string>; highlightedCount: number; totalCount: number; hint: string | null; }
  export function evaluateLens(input: LensInput): LensResult
  Rules:
  * explorar: all notes highlighted, all edges highlighted; hint null.
  * preguntar: detect open-question notes from body without code false positives: first meaningful line trimmed ends with '?' OR starts with '? ' callout OR (parsed title via deriveSummary/parseMarkdown ends with '?'); exclude empty/code-only. Highlight matching notes + edges whose BOTH endpoints are highlighted (optional; choose edges incident to highlighted? Prefer both endpoints highlighted so question-to-question relationships stand out; if none, no edges). hint null or if 0: 'Sin preguntas abiertas'.
  * relacionar: notes with at least one connection in drawn graph (manual edges + reference links via canvasEdges(notes, edges)); highlight those notes, all edges of drawn graph; hint if 0 'Sin conexiones todavía'.
  * recordar: use note.updatedAt/createdAt (fields on Note) vs now (default Date.now()); highlight notes not updated in the last 7 days (now - ts >= 7d); if none qualify, deterministically highlight oldest ~25% (at least 1 if notes non-empty) sorted by updatedAt asc then id; highlight edges incident to highlighted notes? Choose edges whose both endpoints highlighted or none; be deterministic. hint like 'N pensamientos antiguos'.
  * enfocar: focus set = selectedIds if non-empty. If empty, hint 'Selecciona una nota para enfocar' and highlight none (edges none). Else highlight selected notes + direct neighbors via drawn edges (canvasEdges(notes, edges)), edges incident to selected notes (or connecting within set); hint null.
  * All sets deterministic; never mutate inputs; O(N+E) using maps/sets; cache reference links only once (canvasEdges).
- Helper: export function lensActiveOn(lens: LensId, result: LensResult, id: string): boolean? optional. Keep API minimal.
- Tests: all lens modes, empty graph, question edge cases ('¿...?', '? Pregunta', callout '? texto', heading '# ¿Por qué?', code with ?, plain statement), relacionar manual+reference+mutual via canvasEdges, recordar old vs fallback quartile with fixed now, enfocar single/multi selection/neighbors, determinism & no mutation, O(N) sanity. Run bun test + typecheck. Report exact API + chosen icons.`
  },
  {
    key: 'detach-domain',
    prompt: R + `

TASK: Pure domain for "Desprender pensamiento" (extract selected phrase into a new linked note, original untouched). OWN ONLY: NEW src/features/editor/detachThought.ts and NEW tests/unit/detach-thought.test.ts. Do NOT edit other files.
Read domain/knowledge.ts (noteLink, noteLinks), domain/text.ts (deriveTitle, truncate), domain/markdown.ts, existing markdown tests style.
Deliver exact API:
export interface DetachedThought { body: string; fragment: string; sourceTitle: string; }
export function buildDetachedThought(selectedText: string, source: { id: string; body: string }): DetachedThought | null
export function detachedPlacement(sourcePlacement: { x: number; y: number; width?: number; height?: number }, sourceWidth?: number): { x: number; y: number }
Rules:
- buildDetachedThought: trim selectedText and normalize CRLF to source/consistent LF; return null if empty after trim or too short? Allow single word? Keep >=1 non-space char; normalize excessive blank lines; fragment preserved verbatim (internal newlines kept, outer whitespace trimmed). sourceTitle from deriveTitle(source.body) or 'Nota'. body = fragment + blank line + quiet reference line referencing the source note via noteLink(source) so the derived graph shows a directional reference from new note to source AND the fragment's origin is traceable. Suggested reference line format: '— Desprendido de ' + noteLink(source) (single line block; noteLink yields [title](nota://id)). Ensure remapNoteLinks/pack restore handles it (standard markdown link). Escape/trim sourceTitle handled by noteLink. Keep Markdown valid even if fragment ends with heading/list/code: ensure blank line separation so the reference is its own paragraph; if fragment ends in an unclosed code fence? Do not alter fragment semantics; simply join with '\\n\\n' + reference; acceptable documented edge (tests).
- detachedPlacement: place new note to the right of source with gap 48 world units: x = source.x + (sourceWidth ?? source.width ?? 272) + 48, y = source.y; finite number guards. (Collision resolution happens in UI via findFreeSpot if available; keep this pure.)
- Tests: normal text, multi-line, leading/trailing spaces, CRLF, empty/whitespace null, fragment containing markdown/links/emoji offsets, source title sanitization, reference link id preserved, placement finite with defaults & explicit width. Run tests + typecheck. Report API.`
  },
  {
    key: 'detach-ui',
    prompt: R + `

TASK: Editor UI for "Desprender pensamiento": when the user has a non-empty text selection, offer a quiet contextual action to extract it into a new note linked back to source. OWN ONLY: src/app/nota/[id].tsx, src/features/editor/screen/EditorFooterBar.tsx, useNoteEditorHandlers.ts, NoteMenuSheet.tsx, NEW src/features/editor/screen/DetachActionBar.tsx, NEW tests if pure (or none). Do NOT edit other files; another agent is creating src/features/editor/detachThought.ts concurrently with EXACT API:
  import { buildDetachedThought, detachedPlacement } from '@/features/editor/detachThought';
  buildDetachedThought(selectedText: string, source: { id: string; body: string }): { body: string; fragment: string; sourceTitle: string } | null
  detachedPlacement(sourcePlacement: { x: number; y: number; width?: number; height?: number }, sourceWidth?: number): { x: number; y: number }
Assume module will exist; do not create/edit it.
Read latest [id].tsx, EditorFooterBar, useNoteEditorHandlers, useNoteDocument, NoteMenuSheet, SearchSheet/Connect flow, repository saveNote/getNoteWithPlacement, components (useToast showToast supports actionLabel/onAction; useDialog; Icon Button).
Deliver:
1. Selection detection: doc.cursor {start,end} with start !== end and body slice non-empty trimmed; show DetachActionBar ONLY in live editing mode (!previewMode && !sourceMode && !ui.sheet && !ui.tag && !trigger && !ui.formatOpen && !media.selectedMedia) when selection exists. Place bar floating above footer: pill matching WritingBar style (surface white, noteHairline border, radius 24, paddingHorizontal 12, marginBottom 10, centered maxWidth 420) with primary accent action icon 'expand'/'copy'? label 'Desprender en nota nueva' (button, 44/48, accessibilityLabel + hint 'Crea una nota nueva con el texto seleccionado y una referencia a esta nota'), plus quiet secondary close/deselect? (optional: 'Cancelar' dismisses by collapsing selection not trivial; keep single action only for calm minimalism; maybe show fragment preview truncated 1 line muted). Also keep keyboard/Android back behavior: hardware back does not need extra entry unless bar blocks; bar is non-modal.
2. In NoteMenuSheet (non-preview) add quiet row 'Desprender selección en nota nueva' when selection exists (accessibility alternative without pill; description 'Crea una nota enlazada con el fragmento seleccionado'). Need prop hasSelection/onDetachSelection additive; wire in [id].tsx.
3. Handler detachSelection in useNoteEditorHandlers (or [id].tsx):
   - guard empty/selection; capture selected text from doc.body slice(cursor.start,cursor.end) (doc has body/cursor refs); flushSave() first (must not lose text); return if fail.
   - source meta: need note body/id/title; placement: load current placement via getNoteWithPlacement(noteId) (or doc placement if exposed) to compute detachedPlacement; fallback {x:0,y:0}; optionally resolve overlap using findFreeSpot with workspace notes? Avoid loading whole graph; simple +48 offset acceptable, or check overlap if placement record available. Use newId('note'), saveNote({ id, workspaceId, body: thought.body, initialPlacement:{...} }) — inspect exact SaveNoteInput signature in repositories/notes.ts and match (may include placement fields / initialPlacement). Ensure source note saved/ensured before creating link (link is just note://id text so no DB FK needed).
   - On success: haptics.success() (not on destructive), showToast('Pensamiento desprendido.', { actionLabel:'Abrir', onAction: () => router.push({ pathname:'/nota/[id]', params:{ id: newId, workspaceId, origen:'nota' }}) }); keep user on original note (original intact). On error: inline actionError / showToast error; never lose text.
   - Optional: dismiss selection? Keep selection; bar remains; avoid double-create on rapid taps with busy guard ref; show busy state in bar.
4. Footer layout: ensure DetachActionBar sits cleanly with EditorFooterBar/pill; no double bottom inset; keep other modes intact.
5. Accessibility: announce action availability? bar is button with label/hint; after detach toast announced by Toast provider; menu row accessible.
Typecheck + relevant tests. Report API props added.`
  },
  {
    key: 'note-natures',
    prompt: R + `

TASK: Distinguish note natures in composition + NoteNode: question and quote (plus preserve list structure) without turning everything into identical cards. OWN ONLY: src/features/canvas/composition.ts, src/features/canvas/NoteNode.tsx, tests/unit/redesign.test.ts (only composition/note-nature assertions; be careful other agents may have touched it earlier — read latest), NEW tests/unit/note-natures.test.ts.
Read latest composition.ts, NoteNode.tsx, tokens.ts, redesign.test.ts.
Deliver:
1. composition.ts: add additive optional field(s) to NoteComposition:
   - nature: 'standard' | 'question' | 'quote' | 'list' (or optional nature?: ... to keep literal object tests compatible? Tests use toMatchObject/fields: adding required field may break strict toEqual in redesign; prefer REQUIRED? Check tests; safer additive required field and update owned tests; if other unowned tests toEqual full object, check via grep before deciding -> choose optional nature? Better required explicit with updates to owned tests only; inspect tests referencing composeNote toEqual. If unowned tests do exact toEqual, make it optional and still set always.)
   - Add quote styling hints: italicTitle?: boolean (true for quote nature) and subtle marker?: '?' | null (question nature).
   Detection (deterministic, code-block safe):
   * quote: first meaningful block starts with '>' (blockquote) → nature 'quote'; quote notes keep surface paper, italicize title/excerpt (set italic flags used by NoteNode), maybe narrower width? Keep width 272/prose; title weight 500 italic, letterSpacing 0.
   * question: not quote; first meaningful line ends with '?' OR starts with '? ' callout OR heading/prose title ends with '?' → nature 'question'; marker '?'.
   * list: first meaningful line matches list/task marker (-,*,+,1., - [ ]) → nature 'list'; keep structured lines (canvasText already renders markers); maybe slightly tighter title weight 500.
   * else standard.
   Ensure deriveSummary/displayTitle/displayExcerpt unchanged for existing behavior; only visual flags/widths adjust. Keep cache validity (body determines nature already part of key; no cache change needed).
2. NoteNode.tsx: apply nature visuals minimally & editorially:
   - quote: title/excerpt italic (fontStyle: 'italic'), subtle left rule 2px noteHairline with paddingLeft 10 inside card (or keep padding and add small quote bar) — no decorative emoji/quotes. Ensure geometry height estimation unaffected (padding stays 16; adding left rule inside content reduces inner width slightly? Implement with borderLeftWidth 2 + paddingLeft 10 on text container; keep composition widths/tests stable? Height estimate might underestimate; keep simple: italic + slightly muted text without extra padding to avoid layout mismatch, or update estimated innerWidth? Prefer italic + letterSpacing 0 no padding change.)
   - question: discreet '?' glyph in muted color, weight 600, ~17px, positioned top-right inside padding (absolute top 12 right 14, pointerEvents none, accessible hidden), hidden when selected check badge is shown at same spot? Check badge top-right overlaps; place '?' top-right and check badge slightly left? Or put '?' leading before title in muted color? "signo de interrogación discreto": leading muted '?' in a small accent? Keep absolute top-right only when !selected && !targeted; check badge when selected. Add to a11yLabel? Title already includes '?'.
   - list: keep current rendering; maybe render list item lines with subtle bullet indent already from canvasText; optional small weight tweak.
   - Compact mode: question marker still visible? Keep marker in compact too if not selected.
   - Selected/targeted states unchanged.
3. Update redesign.test.ts expectations if nature field added to exact objects; add note-natures tests: classification of question ('¿...?', '? Pregunta', '# ¿Por qué?'), quote ('> Cita\ntexto'), list ('- uno\n- dos', '- [ ] tarea'), standard, code block with '?' not question, quote+question precedence (quote wins? decide & test). Typecheck + tests.`
  },
]

phase('Identity')
const results = await parallel(T.map(t => () =>
  agent(t.prompt, { label: 'identity:' + t.key, phase: 'Identity', schema: REPORT })
))
return results.map((r, i) => ({ key: T[i].key, ...(r || {}) }))
