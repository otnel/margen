import { describe, expect, test } from 'bun:test';
import { canonicalEdgeEndpoints, createEdge, edgeDedupKey, isConnected, connectionCounts, describeEdge } from '../../src/domain/graph';
import { extractTerms, generateSuggestions, draftToSuggestion } from '../../src/domain/suggestions';
import type { Edge } from '../../src/domain/types';

describe('grafo', () => {
  test('simétricas ordenan extremos y dirigidas conservan dirección', () => {
    const sym = canonicalEdgeEndpoints('relacionada', 'b', 'a');
    expect(sym).toEqual({ sourceId: 'a', targetId: 'b', directed: false });
    const dir = canonicalEdgeEndpoints('dependencia', 'b', 'a');
    expect(dir).toEqual({ sourceId: 'b', targetId: 'a', directed: true });
    expect(edgeDedupKey('relacionada', 'a', 'b')).toBe(edgeDedupKey('relacionada', 'b', 'a'));
    expect(edgeDedupKey('dependencia', 'a', 'b')).not.toBe(edgeDedupKey('dependencia', 'b', 'a'));
  });
  test('rechaza auto-conexión y tipo desconocido', () => {
    expect(() => createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'a', type: 'relacionada' })).toThrow();
    expect(() => createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'inventada' as never })).toThrow();
  });
  test('conteo y descripción', () => {
    const e1 = createEdge({ id: 'e1', workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'pregunta' });
    const e2 = createEdge({ id: 'e2', workspaceId: 'w', sourceId: 'c', targetId: 'a', type: 'complemento' });
    expect(isConnected([e1, e2], 'b', 'a')).toBe(true);
    expect(connectionCounts([e1, e2]).get('a')).toBe(2);
    const titles = new Map([['a', 'Nota A'], ['b', 'Nota B']]);
    expect(describeEdge(e1, titles)).toBe('Nota A → Nota B (Pregunta)');
  });
});

describe('sugerencias locales', () => {
  const base = { workspaceId: 'w', revision: 1 };
  test('extrae términos sin palabras vacías ni acentos', () => {
    expect(extractTerms('Ideas sobre la MEMORIA y el aprendizaje')).toEqual(['aprendizaje', 'idear', 'memoria'].filter((t) => t !== 'idear'));
  });
  test('propone solo notas del mismo espacio, no conectadas y con coincidencia', () => {
    const source = { ...base, id: 'a', body: 'Ideas sobre memoria y aprendizaje' };
    const candidates = [
      { ...base, id: 'b', body: 'Aprendizaje y repaso espaciado' },
      { ...base, id: 'c', body: 'Receta de cocina con tomate' },
      { ...base, id: 'd', body: 'Memoria y aprendizaje en el aula', workspaceId: 'otro' },
    ];
    const drafts = generateSuggestions({ source, candidates, existingEdges: [] });
    expect(drafts.map((d) => d.targetId)).toEqual(['b']);
    expect(drafts[0].reason).toContain('aprendizaje');
    expect(drafts[0].engine).toBe('local-heuristica-v1');
    expect(drafts[0].directed).toBe(false);
  });
  test('excluye conexiones existentes, pendientes y rechazos vigentes', () => {
    const source = { ...base, id: 'a', body: 'memoria aprendizaje repaso' };
    const candidates = [
      { ...base, id: 'b', body: 'memoria aprendizaje' },
      { ...base, id: 'c', body: 'memoria aprendizaje repaso' },
      { ...base, id: 'd', body: 'memoria aprendizaje repaso' },
      { ...base, id: 'e', body: 'memoria aprendizaje repaso' },
    ];
    const edges = [createEdge({ workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'relacionada' })] as Edge[];
    const pending = draftToSuggestion(generateSuggestions({ source, candidates: [candidates[1]], existingEdges: [] })[0]);
    const rejected = { ...draftToSuggestion(generateSuggestions({ source, candidates: [candidates[2]], existingEdges: [] })[0]), status: 'rejected' as const };
    const drafts = generateSuggestions({ source, candidates, existingEdges: edges, previousSuggestions: [pending, rejected] });
    expect(drafts.map((d) => d.targetId)).toEqual(['e']);
    // Si la nota cambia de revisión, el rechazo deja de estar vigente.
    const changedSource = { ...source, revision: 2 };
    const drafts2 = generateSuggestions({ source: changedSource, candidates: [candidates[2], candidates[3]], existingEdges: [], previousSuggestions: [rejected] });
    expect(drafts2.map((d) => d.targetId)).toEqual(['d', 'e']);
  });
  test('limita a 5 propuestas', () => {
    const source = { ...base, id: 'a', body: 'memoria aprendizaje repaso constancia foco' };
    const candidates = Array.from({ length: 8 }, (_, i) => ({ ...base, id: 'n' + i, body: 'memoria aprendizaje repaso constancia foco ' + i }));
    expect(generateSuggestions({ source, candidates, existingEdges: [] }).length).toBe(5);
  });
});
