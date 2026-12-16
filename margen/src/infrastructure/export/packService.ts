import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { deriveSummary } from '@/domain/text';
import { remapNoteLinks } from '@/domain/knowledge';
import { findMediaRanges, mediaToken, remapMediaReferences, restoreLegacyMediaLinks } from '@/domain/mediaTokens';
import { newId } from '@/domain/ids';
import { utf8Encode } from '@/domain/sha256';
import { strToU8 } from 'fflate';
import {
  buildContextPack,
  ContextPackBuildError,
  humanizeMediaTokens,
  MAX_PACK_TOTAL_BYTES,
  PACK_LIMIT_MESSAGES,
  preflightPackSize,
  shareUtiForMimeType,
  throwIfPackAborted,
  utf8ByteLength,
  validateContextPack,
  type BuiltContextPack,
  type ManifestAttachmentEntry,
  type PackNoteInput,
  type PackScope,
  type ParsedContextPack,
} from '@/domain/contextPack';
import { createEmptySketch, sketchToSvg, cloneSketch, type SvgOptions } from '@/domain/sketch';
import type { Attachment, Edge, GeometryElement, Note, Placement, SketchDocument, Workspace } from '@/domain/types';
import {
  createWorkspace,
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
  writeBytes,
  writeCacheExportFile,
  sketchSourceRelativePath,
} from '@/infrastructure/files/fileStore';
import { loadSketchForEdit } from '@/application/attachments';
import { MAX_PACK_ZIP_BYTES, unzipPackBytes, zipPackFiles } from './zipService';

export { PackAbortError, isPackAbortError, throwIfPackAborted } from '@/domain/contextPack';

export const SKETCH_MIME = 'application/vnd.margen.sketch+json';

export type PackPhase = 'collect' | 'read' | 'build' | 'zip' | 'extract' | 'validate' | 'write' | 'restore';

export type PackProgressCallback = (done: number, total: number, phase: PackPhase) => void;

export interface PackOperationOptions {
  signal?: AbortSignal;
  onProgress?: PackProgressCallback;
}

function report(options: PackOperationOptions | undefined, done: number, total: number, phase: PackPhase): void {
  try {
    options?.onProgress?.(done, total, phase);
  } catch {
    // Un callback de interfaz nunca debe interrumpir ni dejar escrituras parciales.
  }
}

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
export async function gatherPackNotes(
  workspaceId: string,
  noteIds: string[],
  options: PackOperationOptions = {},
): Promise<{ notes: PackNoteInput[]; edges: Edge[] }> {
  const { signal } = options;
  throwIfPackAborted(signal);
  report(options, 0, 1, 'collect');
  const graph = await loadWorkspaceGraph(workspaceId);
  throwIfPackAborted(signal);
  report(options, 1, 1, 'collect');
  const idSet = new Set(noteIds);
  const notes = graph.notes.filter((n) => idSet.has(n.id));
  const foundIds = new Set(notes.map((n) => n.id));
  if (foundIds.size !== idSet.size) {
    const missing = noteIds.filter((id) => !foundIds.has(id));
    if (missing.length) throw new Error('Algunas notas seleccionadas ya no están disponibles.');
  }
  const allAttachments = await listAllAttachmentsForWorkspace(workspaceId);
  throwIfPackAborted(signal);
  const relevantAttachments = allAttachments.filter((a) => idSet.has(a.noteId));
  const byNote = new Map<string, Attachment[]>();
  for (const a of relevantAttachments) {
    const list = byNote.get(a.noteId) ?? [];
    list.push(a);
    byNote.set(a.noteId, list);
  }

  // Comprobación ligera antes de leer adjuntos desde disco.
  let noteBytes = 0;
  let sourceBodies = 0;
  let sourceBytes = 0;
  let sketches = 0;
  let binaryAttachments = 0;
  let metadataBytes = 0;
  for (const note of notes) {
    const bytes = utf8ByteLength(note.body);
    noteBytes += bytes;
    if (findMediaRanges(note.body).length > 0) {
      sourceBodies += 1;
      sourceBytes += bytes;
    }
  }
  for (const a of relevantAttachments) {
    if (Number.isFinite(a.size) && a.size > 0) metadataBytes += a.size;
    if (a.kind === 'sketch') sketches += 1;
    else binaryAttachments += 1;
  }
  const preflight = preflightPackSize({
    notes: notes.length,
    binaryAttachments,
    sketches,
    sourceBodies,
    knownBytes: noteBytes + metadataBytes,
    sourceBytes,
  });
  if (!preflight.ok) {
    throw new ContextPackBuildError(preflight.code ?? 'invalid_input', preflight.error ?? 'El paquete excede los límites permitidos.');
  }

  const input: PackNoteInput[] = [];
  const totalAttachments = relevantAttachments.length;
  let done = 0;
  let readBinaryBytes = 0;
  report(options, 0, totalAttachments, 'read');
  for (const note of notes) {
    throwIfPackAborted(signal);
    const attachments = byNote.get(note.id) ?? [];
    const packedAttachments: PackNoteInput['attachments'] = [];
    for (const attachment of attachments) {
      throwIfPackAborted(signal);
      if (attachment.kind === 'sketch') {
        const record = await loadSketchForEdit(attachment.id);
        throwIfPackAborted(signal);
        if (!record) throw new Error(`No se pudo cargar el boceto "${attachment.name}".`);
        packedAttachments.push({ attachment: record.attachment, bytes: null, sketch: record.doc });
      } else {
        const remaining = MAX_PACK_TOTAL_BYTES - readBinaryBytes;
        if (remaining <= 0) throw new ContextPackBuildError('too_large', PACK_LIMIT_MESSAGES.tooLarge);
        let bytes: Uint8Array;
        try {
          bytes = await readBytes(attachment.localUri, remaining);
        } catch (error) {
          if (error instanceof Error && error.message === 'El archivo local excede el tamaño máximo permitido.') {
            throw new ContextPackBuildError('too_large', PACK_LIMIT_MESSAGES.tooLarge);
          }
          throw error;
        }
        readBinaryBytes += bytes.length;
        packedAttachments.push({ attachment, bytes });
      }
      done += 1;
      report(options, done, totalAttachments, 'read');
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
  throwIfPackAborted(signal);
  return { notes: input, edges };
}

export async function buildExport(request: ExportRequest, options: PackOperationOptions = {}): Promise<ExportResult> {
  const { signal } = options;
  throwIfPackAborted(signal);
  const { notes, edges } = await gatherPackNotes(request.workspace.id, request.noteIds, options);
  throwIfPackAborted(signal);
  report(options, 0, 1, 'build');
  const built = buildContextPack({
    workspace: request.workspace,
    scope: request.scope,
    notes,
    edges,
    excluded: request.excluded,
    signal,
  });
  throwIfPackAborted(signal);
  report(options, 1, 1, 'build');
  report(options, 0, 1, 'zip');
  const zipBytes = zipPackFiles(built.files);
  throwIfPackAborted(signal);
  report(options, 1, 1, 'zip');
  return { ...built, zipBytes };
}

export async function shareBytes(bytes: Uint8Array, filename: string, mimeType: string, dialogTitle: string): Promise<void> {
  if (bytes.length > MAX_PACK_ZIP_BYTES) throw new Error('El archivo de exportación excede el tamaño máximo permitido.');
  const available = await Sharing.isAvailableAsync();
  if (!available) throw new Error('Compartir no está disponible en este dispositivo.');
  const uri = await writeCacheExportFile(filename, bytes, MAX_PACK_ZIP_BYTES);
  const uti = shareUtiForMimeType(mimeType);
  await Sharing.shareAsync(uri, { mimeType, dialogTitle, ...(uti ? { UTI: uti } : {}) });
}

export async function shareContextPackZip(result: ExportResult, workspaceName: string): Promise<void> {
  if (result.zipBytes.length > MAX_PACK_ZIP_BYTES) throw new Error('El paquete comprimido excede el tamaño máximo permitido.');
  const safe = workspaceName.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'espacio';
  await shareBytes(result.zipBytes, `margen-${safe}-context-pack.zip`, 'application/zip', 'Compartir contexto de Margen');
}

export async function shareMarkdown(result: ExportResult, workspaceName: string): Promise<void> {
  if (utf8ByteLength(result.markdown) > MAX_PACK_TOTAL_BYTES) throw new Error('El contexto excede el tamaño máximo permitido para compartir.');
  const safe = workspaceName.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'espacio';
  await shareBytes(utf8Encode(result.markdown), `margen-${safe}-contexto.md`, 'text/markdown', 'Compartir contexto en Markdown');
}

export async function copyMarkdownToClipboard(result: ExportResult): Promise<void> {
  if (utf8ByteLength(result.markdown) > MAX_PACK_TOTAL_BYTES) throw new Error('El contexto excede el tamaño máximo permitido.');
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
export async function importContextPack(zipBytes: Uint8Array, options: PackOperationOptions = {}): Promise<ImportResult> {
  const { signal } = options;
  throwIfPackAborted(signal);
  report(options, 0, 1, 'extract');
  const unzipped = unzipPackBytes(zipBytes);
  throwIfPackAborted(signal);
  if (!unzipped.ok) throw new Error(unzipped.error);
  report(options, 1, 1, 'extract');
  report(options, 0, 1, 'validate');
  const validation = validateContextPack(unzipped.files);
  throwIfPackAborted(signal);
  if (!validation.ok) throw new Error(validation.error);
  report(options, 1, 1, 'validate');
  const pack: ParsedContextPack = validation.pack;

  const workspaceId = newId('ws');
  const now = new Date().toISOString();
  const workspace: Workspace = {
    id: workspaceId,
    name: await uniqueWorkspaceName(pack.workspaceName),
    createdAt: now,
    updatedAt: now,
  };
  throwIfPackAborted(signal);

  const noteIdMap = new Map<string, string>();
  for (const n of pack.notes) noteIdMap.set(n.id, newId('note'));

  const attachmentIdMap = new Map(pack.attachments.map(a => [a.id, newId('att')]));
  const attachmentsByNote = new Map<string, ManifestAttachmentEntry[]>();
  const manifestAttachmentById = new Map<string, ManifestAttachmentEntry>();
  for (const a of pack.manifest.attachments) {
    const list = attachmentsByNote.get(a.noteId);
    if (list) list.push(a);
    else attachmentsByNote.set(a.noteId, [a]);
    manifestAttachmentById.set(a.id, a);
  }
  const notes: { note: Note; placement: Placement }[] = [];
  for (const item of pack.notes) {
    throwIfPackAborted(signal);
    const newNoteId = noteIdMap.get(item.id)!;
    const owned = attachmentsByNote.get(item.id) ?? [];
    const ids = new Map<string, string>(owned.map(a => [a.id, attachmentIdMap.get(a.id)!]));
    const links = new Map<string, string>(owned.map(a => [humanizeMediaTokens(mediaToken(a.id), new Map([[a.id, a]])), mediaToken(attachmentIdMap.get(a.id)!)]));
    const mediaBody = item.sourceBody !== undefined
      ? remapMediaReferences(item.sourceBody, ids)
      : restoreLegacyMediaLinks(remapMediaReferences(item.body, ids), links);
    const restoredBody = remapNoteLinks(mediaBody, noteIdMap);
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
  const totalWrite = pack.attachments.length;
  let writtenCount = 0;
  throwIfPackAborted(signal);
  report(options, 0, totalWrite, 'write');
  try {
    for (const item of pack.attachments) {
      throwIfPackAborted(signal);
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
        const original = manifestAttachmentById.get(item.id);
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
      writtenCount += 1;
      report(options, writtenCount, totalWrite, 'write');
    }

    throwIfPackAborted(signal);
    report(options, 0, 1, 'restore');
    await restorePackData({ workspace, notes, edges, attachments });
  } catch (error) {
    for (const p of stagedPaths) deleteRelativeFile(p);
    deleteWorkspaceDir(workspaceId);
    throw error;
  }
  report(options, 1, 1, 'restore');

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
