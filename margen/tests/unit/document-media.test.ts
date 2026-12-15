import { describe, expect, test } from 'bun:test';
import {
  appendMissingAttachmentTokens,
  findMediaRanges,
  insertMediaTokenAt,
  mediaToken,
  parseMediaToken,
  parseMediaTokenLine,
  removeAttachmentToken,
  updateMediaTokenWidth,
  referencedAttachmentIds,
  remapMediaReferences,
  restoreLegacyMediaLinks,
  stripMediaTokens,
} from '../../src/domain/mediaTokens';
import { deriveSummary } from '../../src/domain/text';
import { parseMarkdown } from '../../src/domain/markdown';
import { buildContextPack, humanizeMediaTokens, validateContextPack } from '../../src/domain/contextPack';
import { createEmptySketch } from '../../src/domain/sketch';
import type { Attachment, Note, Placement, Workspace } from '../../src/domain/types';

describe('tokens de medios nativos', () => {
  test('ida y vuelta con ancho opcional y límites', () => {
    expect(mediaToken('att_1')).toBe('![margen](adjunto://att_1)');
    expect(mediaToken('att_1', 0.75)).toBe('![margen](adjunto://att_1?w=0.75)');
    expect(mediaToken('att_1', 0.1)).toBe('![margen](adjunto://att_1?w=0.35)');
    expect(mediaToken('att_1', 2)).toBe('![margen](adjunto://att_1)');
    expect(parseMediaTokenLine('![margen](adjunto://att_1?w=0.75)')).toEqual({ attachmentId: 'att_1', widthScale: 0.75 });
    expect(parseMediaToken('  ![margen](adjunto://att_2)  ')).toEqual({ attachmentId: 'att_2', widthScale: 1 });
    expect(parseMediaToken('![margen](https://malo)')).toBeNull();
    expect(parseMediaTokenLine('texto ![margen](adjunto://x)')).toBeNull();
  });

  test('títulos y extractos ignoran los tokens de medio', () => {
    const body = 'Ideas sobre memoria\n\n![margen](adjunto://att_1)\n\nAprendizaje y repaso.';
    const summary = deriveSummary(body);
    expect(summary.title).toBe('Ideas sobre memoria');
    expect(summary.excerpt).toBe('Aprendizaje y repaso.');
    expect(summary.excerpt).not.toContain('margen');
    expect(deriveSummary('![margen](adjunto://att_1)\n\nSolo texto').title).toBe('Solo texto');
  });

  test('el parser Markdown produce bloques de medio en su posición', () => {
    const blocks = parseMarkdown('Antes\n\n![margen](adjunto://att_1?w=0.5)\n\nDespués');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'media', 'paragraph']);
    const media = blocks[1];
    expect(media.type === 'media' && media.attachmentId).toBe('att_1');
    expect(media.type === 'media' && media.widthScale).toBe(0.5);
  });

  test('insertar en el cursor crea bloque separado sin perder texto', () => {
    const mid = insertMediaTokenAt('Hola mundo', 4, 'att_1');
    expect(mid.text).toBe('Hola\n\n![margen](adjunto://att_1)\n\n mundo');
    const atEnd = insertMediaTokenAt('Hola', 4, 'att_1');
    expect(atEnd.text).toBe('Hola\n\n![margen](adjunto://att_1)');
    expect(atEnd.text.slice(atEnd.tokenStart, atEnd.tokenEnd)).toBe('![margen](adjunto://att_1)');
    const empty = insertMediaTokenAt('', 0, 'att_1');
    expect(empty.text).toBe('![margen](adjunto://att_1)');
    const start = insertMediaTokenAt('Texto', 0, 'att_1');
    expect(start.text).toBe('![margen](adjunto://att_1)\n\nTexto');
  });

  test('migrar adjuntos sin token, quitar token y cambiar ancho', () => {
    const attachments = [
      { id: 'att_1', createdAt: '2026-01-01T00:00:01.000Z' },
      { id: 'att_2', createdAt: '2026-01-01T00:00:02.000Z' },
    ];
    const body = 'Nota con imagen';
    const migrated = appendMissingAttachmentTokens(body, attachments);
    expect(migrated).toBe('Nota con imagen\n\n![margen](adjunto://att_1)\n\n![margen](adjunto://att_2)\n');
    expect(appendMissingAttachmentTokens(migrated, attachments)).toBe(migrated);
    expect([...referencedAttachmentIds(migrated)].sort()).toEqual(['att_1', 'att_2']);
    expect(findMediaRanges(migrated).length).toBe(2);

    const widened = updateMediaTokenWidth(migrated, 'att_2', 0.5);
    expect(widened).toContain('![margen](adjunto://att_2?w=0.5)');
    expect(widened).toContain('![margen](adjunto://att_1)');

    const removed = removeAttachmentToken(widened, 'att_1');
    // Only the removed token's own line is deleted; adjacent separators are preserved.
    expect(removed).toBe('Nota con imagen\n\n\n![margen](adjunto://att_2?w=0.5)\n');
    expect(removeAttachmentToken('Solo texto', 'att_x')).toBe('Solo texto');
  });

  test('exportar humaniza tokens y el paquete sigue siendo restaurable', () => {
    const ws: Workspace = { id: 'ws1', name: 'Personal', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
    const body = '# Sesión\n\nTexto inicial\n\n![margen](adjunto://att_img)\n\n![margen](adjunto://att_sk)\n\nCierre.';
    const note: Note = {
      id: 'note_a', workspaceId: 'ws1', bodyFormat: 'markdown', body, preview: '', revision: 2,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const placement: Placement = { noteId: 'note_a', workspaceId: 'ws1', x: 10, y: 20, width: 208, height: 104 };
    const attImg: Attachment = {
      id: 'att_img', workspaceId: 'ws1', noteId: 'note_a', kind: 'image', name: 'pizarra.png', mime: 'image/png',
      size: 4, sha256: '', localUri: 'workspaces/ws1/attachments/att_img.png', altText: '', createdAt: '2026-01-01T00:00:00.000Z',
    };
    const attSk: Attachment = {
      id: 'att_sk', workspaceId: 'ws1', noteId: 'note_a', kind: 'sketch', name: 'Boceto', mime: 'application/vnd.margen.sketch+json',
      size: 10, sha256: '', localUri: 'workspaces/ws1/sketches/att_sk.sketch.json', altText: '', createdAt: '2026-01-01T00:00:01.000Z',
    };
    const built = buildContextPack({
      workspace: ws, scope: 'workspace', edges: [],
      notes: [{
        note, placement,
        attachments: [
          { attachment: attImg, bytes: new Uint8Array([1, 2, 3, 4]) },
          { attachment: attSk, bytes: null, sketch: createEmptySketch() },
        ],
      }],
    });
    const exportedBody = new TextDecoder().decode(built.files['notas/note_a.md']);
    expect(exportedBody).toContain('![Imagen: pizarra.png](adjuntos/att_img.png)');
    expect(exportedBody).toContain('![Boceto: Boceto](sketches/att_sk.svg)');
    expect(exportedBody).not.toContain('adjunto://');
    expect(new TextDecoder().decode(built.files['contexto.md'])).toContain('![Imagen: pizarra.png](adjuntos/att_img.png)');
    const validation = validateContextPack(built.files);
    expect(validation.ok).toBe(true);
    if (validation.ok) {
      expect(validation.pack.attachments.length).toBe(2);
      expect(validation.pack.notes[0].body).toContain('![Imagen: pizarra.png]');
      expect(validation.pack.notes[0].sourceBody).toBe(body);
      expect(remapMediaReferences(validation.pack.notes[0].sourceBody!, new Map([['att_img','new_img'],['att_sk','new_sk']]))).toBe(body.replace('att_img','new_img').replace('att_sk','new_sk'));
    }
    // Humanizar sin adjunto conocido elimina el token huérfano
    expect(humanizeMediaTokens('A\n![margen](adjunto://fantasma)\nB', new Map())).toBe('A\n\nB');
  });
});

test('restore keeps inline media position, width and CRLF', () => {
  const source = 'A\r\n\r\n![margen](adjunto://old?w=0.75)\r\n\r\nB';
  expect(remapMediaReferences(source, new Map([['old','new']]))).toBe(source.replace('old','new'));
  expect(restoreLegacyMediaLinks('A\n![Imagen: photo](adjuntos/old.png)\nB', new Map([['![Imagen: photo](adjuntos/old.png)', mediaToken('new')]]))).toBe('A\n![margen](adjunto://new)\nB');
});

test('literal media examples in fenced code never become attachments', () => {
  const literal = '![margen](adjunto://example?w=0.75)';
  const body = '~~~md\r\n' + literal + '\r\n~~~\r\n\r\n' + literal;
  expect(findMediaRanges(body).length).toBe(1);
  expect(remapMediaReferences(body, new Map([['example','new']]))).toBe('~~~md\r\n' + literal + '\r\n~~~\r\n\r\n' + literal.replace('example','new'));
  expect(updateMediaTokenWidth(body,'example',0.5)).toBe('~~~md\r\n' + literal + '\r\n~~~\r\n\r\n' + literal.replace('0.75','0.5'));
});

test('preview and search agree about fenced media examples', () => {
  const literal = mediaToken('example');
  const source = '~~~~md\r\n'+literal+'\r\n~~~\r\n~~~~\r\n'+mediaToken('real');
  const blocks = parseMarkdown(source);
  expect(blocks).toEqual([{type:'code',text:literal+'\n~~~'},{type:'media',attachmentId:'real',widthScale:1}]);
  expect(stripMediaTokens(source)).toBe('~~~~md\r\n'+literal+'\r\n~~~\r\n~~~~\r\n');
});
test('media insertion preserves CRLF, code fences and surrogate pairs', () => {
  const code='~~~\r\ncode\r\n~~~\r\n';
  const inserted=insertMediaTokenAt(code+'Tail',6,'real');
  expect(inserted.text.startsWith(code)).toBe(true);
  expect(findMediaRanges(inserted.text).map(x=>x.attachmentId)).toEqual(['real']);
  expect(inserted.text).not.toMatch(/(?<!\r)\n/);
  const open='~~~\ncode';
  const migrated=appendMissingAttachmentTokens(open,[{id:'real',createdAt:''}]);
  expect(migrated.endsWith(open)).toBe(true);
  expect(appendMissingAttachmentTokens(migrated,[{id:'real',createdAt:''}])).toBe(migrated);
  expect(insertMediaTokenAt('A😀B',2,'real').text.startsWith('A😀')).toBe(true);
});
