import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { deriveSummary } from '@/domain/text';
import { mediaToken, remapMediaReferences, restoreLegacyMediaLinks } from '@/domain/mediaTokens';
import { humanizeMediaTokens } from '@/domain/contextPack';
import { newId } from '@/domain/ids';
import { utf8Encode } from '@/domain/sha256';
import { strToU8 } from 'fflate';
import {
  buildContextPack,
  validateContextPack,
  type BuiltContextPack,
  type PackNoteInput,
  type PackScope,
  type ParsedContextPack,
} from '@/domain/contextPack';
import { createEmptySketch, sanitizeStroke, sketchToSvg, cloneSketch, type SvgOptions } from '@/domain/sketch';
import type { Attachment, Edge, GeometryElement, Note, Placement, SketchDocument, Stroke, Workspace } from '@/domain/types';
import {
  createWorkspace,
  getSketchRecord,
  listAllAttachmentsForWorkspace,
  listWorkspaces,
  loadWorkspaceGraph,
  restorePackData,
  type RestoreAttachmentInput,
} from '@/infrastructure/db/repository';
import {
  attachmentRelativePath,
  deleteRelativeFile,
  deleteWorkspaceDir,
  readBytes,
  readText,
  writeBytes,
  writeCacheExportFile,
  sketchSourceRelativePath,
} from '@/infrastructure/files/fileStore';
import { unzipPackBytes, zipPackFiles } from './zipService';

export const SKETCH_MIME = 'application/vnd.margen.sketch+json';

export interface ExportRequest {
  workspace: Workspace;
  scope: PackScope;
  noteIds: string[];
  excluded?: { id: string; reason: string }[];
}

export interface ExportResult extends BuiltContextPack {
  zipBytes: Uint8Array;
}

/** Carga desde almacenamiento las notas elegidas, sus adjuntos y bocetos combinados. */
export async function gatherPackNotes(workspaceId: string, noteIds: string[]): Promise<{ notes: PackNoteInput[]; edges: Edge[] }> {
  const graph = await loadWorkspaceGraph(workspaceId);
  const idSet = new Set(noteIds);
  const notes = graph.notes.filter((n) => idSet.has(n.id));
  if (notes.length !== idSet.size) {
    const missing = noteIds.filter((id) => !notes.some((n) => n.id === id));
    if (missing.length) throw new Error('Algunas notas seleccionadas ya no están disponibles.');
  }
  const allAttachments = await listAllAttachmentsForWorkspace(workspaceId);
  const byNote = new Map<string, Attachment[]>();
  for (const a of allAttachments) {
    if (!idSet.has(a.noteId)) continue;
    const list = byNote.get(a.noteId) ?? [];
    list.push(a);
    byNote.set(a.noteId, list);
  }
  const input: PackNoteInput[] = [];
  for (const note of notes) {
    const attachments = byNote.get(note.id) ?? [];
    const packedAttachments: PackNoteInput['attachments'] = [];
    for (const attachment of attachments) {
      if (attachment.kind === 'sketch') {
        const record = await getSketchRecord(attachment.id);
        if (!record || record.meta.sourceUri !== attachment.localUri) {
          throw new Error(`No se pudo cargar el boceto "${attachment.name}".`);
        }
        let strokes: Stroke[] = [];
        try {
          const raw = JSON.parse(await readText(record.meta.sourceUri));
          if (Array.isArray(raw?.strokes)) {
            strokes = raw.strokes.map((s: unknown, i: number) => sanitizeStroke(s, i)).filter((s: Stroke | null): s is Stroke => !!s);
          }
        } catch {
          throw new Error(`El archivo del boceto "${attachment.name}" está dañado.`);
        }
        const sketch: SketchDocument = {
          formatVersion: 1,
          width: record.meta.width,
          height: record.meta.height,
          strokes,
          elements: record.elements,
        };
        packedAttachments.push({ attachment, bytes: null, sketch });
      } else {
        const bytes = await readBytes(attachment.localUri);
        packedAttachments.push({ attachment, bytes });
      }
    }
    input.push({
      note: {
        id: note.id,
        workspaceId: note.workspaceId,
        bodyFormat: 'markdown',
        body: note.body,
        preview: note.preview,
        revision: note.revision,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      },
      placement: note.placement,
      attachments: packedAttachments,
    });
  }
  const edges = graph.edges.filter((e) => idSet.has(e.sourceId) && idSet.has(e.targetId));
  return { notes: input, edges };
}

export async function buildExport(request: ExportRequest): Promise<ExportResult> {
  const { notes, edges } = await gatherPackNotes(request.workspace.id, request.noteIds);
  const built = buildContextPack({
    workspace: request.workspace,
    scope: request.scope,
    notes,
    edges,
    excluded: request.excluded,
  });
  const zipBytes = zipPackFiles(built.files);
  return { ...built, zipBytes };
}

export async function shareBytes(bytes: Uint8Array, filename: string, mimeType: string, dialogTitle: string): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) throw new Error('Compartir no está disponible en este dispositivo.');
  const uri = await writeCacheExportFile(filename, bytes);
  await Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI: mimeType });
}

export async function shareContextPackZip(result: ExportResult, workspaceName: string): Promise<void> {
  const safe = workspaceName.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'espacio';
  await shareBytes(result.zipBytes, `margen-${safe}-context-pack.zip`, 'application/zip', 'Compartir contexto de Margen');
}

export async function shareMarkdown(result: ExportResult, workspaceName: string): Promise<void> {
  const safe = workspaceName.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'espacio';
  await shareBytes(utf8Encode(result.markdown), `margen-${safe}-contexto.md`, 'text/markdown', 'Compartir contexto en Markdown');
}

export async function copyMarkdownToClipboard(result: ExportResult): Promise<void> {
  await Clipboard.setStringAsync(result.markdown);
}

// ---------------------------------------------------------------------------
// Restauración de Context Pack como espacio nuevo (sin sobrescribir datos)
// ---------------------------------------------------------------------------

async function uniqueWorkspaceName(base: string): Promise<string> {
  const existing = await listWorkspaces();
  const names = new Set(existing.map((w) => w.name.toLowerCase()));
  const clean = base.replace(/\s+/g, ' ').trim().slice(0, 48) || 'Espacio importado';
  if (!names.has(clean.toLowerCase())) return clean;
  for (let i = 1; i < 100; i += 1) {
    const suffix = i === 1 ? ' (importado)' : ` (importado ${i})`;
    const candidate = (clean.slice(0, 60 - suffix.length) + suffix).trim();
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `${clean.slice(0, 45)} (${Date.now().toString(36)})`;
}

function remapSketch(doc: SketchDocument, note: string): SketchDocument {
  void note;
  const copy = cloneSketch(doc);
  copy.strokes = copy.strokes.map((s) => ({ ...s, id: newId('stroke') }));
  copy.elements = copy.elements.map((el) => ({ ...el, id: newId('geo') }));
  return copy;
}

export interface ImportResult {
  workspace: Workspace;
  notes: number;
  edges: number;
  attachments: number;
  sketches: number;
}

/** Valida el ZIP, remapea IDs y crea un espacio nuevo con archivos y base en orden seguro. */
export async function importContextPack(zipBytes: Uint8Array): Promise<ImportResult> {
  const unzipped = unzipPackBytes(zipBytes);
  if (!unzipped.ok) throw new Error(unzipped.error);
  const validation = validateContextPack(unzipped.files);
  if (!validation.ok) throw new Error(validation.error);
  const pack: ParsedContextPack = validation.pack;

  const workspaceId = newId('ws');
  const now = new Date().toISOString();
  const workspace: Workspace = {
    id: workspaceId,
    name: await uniqueWorkspaceName(pack.workspaceName),
    createdAt: now,
    updatedAt: now,
  };

  const noteIdMap = new Map<string, string>();
  for (const n of pack.notes) noteIdMap.set(n.id, newId('note'));

  const attachmentIdMap = new Map(pack.attachments.map(a => [a.id, newId('att')]));
  const notes: { note: Note; placement: Placement }[] = [];
  for (const item of pack.notes) {
    const newNoteId = noteIdMap.get(item.id)!;
    const owned = pack.manifest.attachments.filter(a => a.noteId === item.id);
    const ids = new Map(owned.map(a => [a.id, attachmentIdMap.get(a.id)!]));
    const links = new Map(owned.map(a => [humanizeMediaTokens(mediaToken(a.id), new Map([[a.id, a]])), mediaToken(attachmentIdMap.get(a.id)!)]));
    const restoredBody = item.sourceBody !== undefined
      ? remapMediaReferences(item.sourceBody, ids)
      : restoreLegacyMediaLinks(remapMediaReferences(item.body, ids), links);
    const { excerpt } = deriveSummary(restoredBody);
    notes.push({
      note: {
        id: newNoteId,
        workspaceId,
        bodyFormat: 'markdown',
        body: restoredBody,
        preview: excerpt,
        revision: item.revision,
        createdAt: now,
        updatedAt: now,
      },
      placement: {
        noteId: newNoteId,
        workspaceId,
        x: item.placement.x,
        y: item.placement.y,
        width: item.placement.width,
        height: item.placement.height,
      },
    });
  }

  const edges: Edge[] = pack.edges.map((e) => ({
    id: newId('edge'),
    workspaceId,
    sourceId: noteIdMap.get(e.sourceId)!,
    targetId: noteIdMap.get(e.targetId)!,
    type: e.type,
    directed: e.directed,
    provenance: e.provenance,
    createdAt: now,
  }));

  const stagedPaths: string[] = [];
  const attachments: RestoreAttachmentInput[] = [];
  try {
    for (const item of pack.attachments) {
      const newAttId = attachmentIdMap.get(item.id)!;
      const newNoteId = noteIdMap.get(item.noteId)!;
      if (item.kind === 'sketch') {
        const sourceDoc = item.sketch ?? createEmptySketch();
        const remapped = remapSketch(sourceDoc, newNoteId);
        // Remapear también ids dentro de los elementos ya remapeados por remapSketch.
        const relPath = sketchSourceRelativePath(workspaceId, newAttId);
        const jsonBytes = strToU8(JSON.stringify(remapped, null, 2));
        const written = await writeBytes(relPath, jsonBytes);
        stagedPaths.push(relPath);
        const attachment: Attachment = {
          id: newAttId,
          workspaceId,
          noteId: newNoteId,
          kind: 'sketch',
          name: item.name,
          mime: item.mime || SKETCH_MIME,
          size: written.size,
          sha256: written.sha256,
          localUri: relPath,
          altText: '',
          createdAt: now,
        };
        attachments.push({
          attachment,
          sketch: {
            meta: {
              formatVersion: 1,
              sourceUri: relPath,
              previewUri: null,
              width: remapped.width,
              height: remapped.height,
              updatedAt: now,
            },
            elements: remapped.elements.map((el) => ({ ...el })),
          },
        });
      } else {
        const original = pack.manifest.attachments.find((a) => a.id === item.id);
        const dot = original?.path.lastIndexOf('.') ?? -1;
        let ext = dot >= 0 ? original!.path.slice(dot + 1).toLowerCase() : 'bin';
        if (!/^[a-z0-9]{1,10}$/.test(ext)) ext = 'bin';
        const relPath = attachmentRelativePath(workspaceId, newAttId, ext);
        const written = await writeBytes(relPath, item.bytes);
        stagedPaths.push(relPath);
        attachments.push({
          attachment: {
            id: newAttId,
            workspaceId,
            noteId: newNoteId,
            kind: item.kind,
            name: item.name,
            mime: item.mime,
            size: written.size,
            sha256: written.sha256,
            localUri: relPath,
            altText: '',
            createdAt: now,
          },
        });
      }
    }

    await restorePackData({ workspace, notes, edges, attachments });
  } catch (error) {
    for (const p of stagedPaths) deleteRelativeFile(p);
    deleteWorkspaceDir(workspaceId);
    throw error;
  }

  return {
    workspace,
    notes: notes.length,
    edges: edges.length,
    attachments: attachments.length,
    sketches: attachments.filter((a) => a.attachment.kind === 'sketch').length,
  };
}

export function sketchPreviewSvg(doc: SketchDocument, options?: SvgOptions): string {
  return sketchToSvg(doc, options);
}

// Reexportaciones usadas por pantallas
export { createWorkspace };
export type { GeometryElement, Workspace };
