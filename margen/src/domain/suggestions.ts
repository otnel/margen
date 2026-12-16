import type { Edge, EdgeType, Note, Suggestion } from './types';
import { newId } from './ids';
import { normalizeText } from './text';
import { isConnected } from './graph';

export const SUGGESTION_ENGINE = 'local-heuristica-v1';
export const MAX_SUGGESTIONS = 5;

const STOPWORDS = new Set(
  (
    'para como este esta esto estos estas esos esas sobre desde entre hasta cuando donde porque pero ellos ellas ' +
    'nosotros tengo tiene tienen hacer puede quiero una uno unos unas del las los que con por sin sus mas muy ser ' +
    'han hay fue son estan todo todos toda todas nota notas idea ideas algo solo tambien asi cada otro otra ' +
    'the and for with that this from have are was were will not you your about into over under'
  ).split(/\s+/).filter(Boolean),
);

/** Convierte texto en términos normalizados únicos, sin palabras vacías. */
export function extractTerms(text: string): string[] {
  const words = normalizeText(text).match(/[a-z0-9]{3,}/g) ?? [];
  const unique = new Set<string>();
  for (const word of words) {
    if (!STOPWORDS.has(word)) unique.add(word);
  }
  return [...unique].sort();
}

export interface ScoringResult {
  score: number;
  shared: string[];
}

export function scoreTerms(a: string[], b: string[]): ScoringResult {
  if (!a.length || !b.length) return { score: 0, shared: [] };
  const bSet = new Set(b);
  const shared = a.filter((t) => bSet.has(t));
  const score = shared.length / Math.sqrt(a.length * b.length);
  return { score, shared };
}

export interface SuggestionNoteInput {
  id: string;
  workspaceId: string;
  body: string;
  revision: number;
}

export interface SuggestionDraft {
  workspaceId: string;
  sourceId: string;
  targetId: string;
  type: EdgeType;
  directed: boolean;
  reason: string;
  engine: string;
  sourceRevision: number;
  targetRevision: number;
  score: number;
  sharedTerms: string[];
}

export interface GenerateSuggestionsInput {
  source: SuggestionNoteInput;
  candidates: SuggestionNoteInput[];
  existingEdges: Edge[];
  previousSuggestions?: Suggestion[];
  limit?: number;
}

/** Las sugerencias son simétricas: la clave no depende del orden origen/destino. */
function suggestionPairKey(a: string, b: string): string {
  return a < b ? `${a.length}:${a}:${b}` : `${b.length}:${b}:${a}`;
}

function rejectionIsCurrent(s: Suggestion, source: SuggestionNoteInput, candidate: SuggestionNoteInput): boolean {
  if (s.workspaceId !== source.workspaceId) return false;
  if (suggestionPairKey(s.sourceId, s.targetId) !== suggestionPairKey(source.id, candidate.id)) return false;
  if (s.sourceId === source.id) {
    return s.sourceRevision === source.revision && s.targetRevision === candidate.revision;
  }
  if (s.sourceId === candidate.id) {
    return s.sourceRevision === candidate.revision && s.targetRevision === source.revision;
  }
  return false;
}

export function buildSuggestionReason(sharedTerms: string[], words: string[]): string {
  const terms = sharedTerms.slice(0, 3).map((term, index) => {
    const original = words.find((w) => normalizeText(w) === term);
    return original ? original.toLowerCase() : term;
  });
  const list = terms.join(', ');
  return sharedTerms.length > 3 ? `Coinciden en: ${list} y más.` : `Coinciden en: ${list}.`;
}

/**
 * Sugerencias locales, deterministas y acotadas: solo notas existentes del mismo espacio,
 * sin conexiones ya confirmadas ni rechazos vigentes.
 */
export function generateSuggestions(input: GenerateSuggestionsInput): SuggestionDraft[] {
  const { source, candidates, existingEdges, previousSuggestions = [], limit = MAX_SUGGESTIONS } = input;
  const sourceTerms = extractTerms(source.body);
  if (!sourceTerms.length) return [];
  const seenTargets = new Set<string>();
  const drafts: SuggestionDraft[] = [];

  for (const candidate of candidates) {
    if (candidate.id === source.id) continue;
    if (candidate.workspaceId !== source.workspaceId) continue;
    if (seenTargets.has(candidate.id)) continue;
    if (isConnected(existingEdges, source.id, candidate.id)) continue;
    if (
      previousSuggestions.some(
        (s) =>
          s.status === 'pending' &&
          s.workspaceId === source.workspaceId &&
          suggestionPairKey(s.sourceId, s.targetId) === suggestionPairKey(source.id, candidate.id),
      )
    ) {
      continue;
    }
    const rejectedVigente = previousSuggestions.some(
      (s) => s.status === 'rejected' && rejectionIsCurrent(s, source, candidate),
    );
    if (rejectedVigente) continue;
    const candidateTerms = extractTerms(candidate.body);
    const { score, shared } = scoreTerms(sourceTerms, candidateTerms);
    if (!shared.length) continue;
    const qualifies = shared.length >= 2 || score >= 0.3;
    if (!qualifies) continue;
    seenTargets.add(candidate.id);
    drafts.push({
      workspaceId: source.workspaceId,
      sourceId: source.id,
      targetId: candidate.id,
      type: 'relacionada',
      directed: false,
      reason: buildSuggestionReason(shared, candidate.body.split(/\s+/)),
      engine: SUGGESTION_ENGINE,
      sourceRevision: source.revision,
      targetRevision: candidate.revision,
      score,
      sharedTerms: shared,
    });
  }

  drafts.sort((a, b) => b.score - a.score || a.targetId.localeCompare(b.targetId));
  return drafts.slice(0, limit);
}

export function draftToSuggestion(draft: SuggestionDraft, now = new Date().toISOString()): Suggestion {
  return {
    id: newId('sug'),
    workspaceId: draft.workspaceId,
    sourceId: draft.sourceId,
    targetId: draft.targetId,
    type: draft.type,
    directed: draft.directed,
    reason: draft.reason,
    engine: draft.engine,
    sourceRevision: draft.sourceRevision,
    targetRevision: draft.targetRevision,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
}

export type { Note };
