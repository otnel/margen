import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildOutlineEntries,
  buildTitleMap,
  edgeRefreshErrorMessage,
  edgeRemovalConfirmMessage,
  edgeRemovalErrorMessage,
  formatConnectionCount,
  nextPagedCount,
  noteRowAccessibilityLabel,
  OUTLINE_EDGE_PAGE_SIZE,
  OUTLINE_PAGE_SIZE,
  sortNotesByTitle,
} from '../../src/features/outline/outlinePresentation';
import type { CanvasEdge } from '../../src/domain/knowledge';
import type { NoteWithPlacement } from '../../src/domain/types';

function note(id: string, body: string, attachmentCount = 0): NoteWithPlacement {
  return {
    id,
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    attachmentCount,
    placement: { noteId: id, workspaceId: 'w', x: 0, y: 0, width: 208, height: 104 },
  };
}

function edge(id: string, sourceId: string, targetId: string, extra: Partial<CanvasEdge> = {}): CanvasEdge {
  return {
    id,
    workspaceId: 'w',
    sourceId,
    targetId,
    type: 'relacionada',
    directed: false,
    provenance: 'manual',
    createdAt: '',
    ...extra,
  };
}

describe('outline presentation', () => {
  test('precomputes title, excerpt and connection counts for both edge ends', () => {
    const notes = [note('a', '# Ideas\n\nPrimera línea'), note('b', 'Sin encabezado'), note('c', '')];
    const edges = [
      edge('e1', 'a', 'b'),
      edge('e2', 'a', 'c', { reference: 'single' }),
      edge('e3', 'a', 'missing'),
    ];
    const entries = buildOutlineEntries(notes, edges);
    expect(entries.get('a')).toEqual({ title: 'Ideas', excerpt: 'Primera línea', connectionCount: 3 });
    expect(entries.get('b')).toEqual({ title: 'Sin encabezado', excerpt: '', connectionCount: 1 });
    expect(entries.get('c')).toEqual({ title: 'Sin título', excerpt: '', connectionCount: 1 });
    expect(entries.size).toBe(3);
    expect(buildTitleMap(entries).get('a')).toBe('Ideas');
  });

  test('sorts by normalized title and keeps ties in their original order', () => {
    const notes = [note('1', 'Zeta'), note('2', 'árbol'), note('3', 'Abeja'), note('4', 'Arbol')];
    const entries = buildOutlineEntries(notes, []);
    const sorted = sortNotesByTitle(notes, entries);
    expect(sorted.map((n) => n.id)).toEqual(['3', '2', '4', '1']);
    // No muta la lista original.
    expect(notes.map((n) => n.id)).toEqual(['1', '2', '3', '4']);
  });

  test('paginates in bounded chunks of 60 and never exceeds the total', () => {
    expect(OUTLINE_PAGE_SIZE).toBe(60);
    expect(OUTLINE_EDGE_PAGE_SIZE).toBe(60);
    expect(nextPagedCount(60, 130)).toBe(120);
    expect(nextPagedCount(120, 130)).toBe(130);
    expect(nextPagedCount(0, 130)).toBe(60);
    expect(nextPagedCount(130, 130)).toBe(130);
  });

  test('formats accessible row labels with singular and plural counts', () => {
    expect(formatConnectionCount(0)).toBe('0 conexiones');
    expect(formatConnectionCount(1)).toBe('1 conexión');
    expect(formatConnectionCount(3)).toBe('3 conexiones');
    expect(noteRowAccessibilityLabel({ title: 'Ideas', excerpt: '', connectionCount: 1 }))
      .toBe('Ideas. 1 conexión.');
    expect(noteRowAccessibilityLabel({ title: 'Ideas', excerpt: '', connectionCount: 2 }, 1))
      .toBe('Ideas. 2 conexiones. 1 adjunto.');
    expect(noteRowAccessibilityLabel({ title: 'Ideas', excerpt: '', connectionCount: 0 }, 2))
      .toBe('Ideas. 0 conexiones. 2 adjuntos.');
  });

  test('edge removal confirmation names the edge and clarifies notes are kept', () => {
    const message = edgeRemovalConfirmMessage('Ideas — Repaso (relacionada)');
    expect(message).toContain('Ideas — Repaso (relacionada)');
    expect(message).toContain('Las notas no se eliminan');
    expect(message).toContain('solo se retira la conexión');
  });

  test('formats persistent removal and refresh errors with actionable Spanish copy', () => {
    expect(edgeRemovalErrorMessage(new Error('La conexión ya no existe.')))
      .toBe('No se pudo quitar la conexión: La conexión ya no existe. Intenta de nuevo.');
    expect(edgeRemovalErrorMessage(new Error('   '))).toBe('No se pudo quitar la conexión. Intenta de nuevo.');
    expect(edgeRemovalErrorMessage('fallo')).toBe('No se pudo quitar la conexión. Intenta de nuevo.');
    expect(edgeRefreshErrorMessage(new Error('sin espacio.')))
      .toBe('La conexión se quitó, pero no se pudo actualizar la lista: sin espacio. Intenta de nuevo.');
    expect(edgeRefreshErrorMessage(null))
      .toBe('La conexión se quitó, pero no se pudo actualizar la lista. Intenta de nuevo.');
  });

  test('OutlineSheet uses the custom dialog without OS alerts or destructive vibration', () => {
    const source = readFileSync(resolve(import.meta.dir, '../../src/features/outline/OutlineSheet.tsx'), 'utf8');
    expect(source).not.toContain('Alert');
    expect(source).not.toMatch(/Alert\.alert/);
    expect(source).toContain('useDialog');
    expect(source).toContain('destructive: true');
    // Las acciones destructivas no vibran; solo la selección no destructiva.
    expect(source).not.toContain('haptics.warning()');
    expect(source).toContain('haptics.selection()');
    expect(source).toContain('edgeRemovalConfirmMessage');
    expect(source).toContain('onLocate');
    expect(source).toContain('accessibilityLiveRegion="polite"');
  });
});
