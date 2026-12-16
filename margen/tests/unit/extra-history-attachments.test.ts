import { describe, expect, test } from 'bun:test';
import { nextAttachmentDocumentState, pendingAttachmentTokens } from '../../src/domain/documentHistory';
import type { AttachmentDocumentState } from '../../src/domain/types';

const allStates: AttachmentDocumentState[] = ['pending', 'active', 'detached'];

describe('nextAttachmentDocumentState matrix', () => {
  test('any referenced attachment activates regardless of prior state or management flag', () => {
    for (const state of allStates) {
      for (const wasManaged of [false, true]) {
        expect(nextAttachmentDocumentState(state, true, wasManaged)).toBe('active');
      }
    }
  });

  test('unreferenced pending attachments stay pending only when never managed', () => {
    expect(nextAttachmentDocumentState('pending', false, false)).toBe('pending');
    expect(nextAttachmentDocumentState('pending', false, true)).toBe('detached');
  });

  test('unreferenced active and detached attachments always detach', () => {
    for (const state of ['active', 'detached'] as const) {
      for (const wasManaged of [false, true]) {
        expect(nextAttachmentDocumentState(state, false, wasManaged)).toBe('detached');
      }
    }
  });

  test('detached can be reactivated and detached again', () => {
    const reactivated = nextAttachmentDocumentState('detached', true, true);
    expect(reactivated).toBe('active');
    expect(nextAttachmentDocumentState(reactivated, false, true)).toBe('detached');
    expect(nextAttachmentDocumentState(reactivated, false, false)).toBe('detached');
  });

  test('is deterministic for repeated calls', () => {
    expect(nextAttachmentDocumentState('pending', false, false)).toBe(
      nextAttachmentDocumentState('pending', false, false),
    );
    expect(nextAttachmentDocumentState('active', false, false)).toBe('detached');
  });
});

describe('pendingAttachmentTokens filtering', () => {
  test('treats an omitted documentState as pending and preserves order and object identity', () => {
    const files = [
      { id: 'implicit', createdAt: '1', name: 'A' },
      { id: 'pending', createdAt: '2', documentState: 'pending' as const, name: 'B' },
      { id: 'active', createdAt: '3', documentState: 'active' as const, name: 'C' },
      { id: 'detached', createdAt: '4', documentState: 'detached' as const, name: 'D' },
      { id: 'implicit2', createdAt: '5', name: 'E' },
    ];
    const result = pendingAttachmentTokens(files, new Set());
    expect(result).toEqual([files[0], files[1], files[4]]);
    expect(result.map((file) => file.id)).toEqual(['implicit', 'pending', 'implicit2']);
    expect(result[0]).toBe(files[0]);
    expect(result[1]).toBe(files[1]);
  });

  test('excludes known ids from implicit and explicit pending entries', () => {
    const files = [
      { id: 'a', createdAt: '1' },
      { id: 'b', createdAt: '2', documentState: 'pending' as const },
      { id: 'c', createdAt: '3', documentState: 'pending' as const },
      { id: 'd', createdAt: '4' },
    ];
    expect(pendingAttachmentTokens(files, new Set(['a', 'c'])).map((file) => file.id)).toEqual(['b', 'd']);
    expect(pendingAttachmentTokens(files, new Set(['a', 'b', 'c', 'd']))).toEqual([]);
    expect(pendingAttachmentTokens(files, new Set(['unknown'])).map((file) => file.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('returns empty for empty input or when all pending entries are known', () => {
    expect(pendingAttachmentTokens([], new Set())).toEqual([]);
    const only = [{ id: 'x', createdAt: '1', documentState: 'pending' as const }];
    expect(pendingAttachmentTokens(only, new Set(['x']))).toEqual([]);
    expect(pendingAttachmentTokens(only, new Set())).toEqual(only);
  });

  test('never mutates input attachments or the known set', () => {
    const files = Object.freeze([
      Object.freeze({ id: 'a', createdAt: '1', documentState: 'pending' as const }),
      Object.freeze({ id: 'b', createdAt: '2', documentState: 'active' as const }),
    ]);
    const known = new Set(['other']);
    const result = pendingAttachmentTokens(files, known);
    expect(result.map((file) => file.id)).toEqual(['a']);
    expect([...known]).toEqual(['other']);
    expect(files.map((file) => file.id)).toEqual(['a', 'b']);
  });
});
