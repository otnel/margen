// Datos derivados y formato para el centro de herramientas del espacio.
// Funciones puras, sin dependencias de React Native.
import type { IconName } from '../../components/Icon';
import { buildTagIndex, findDuplicates, noteStats, type DuplicatePair, type TagIndexEntry } from '../../domain/knowledge';
import { NOTE_TEMPLATES } from '../../domain/templates';
import { deriveSummary, normalizeText } from '../../domain/text';
import type { Edge, NoteWithPlacement } from '../../domain/types';

/** Número máximo de notas destacadas en las listas "Más extensas" y "Más conectadas". */
export const TOOLS_TOP_NOTES = 3;
/** Número máximo de etiquetas visibles en el centro de herramientas. */
export const TOOLS_TOP_TAGS = 12;
/** Pares de duplicados visibles antes de plegar con "Mostrar más". */
export const TOOLS_VISIBLE_DUPLICATES = 5;
/** Icono de respaldo si una plantilla declara un nombre desconocido. */
export const TOOLS_TEMPLATE_ICON_FALLBACK: IconName = 'template';

/** Nombres válidos de `Icon` (mantener sincronizado con components/Icon.tsx). */
const KNOWN_ICON_NAMES: ReadonlySet<string> = new Set<IconName>([
  'search', 'more', 'plus', 'minus', 'close', 'chevron-down', 'chevron-right', 'chevron-left',
  'check', 'trash', 'link', 'edit', 'share', 'import', 'doc', 'image', 'sketch', 'ruler',
  'compass', 'eraser', 'undo', 'redo', 'fit', 'list', 'check-square', 'folder', 'move',
  'arrow-up', 'arrow-down', 'arrow-left', 'arrow-right', 'eye', 'sparkle', 'swap', 'file', 'hand', 'pen', 'paperclip',
  'tag', 'stats', 'copy', 'duplicate', 'clock', 'info', 'grid', 'measure', 'template', 'filter',
  'bookmark', 'pin', 'expand', 'collapse', 'warning', 'protractor', 'lasso', 'backlink',
]);

export interface ToolsNoteEntry {
  noteId: string;
  title: string;
  words: number;
  connectionCount: number;
}

export interface WorkspaceToolsSummary {
  noteCount: number;
  edgeCount: number;
  wordCount: number;
  characterCount: number;
  /** Minutos estimados a 200 palabras por minuto sobre el total del espacio, redondeados hacia arriba. */
  readingMinutes: number;
  tagCount: number;
  /** Notas con al menos un adjunto, imagen o boceto. */
  notesWithMedia: number;
  /** Hasta 3 notas con más palabras visibles; excluye notas sin texto. */
  largestNotes: ToolsNoteEntry[];
  /** Hasta 3 notas con más conexiones incidentes; excluye notas sin conexiones. */
  mostConnectedNotes: ToolsNoteEntry[];
}

export interface ToolsTagEntry {
  key: string;
  /** Etiqueta tal como aparece en la nota, con el prefijo `#` (p. ej. `#viaje`). */
  label: string;
  /** Cantidad de notas distintas que usan la etiqueta. */
  count: number;
}

export interface ToolsTemplateEntry {
  id: string;
  label: string;
  description: string;
  icon: IconName;
}

export interface ToolsDuplicateEntry {
  key: string;
  aId: string;
  bId: string;
  aTitle: string;
  bTitle: string;
  /** Similitud del dominio (0–1), sin redondear. */
  score: number;
  /** Similitud entera 0–100 para presentación. */
  similarityPercent: number;
}

export interface ToolsHub {
  summary: WorkspaceToolsSummary;
  tags: ToolsTagEntry[];
  duplicates: ToolsDuplicateEntry[];
  templates: ToolsTemplateEntry[];
}

export interface ToolsHubOptions {
  tagLimit?: number;
  duplicateThreshold?: number;
}

export type ToolsStatKey = 'notes' | 'edges' | 'words' | 'tags';

export interface ToolsStatEntry {
  key: ToolsStatKey;
  /** Rótulo del tile, en español y con inicial mayúscula. */
  label: string;
  /** Conteo ya formateado con agrupación española de miles. */
  value: string;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function countConnections(edges: readonly Edge[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const edge of edges) {
    counts.set(edge.sourceId, (counts.get(edge.sourceId) ?? 0) + 1);
    if (edge.targetId !== edge.sourceId) {
      counts.set(edge.targetId, (counts.get(edge.targetId) ?? 0) + 1);
    }
  }
  return counts;
}

function noteHasMedia(note: NoteWithPlacement): boolean {
  return (
    note.attachmentCount > 0 ||
    !!note.imageUri ||
    note.hasSketch === true ||
    !!note.sketchAttachmentId
  );
}

function compareEntriesBy(metric: (entry: ToolsNoteEntry) => number) {
  return (a: ToolsNoteEntry, b: ToolsNoteEntry): number =>
    metric(b) - metric(a) ||
    compareText(normalizeText(a.title), normalizeText(b.title)) ||
    compareText(a.noteId, b.noteId);
}

interface WorkspaceAnalysis {
  summary: WorkspaceToolsSummary;
  titles: Map<string, string>;
}

function analyzeWorkspace(
  notes: readonly NoteWithPlacement[],
  edges: readonly Edge[],
  tagCount: number,
): WorkspaceAnalysis {
  const connectionCounts = countConnections(edges);
  const titles = new Map<string, string>();
  const entries: ToolsNoteEntry[] = [];
  let wordCount = 0;
  let characterCount = 0;
  let notesWithMedia = 0;

  for (const note of notes) {
    const stats = noteStats(note.body);
    const title = deriveSummary(note.body).title;
    wordCount += stats.words;
    characterCount += stats.characters;
    if (noteHasMedia(note)) notesWithMedia += 1;
    titles.set(note.id, title);
    entries.push({
      noteId: note.id,
      title,
      words: stats.words,
      connectionCount: connectionCounts.get(note.id) ?? 0,
    });
  }

  const largestNotes = entries
    .filter((entry) => entry.words > 0)
    .sort(compareEntriesBy((entry) => entry.words))
    .slice(0, TOOLS_TOP_NOTES);
  const mostConnectedNotes = entries
    .filter((entry) => entry.connectionCount > 0)
    .sort(compareEntriesBy((entry) => entry.connectionCount))
    .slice(0, TOOLS_TOP_NOTES);

  return {
    summary: {
      noteCount: notes.length,
      edgeCount: edges.length,
      wordCount,
      characterCount,
      readingMinutes: wordCount === 0 ? 0 : Math.ceil(wordCount / 200),
      tagCount,
      notesWithMedia,
      largestNotes,
      mostConnectedNotes,
    },
    titles,
  };
}

/** Resumen del espacio: conteos, tiempo de lectura, medios y notas destacadas. */
export function buildWorkspaceToolsSummary(
  notes: readonly NoteWithPlacement[],
  edges: readonly Edge[],
): WorkspaceToolsSummary {
  return analyzeWorkspace(notes, edges, buildTagIndex(notes).length).summary;
}

function tagEntries(tagIndex: readonly TagIndexEntry[], limit: number | undefined): ToolsTagEntry[] {
  // Cualquier límite negativo (incluido -Infinity) se comporta como 0; los
  // valores no finitos no negativos (NaN, Infinity) conservan el límite por defecto.
  const max = limit === undefined
    ? TOOLS_TOP_TAGS
    : limit < 0
      ? 0
      : Number.isFinite(limit)
        ? Math.max(0, Math.floor(limit))
        : TOOLS_TOP_TAGS;
  return tagIndex.slice(0, max).map((entry) => ({
    key: entry.key,
    label: entry.label,
    count: entry.count,
  }));
}

/** Etiquetas del espacio ordenadas por frecuencia; limita a las primeras N. */
export function buildToolsTags(
  notes: readonly NoteWithPlacement[],
  limit: number = TOOLS_TOP_TAGS,
): ToolsTagEntry[] {
  return tagEntries(buildTagIndex(notes), limit);
}

function toPercent(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(100, Math.max(0, Math.round(score * 100)));
}

/** Porcentaje de similitud para presentación, con espacio antes de `%` en español. */
export function formatSimilarityPercent(score: number): string {
  return `${toPercent(score)} %`;
}

function formatDuplicatePairs(
  pairs: readonly DuplicatePair[],
  titles: ReadonlyMap<string, string>,
): ToolsDuplicateEntry[] {
  return pairs.map((pair) => ({
    key: `${pair.aId}:${pair.bId}`,
    aId: pair.aId,
    bId: pair.bId,
    aTitle: titles.get(pair.aId) ?? 'Sin título',
    bTitle: titles.get(pair.bId) ?? 'Sin título',
    score: pair.score,
    similarityPercent: toPercent(pair.score),
  }));
}

/** Pares candidatos de notas casi duplicadas, con títulos legibles para comparar. */
export function buildToolsDuplicates(
  notes: readonly NoteWithPlacement[],
  threshold?: number,
): ToolsDuplicateEntry[] {
  const pairs = findDuplicates(notes, threshold);
  const titles = new Map(notes.map((note) => [note.id, deriveSummary(note.body).title]));
  return formatDuplicatePairs(pairs, titles);
}

/** Nombre de icono seguro para `Icon`; usa un respaldo si la plantilla no lo declara o es desconocido. */
export function templateIconName(icon: string | undefined): IconName {
  return icon && KNOWN_ICON_NAMES.has(icon) ? (icon as IconName) : TOOLS_TEMPLATE_ICON_FALLBACK;
}

/** Plantillas de nota listas para el centro de herramientas. */
export function buildToolsTemplates(): ToolsTemplateEntry[] {
  return NOTE_TEMPLATES.map((template) => ({
    id: template.id,
    label: template.label,
    description: template.description,
    icon: templateIconName(template.icon),
  }));
}

/** Construye todo el modelo del centro de herramientas compartiendo índice de etiquetas y títulos. */
export function buildToolsHub(
  notes: readonly NoteWithPlacement[],
  edges: readonly Edge[],
  options: ToolsHubOptions = {},
): ToolsHub {
  const tagIndex = buildTagIndex(notes);
  const { summary, titles } = analyzeWorkspace(notes, edges, tagIndex.length);
  const pairs = findDuplicates(notes, options.duplicateThreshold);
  return {
    summary,
    tags: tagEntries(tagIndex, options.tagLimit),
    duplicates: formatDuplicatePairs(pairs, titles),
    templates: buildToolsTemplates(),
  };
}

// --- Formato de números y texto en español ---

let integerFormatter: Intl.NumberFormat | null | undefined;

function getIntegerFormatter(): Intl.NumberFormat | null {
  if (integerFormatter !== undefined) return integerFormatter;
  try {
    const ctor = typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat
      : null;
    integerFormatter = ctor ? new ctor('es-ES', { maximumFractionDigits: 0 }) : null;
  } catch {
    integerFormatter = null;
  }
  return integerFormatter;
}

function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Expande la notación científica de `String(value)` a dígitos sin exponente. */
function expandIntegerDigits(value: number): string {
  const plain = String(value);
  if (/^\d+$/.test(plain)) return plain;
  const match = /^(\d+)(?:\.(\d+))?e\+?(\d+)$/i.exec(plain);
  if (!match) return plain;
  const [, whole, fraction = '', exponentText] = match;
  const exponent = Number(exponentText);
  if (!Number.isFinite(exponent)) return plain;
  const digits = whole + fraction;
  const zeros = exponent - fraction.length;
  if (zeros >= 0) return `${digits}${'0'.repeat(zeros)}`;
  return digits.slice(0, Math.max(0, digits.length + zeros));
}

/**
 * Formatea un conteo no negativo con agrupación española (1.234.567).
 * Tolera motores sin `Intl` completo (Hermes) y números grandes que
 * `String()` serializa con exponente (p. ej. 1e21): valida la salida de
 * `Intl`, agrupa dígitos expandidos sin exponente y nunca devuelve `1e+21`.
 */
export function formatToolsNumber(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  if (safe === 0) return '0';
  const formatter = getIntegerFormatter();
  if (formatter) {
    try {
      const formatted = formatter.format(safe).replace(/[\s]/g, '.');
      if (/^\d{1,3}(?:\.\d{3})+$/.test(formatted)) return formatted;
      if (/^\d+$/.test(formatted)) return groupDigits(formatted);
    } catch {
      // El respaldo manual conserva el formato aunque el formateador falle.
    }
  }
  return groupDigits(expandIntegerDigits(safe));
}

/** `1 nota`, `2 notas`, `1.200 palabras`… con conteo formateado en español. */
export function pluralize(count: number, singular: string, plural: string): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `${formatToolsNumber(safe)} ${safe === 1 ? singular : plural}`;
}

export function formatNoteCount(count: number): string {
  return pluralize(count, 'nota', 'notas');
}

export function formatWordCount(count: number): string {
  return pluralize(count, 'palabra', 'palabras');
}

export function formatConnectionCount(count: number): string {
  return pluralize(count, 'conexión', 'conexiones');
}

export function formatTagCount(count: number): string {
  return pluralize(count, 'etiqueta', 'etiquetas');
}

export function formatMediaNoteCount(count: number): string {
  return pluralize(count, 'nota con medios', 'notas con medios');
}

/** Minutos de lectura abreviados: `0 min`, `1 min`, `1.250 min`. */
export function formatReadingTime(minutes: number): string {
  const safe = Number.isFinite(minutes) && minutes > 0 ? Math.ceil(minutes) : 0;
  return `${formatToolsNumber(safe)} min`;
}

/** Tiles del resumen del espacio listos para `StatTile`, en orden fijo. */
export function buildToolsStats(summary: WorkspaceToolsSummary): ToolsStatEntry[] {
  return [
    { key: 'notes', label: 'Notas', value: formatToolsNumber(summary.noteCount) },
    { key: 'edges', label: 'Conexiones', value: formatToolsNumber(summary.edgeCount) },
    { key: 'words', label: 'Palabras', value: formatToolsNumber(summary.wordCount) },
    { key: 'tags', label: 'Etiquetas', value: formatToolsNumber(summary.tagCount) },
  ];
}
