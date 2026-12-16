import { EDGE_TYPE_VALUES, type Edge, type EdgeType } from './types';
import { newId } from './ids';
import type { CanvasEdge } from './knowledge';

export interface EdgeTypeInfo {
  type: EdgeType;
  label: string;
  directed: boolean;
  description: string;
}

export const EDGE_TYPE_INFO: Record<EdgeType, EdgeTypeInfo> = {
  relacionada: {
    type: 'relacionada',
    label: 'Relacionada',
    directed: false,
    description: 'Conexión sin dirección entre dos ideas.',
  },
  complemento: {
    type: 'complemento',
    label: 'Complemento',
    directed: false,
    description: 'Dos notas que se completan entre sí.',
  },
  contradiccion: {
    type: 'contradiccion',
    label: 'Contradicción',
    directed: false,
    description: 'Dos notas que sostienen ideas opuestas.',
  },
  continuacion: {
    type: 'continuacion',
    label: 'Continuación',
    directed: true,
    description: 'La nota de origen continúa en la nota de destino.',
  },
  dependencia: {
    type: 'dependencia',
    label: 'Dependencia',
    directed: true,
    description: 'La nota de origen depende de la nota de destino.',
  },
  pregunta: {
    type: 'pregunta',
    label: 'Pregunta',
    directed: true,
    description: 'La nota de origen pregunta sobre la nota de destino.',
  },
};

export const EDGE_TYPE_ORDER: EdgeType[] = [...EDGE_TYPE_VALUES];

/** Busca el tipo solo entre propiedades propias; rechaza claves heredadas como `toString` o `__proto__`. */
function edgeTypeInfo(type: unknown): EdgeTypeInfo | undefined {
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(EDGE_TYPE_INFO, type)) {
    return undefined;
  }
  return (EDGE_TYPE_INFO as Record<string, EdgeTypeInfo>)[type];
}

export function isEdgeType(value: unknown): value is EdgeType {
  return typeof value === 'string' && (EDGE_TYPE_VALUES as readonly string[]).includes(value);
}

export interface CanonicalEndpoints {
  sourceId: string;
  targetId: string;
  directed: boolean;
}

/**
 * Las relaciones simétricas ordenan sus extremos para deduplicar;
 * las dirigidas conservan origen y destino.
 */
export function canonicalEdgeEndpoints(type: EdgeType, sourceId: string, targetId: string): CanonicalEndpoints {
  if (!sourceId || !targetId) throw new Error('La conexión necesita dos notas.');
  if (sourceId === targetId) throw new Error('Una nota no puede conectarse consigo misma.');
  const info = edgeTypeInfo(type);
  if (!info) throw new Error('Tipo de conexión desconocido.');
  if (!info.directed) {
    const [a, b] = sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
    return { sourceId: a, targetId: b, directed: false };
  }
  return { sourceId, targetId, directed: true };
}

export function edgeDedupKey(type: EdgeType, sourceId: string, targetId: string): string {
  const c = canonicalEdgeEndpoints(type, sourceId, targetId);
  return c.directed ? `d:${c.sourceId}:${c.targetId}` : `u:${c.sourceId}:${c.targetId}`;
}

export interface CreateEdgeInput {
  workspaceId: string;
  sourceId: string;
  targetId: string;
  type: EdgeType;
  provenance?: Edge['provenance'];
  createdAt?: string;
  id?: string;
}

export function createEdge(input: CreateEdgeInput): Edge {
  const c = canonicalEdgeEndpoints(input.type, input.sourceId, input.targetId);
  return {
    id: input.id ?? newId('edge'),
    workspaceId: input.workspaceId,
    sourceId: c.sourceId,
    targetId: c.targetId,
    type: input.type,
    directed: c.directed,
    provenance: input.provenance ?? 'manual',
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
}

export function edgeLinks(edge: Edge, noteId: string): boolean {
  return edge.sourceId === noteId || edge.targetId === noteId;
}

export function otherEnd(edge: Edge, noteId: string): string {
  return edge.sourceId === noteId ? edge.targetId : edge.sourceId;
}

/** true si ya existe cualquier relación (sin importar tipo) entre ambas notas. */
export function isConnected(edges: Edge[], a: string, b: string): boolean {
  return edges.some(
    (e) =>
      (e.sourceId === a && e.targetId === b) ||
      (e.sourceId === b && e.targetId === a),
  );
}

export function edgesForNote(edges: Edge[], noteId: string): Edge[] {
  return edges.filter((e) => edgeLinks(e, noteId));
}

export function connectionCounts(edges: Edge[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const edge of edges) {
    counts.set(edge.sourceId, (counts.get(edge.sourceId) ?? 0) + 1);
    // Una auto-conexión cuenta una sola vez, igual que toolsPresentation.
    if (edge.targetId !== edge.sourceId) {
      counts.set(edge.targetId, (counts.get(edge.targetId) ?? 0) + 1);
    }
  }
  return counts;
}

/** Describe una arista en texto legible usando títulos de nota y dirección natural. */
export function describeEdge(edge: CanvasEdge, titles: Map<string, string>): string {
  const source = titles.get(edge.sourceId) ?? 'Nota';
  const target = titles.get(edge.targetId) ?? 'Nota';
  if (edge.reference === 'mutual') return `${source} y ${target} se enlazan entre sí`;
  if (edge.reference) return `${source} enlaza a ${target}`;
  const label = edgeTypeInfo(edge.type)?.label ?? edge.type;
  return edge.directed
    ? `De ${source} a ${target} (${label})`
    : `Enlace mutuo: ${source} y ${target} (${label})`;
}
