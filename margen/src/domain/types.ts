// Modelo de dominio de Margen. Independiente de React Native y de la persistencia.

export type BodyFormat = 'markdown';

export interface CameraState {
  x: number;
  y: number;
  z: number;
}

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  workspaceId: string;
  bodyFormat: BodyFormat;
  body: string;
  preview: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Placement {
  noteId: string;
  workspaceId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NoteWithPlacement extends Note {
  placement: Placement;
  attachmentCount: number;
  imageUri?: string | null;
  hasSketch?: boolean;
  sketchAttachmentId?: string | null;
  sketchUpdatedAt?: string | null;
}

export const EDGE_TYPE_VALUES = [
  'relacionada',
  'complemento',
  'continuacion',
  'dependencia',
  'contradiccion',
  'pregunta',
] as const;

export type EdgeType = (typeof EDGE_TYPE_VALUES)[number];

export interface Edge {
  id: string;
  workspaceId: string;
  sourceId: string;
  targetId: string;
  type: EdgeType;
  directed: boolean;
  provenance: 'manual' | 'sugerencia';
  createdAt: string;
}

export type SuggestionStatus = 'pending' | 'accepted' | 'rejected';

export interface Suggestion {
  id: string;
  workspaceId: string;
  sourceId: string;
  targetId: string;
  type: EdgeType;
  directed: boolean;
  reason: string;
  engine: string;
  sourceRevision: number;
  targetRevision: number;
  status: SuggestionStatus;
  createdAt: string;
  updatedAt: string;
}

export type AttachmentKind = 'image' | 'file' | 'sketch';

export type AttachmentDocumentState = 'pending' | 'active' | 'detached';

export interface Attachment {
  /** Local retention state; old packs/fixtures may omit it. */
  documentState?: AttachmentDocumentState;
  id: string;
  workspaceId: string;
  noteId: string;
  kind: AttachmentKind;
  name: string;
  mime: string;
  size: number;
  sha256: string;
  /** Ruta relativa dentro de la carpeta de datos de Margen. */
  localUri: string;
  altText: string;
  createdAt: string;
}

export interface SketchMeta {
  attachmentId: string;
  formatVersion: number;
  sourceUri: string;
  previewUri: string | null;
  width: number;
  height: number;
  updatedAt: string;
}

export interface StrokePoint {
  x: number;
  y: number;
  /** Presión 0..1. 0.5 cuando el hardware no la reporta. */
  p: number;
}

export interface Stroke {
  id: string;
  color: string;
  /** Ancho base en unidades del documento. */
  width: number;
  points: StrokePoint[];
}

export interface SegmentElement {
  id: string;
  type: 'segment';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CircleElement {
  id: string;
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface ArcElement {
  id: string;
  type: 'arc';
  cx: number;
  cy: number;
  r: number;
  /** Radianes. 0 apunta a +x; los ángulos positivos avanzan en sentido horario en pantalla (y hacia abajo). */
  startRad: number;
  /** Barrido firmado en radianes, distinto de cero, |sweepRad| <= 2π. */
  sweepRad: number;
}

export type GeometryElement = SegmentElement | CircleElement | ArcElement;

export interface SketchDocument {
  formatVersion: 1;
  width: number;
  height: number;
  strokes: Stroke[];
  elements: GeometryElement[];
}
