// Plantillas de nota y utilidades puras para insertarlas en el cuerpo Markdown.
// Sin dependencias de React Native: solo texto, offsets UTF-16 y sintaxis de Margen.
import { documentNewline } from './mediaTokens';

export type NoteTemplate = {
  id: string;
  label: string;
  description: string;
  body: string;
  icon?: string;
};

/** Primera línea editable de la plantilla, sin el prefijo Markdown (título, tarea, aviso…). */
const EDITABLE_PREFIXES: readonly RegExp[] = [
  /^[ \t]{0,3}#{1,6}[ \t]+/,
  /^[ \t]*(?:[-*+][ \t]+)?\[[ xX]\](?:[ \t]+|$)/,
  /^[ \t]{0,3}[!?][ \t]+/,
  /^[ \t]{0,3}>[ \t]?/,
  /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/,
];

export const NOTE_TEMPLATES: readonly NoteTemplate[] = Object.freeze([
  {
    id: 'idea',
    label: 'Idea',
    description: 'Una idea en una frase y por qué importa.',
    icon: 'sparkle',
    body: `# [Título de la idea]

**La idea:** una frase que se entienda sin contexto.

! Por qué importa: qué cambia si la haces.

- [ ] Siguiente paso
#idea`,
  },
  {
    id: 'reunion',
    label: 'Reunión',
    description: 'Objetivos, notas, decisiones y pendientes.',
    icon: 'list',
    body: `# Reunión: [tema] — [fecha]

**Asistentes:** [nombres]

**Objetivos:**
- [objetivo]

## Notas
- [nota]

## Decisiones
- [decisión]

## Pendientes
- [ ] [Responsable] — [tarea] ([fecha])
#reunión`,
  },
  {
    id: 'diario',
    label: 'Diario',
    description: 'Fecha, lo que pasó y lo que quieres recordar.',
    icon: 'clock',
    body: `# Diario — [fecha]

**Lo que pasó:** en dos o tres líneas.

**Lo que quiero recordar:** una imagen, una frase o algo pequeño.

? ¿Qué haría distinto mañana?
#diario`,
  },
  {
    id: 'tarea',
    label: 'Tarea',
    description: 'Checklist con plazo y contexto.',
    icon: 'check-square',
    body: `# [Nombre de la tarea]

**Plazo:** [fecha] · **Prioridad:** [alta, media o baja]

**Contexto:** por qué importa o qué falta para hacerla.

- [ ] [Primer paso]
- [ ] [Segundo paso]
- [ ] Revisar y cerrar
#tarea`,
  },
  {
    id: 'lectura',
    label: 'Lectura',
    description: 'Ideas clave, citas y enlaces de un libro o artículo.',
    icon: 'bookmark',
    body: `# [Título de la lectura]

**Fuente:** [libro o artículo] · **Autor:** [nombre]

**Ideas clave:**
- [idea clave]

> Cita que quiero conservar.

**Enlaces:**
- [Enlace](https://)
#lectura`,
  },
  {
    id: 'pregunta',
    label: 'Pregunta',
    description: 'Tu pregunta, hipótesis y evidencia.',
    icon: 'compass',
    body: `# [La pregunta]

**Hipótesis:** lo que creo hoy y por qué.

**Evidencia a favor:**
- [dato o ejemplo]

**Evidencia en contra:**
- [dato o ejemplo]

**Siguiente paso:** qué leeré o probaré para responderla.
#pregunta`,
  },
  {
    id: 'proyecto',
    label: 'Proyecto',
    description: 'Objetivo, alcance, siguientes pasos y riesgos.',
    icon: 'folder',
    body: `# [Nombre del proyecto]

**Objetivo:** qué quieres lograr y cómo sabrás que está hecho.

**Alcance:**
- Dentro: [qué incluye]
- Fuera: [qué no incluye]

**Siguientes pasos:**
- [ ] [Primer paso] — [fecha]

**Riesgos:**
- [Riesgo] → [cómo mitigarlo]
#proyecto`,
  },
  {
    id: 'decision',
    label: 'Decisión',
    description: 'Contexto, opciones, decisión y el porqué.',
    icon: 'swap',
    body: `# Decisión: [tema]

**Contexto:** qué obliga a decidir ahora.

**Opciones:**
1. [Opción A] — ventaja y costo
2. [Opción B] — ventaja y costo

**Decisión:** [qué se elige]

**Por qué:** el criterio que inclinó la balanza.

**Revisar en:** [fecha o condición]
#decisión`,
  },
]);

/** Devuelve el cuerpo Markdown de una plantilla o null si el id no existe. */
export function templateBody(id: string): string | null {
  const template = NOTE_TEMPLATES.find((item) => item.id === id);
  return template ? template.body : null;
}

function clampOffset(text: string, value: number): number {
  if (Number.isNaN(value) || value <= 0) return 0;
  if (value >= text.length) return text.length;
  return Math.floor(value);
}

/** Un límite de selección que cae entre los dos code units de un emoji o entre \r y \n. */
function splitsUnit(text: string, pos: number): boolean {
  if (pos <= 0 || pos >= text.length) return false;
  const before = text.charCodeAt(pos - 1);
  const after = text.charCodeAt(pos);
  const surrogate = before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  const crlf = text[pos - 1] === '\r' && text[pos] === '\n';
  return surrogate || crlf;
}

function normalizeSelection(
  body: string,
  selection: { start: number; end: number },
): { start: number; end: number } {
  let start = clampOffset(body, selection.start);
  let end = clampOffset(body, selection.end);
  if (start > end) [start, end] = [end, start];
  if (start === end) {
    // Un cursor dentro de un par sustituto o de un CRLF se mueve al final de la unidad completa.
    if (splitsUnit(body, start)) start = Math.min(body.length, start + 1);
    return { start, end: start };
  }
  // Una selección que corta una unidad la incluye entera para no dejar mitades huérfanas.
  if (splitsUnit(body, start)) start = Math.max(0, start - 1);
  if (splitsUnit(body, end)) end = Math.min(body.length, end + 1);
  return { start, end };
}

function trailingBreakCount(text: string): number {
  let index = text.length;
  let count = 0;
  while (index > 0) {
    if (text[index - 1] === '\n') {
      index -= 1;
      if (index > 0 && text[index - 1] === '\r') index -= 1;
      count += 1;
    } else if (text[index - 1] === '\r') {
      index -= 1;
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

function leadingBreakCount(text: string): number {
  let index = 0;
  let count = 0;
  while (index < text.length) {
    if (text[index] === '\r') {
      index += text[index + 1] === '\n' ? 2 : 1;
      count += 1;
    } else if (text[index] === '\n') {
      index += 1;
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

/** Garantiza una línea en blanco entre el contenido anterior y el bloque insertado. */
function separationBefore(before: string, newline: string): string {
  if (!before) return '';
  const breaks = trailingBreakCount(before);
  if (breaks >= 2) return '';
  if (breaks === 1) return newline;
  return newline + newline;
}

/** Garantiza una línea en blanco entre el bloque insertado y el contenido posterior. */
function separationAfter(after: string, newline: string): string {
  if (!after) return '';
  const breaks = leadingBreakCount(after);
  if (breaks >= 2) return '';
  if (breaks === 1) return newline;
  return newline + newline;
}

/** Tramo editable de la primera línea: excluye el prefijo Markdown y los espacios de los bordes. */
function firstEditableRange(inserted: string): { start: number; end: number } {
  if (!inserted) return { start: 0, end: 0 };
  const breakMatch = /\r\n|\r|\n/.exec(inserted);
  const line = breakMatch ? inserted.slice(0, breakMatch.index) : inserted;
  let rawStart = 0;
  for (const pattern of EDITABLE_PREFIXES) {
    const match = pattern.exec(line);
    if (match) {
      rawStart = match[0].length;
      break;
    }
  }
  let start = rawStart;
  while (start < line.length && (line[start] === ' ' || line[start] === '\t')) start += 1;
  let end = line.length;
  while (end > start && (line[end - 1] === ' ' || line[end - 1] === '\t')) end -= 1;
  if (start >= end) {
    const caret = Math.min(line.length, rawStart);
    return { start: caret, end: caret };
  }
  return { start, end };
}

/**
 * Sustituye la selección por el cuerpo de la plantilla, separado como bloque por líneas en blanco.
 * Conserva el contenido y los saltos de línea del documento (LF o CRLF) y devuelve una selección
 * sobre el primer texto editable de la plantilla para escribir encima. Devuelve null si el id no existe.
 */
export function insertTemplate(
  currentBody: string,
  selection: { start: number; end: number },
  templateId: string,
): { text: string; selection: { start: number; end: number } } | null {
  const template = NOTE_TEMPLATES.find((item) => item.id === templateId);
  if (!template) return null;
  const range = normalizeSelection(currentBody, selection);
  const newline = documentNewline(currentBody);
  const inserted = template.body.trim().replace(/\r\n|\r|\n/g, newline);
  const before = currentBody.slice(0, range.start);
  const after = currentBody.slice(range.end);
  const prefix = separationBefore(before, newline);
  const suffix = separationAfter(after, newline);
  const text = before + prefix + inserted + suffix + after;
  const insertStart = before.length + prefix.length;
  const editable = firstEditableRange(inserted);
  return {
    text,
    selection: { start: insertStart + editable.start, end: insertStart + editable.end },
  };
}
