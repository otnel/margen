import type {
  Attachment,
  Edge,
  EdgeType,
  GeometryElement,
  Note,
  NoteWithPlacement,
  Suggestion,
  Workspace,
} from '@/domain/types';

export const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Row types & mappers
// ---------------------------------------------------------------------------

export interface WorkspaceRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  camera_x: number;
  camera_y: number;
  camera_z: number;
}

export interface NoteRow {
  id: string;
  workspace_id: string;
  body_format: string;
  body: string;
  preview: string;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface GraphNoteRow extends NoteRow {
  x: number;
  y: number;
  width: number;
  height: number;
  attachment_count: number;
  image_uri: string | null;
  sketch_count: number;
  sketch_attachment_id: string | null;
  sketch_updated_at: string | null;
}

export interface EdgeRow {
  id: string;
  workspace_id: string;
  source_id: string;
  target_id: string;
  type: string;
  directed: number;
  provenance: string;
  dedup_key: string;
  created_at: string;
}

export interface SuggestionRow {
  id: string;
  workspace_id: string;
  source_id: string;
  target_id: string;
  type: string;
  directed: number;
  reason: string;
  engine: string;
  source_revision: number;
  target_revision: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface AttachmentRow {
  id: string;
  workspace_id: string;
  note_id: string;
  kind: string;
  name: string;
  mime: string;
  size: number;
  sha256: string;
  local_uri: string;
  document_state: NonNullable<Attachment['documentState']>;
  alt_text: string;
  created_at: string;
}

export interface SketchRow {
  attachment_id: string;
  format_version: number;
  source_uri: string;
  preview_uri: string | null;
  width: number;
  height: number;
  updated_at: string;
}

export interface ElementRow {
  id: string;
  sketch_id: string;
  type: string;
  params_json: string;
  style_json: string;
  z: number;
  revision: number;
  created_at: string;
  updated_at: string;
}

export function mapWorkspace(row: WorkspaceRow): Workspace {
  return { id: row.id, name: row.name, createdAt: row.created_at, updatedAt: row.updated_at };
}

export function mapNote(row: NoteRow): Note {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    bodyFormat: 'markdown',
    body: row.body,
    preview: row.preview,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapGraphNote(row: GraphNoteRow): NoteWithPlacement {
  return {
    ...mapNote(row),
    placement: {
      noteId: row.id,
      workspaceId: row.workspace_id,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
    },
    attachmentCount: row.attachment_count,
    imageUri: row.image_uri,
    hasSketch: row.sketch_count > 0,
    sketchAttachmentId: row.sketch_attachment_id,
    sketchUpdatedAt: row.sketch_updated_at,
  };
}

export function mapEdge(row: EdgeRow): Edge {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceId: row.source_id,
    targetId: row.target_id,
    type: row.type as EdgeType,
    directed: row.directed === 1,
    provenance: row.provenance === 'sugerencia' ? 'sugerencia' : 'manual',
    createdAt: row.created_at,
  };
}

export function mapSuggestion(row: SuggestionRow): Suggestion {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceId: row.source_id,
    targetId: row.target_id,
    type: row.type as EdgeType,
    directed: row.directed === 1,
    reason: row.reason,
    engine: row.engine,
    sourceRevision: row.source_revision,
    targetRevision: row.target_revision,
    status: row.status as Suggestion['status'],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    noteId: row.note_id,
    kind: row.kind as Attachment['kind'],
    name: row.name,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
    localUri: row.local_uri,
    documentState: row.document_state,
    altText: row.alt_text,
    createdAt: row.created_at,
  };
}

/** Parametrización JSON de un elemento geométrico para `geometry_elements.params_json`. */
export function sketchGeometryParams(el: GeometryElement): Record<string, number> {
  if (el.type === 'segment') return { x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2 };
  if (el.type === 'circle') return { cx: el.cx, cy: el.cy, r: el.r };
  return { cx: el.cx, cy: el.cy, r: el.r, startRad: el.startRad, sweepRad: el.sweepRad };
}
