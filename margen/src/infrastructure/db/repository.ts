// Fachada pública del repositorio SQLite. Las implementaciones viven en ./repositories/*.

export { getSetting, setSetting } from './repositories/settings';

export {
  listWorkspaces,
  getWorkspace,
  createWorkspace,
  ensureDefaultWorkspace,
  renameWorkspace,
  deleteWorkspace,
  getCamera,
  saveCamera,
} from './repositories/workspaces';

export { loadWorkspaceGraph, type WorkspaceGraph } from './repositories/graph';

export {
  getNote,
  getNoteWithPlacement,
  noteExists,
  saveNote,
  updatePlacement,
  deleteNote,
  countNotes,
  type NoteWithPlacementRecord,
  type SaveNoteInput,
  type PlacementPatch,
} from './repositories/notes';

export {
  listTagCandidates,
  listWritingCandidates,
  searchNotes,
  type SearchPage,
  type TagCandidate,
} from './repositories/search';

export {
  listEdges,
  addEdge,
  updateEdgeRelation,
  updateEdge,
  removeEdge,
} from './repositories/edges';

export {
  listSuggestions,
  listPendingSuggestions,
  createSuggestionsForNote,
  setSuggestionStatus,
} from './repositories/suggestions';

export {
  listAttachments,
  getAttachment,
  insertAttachment,
  updateAttachmentMeta,
  deleteAttachment,
  listAllAttachmentsForWorkspace,
} from './repositories/attachments';

export {
  insertSketchAttachment,
  getSketchRecord,
  saveSketchElements,
  type StoredSketch,
} from './repositories/sketches';

export {
  restorePackData,
  type RestoreAttachmentInput,
  type RestorePackInput,
} from './repositories/restore';
