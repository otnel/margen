import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { nextAttachmentDocumentState, pendingAttachmentTokens } from '../../src/domain/documentHistory';
import { appendMissingAttachmentTokens, mediaToken, removeAttachmentToken } from '../../src/domain/mediaTokens';
import { SCHEMA_V1_SQL, SCHEMA_V2_SQL } from '../../src/infrastructure/db/schema';

test('removing an attached object persists detachment and undo restores visibility',()=>{
  expect(nextAttachmentDocumentState('active',false,true)).toBe('detached');
  expect(nextAttachmentDocumentState('detached',true,true)).toBe('active');
  expect(nextAttachmentDocumentState('detached',false,false)).toBe('detached');
});
test('undo before the insertion was saved cannot resurrect a pending attachment',()=>{
  expect(nextAttachmentDocumentState('pending',false,true)).toBe('detached');
  expect(nextAttachmentDocumentState('pending',false,false)).toBe('pending');
  const files=[{id:'new',createdAt:'',documentState:'pending' as const},{id:'removed',createdAt:'',documentState:'detached' as const}];
  expect(appendMissingAttachmentTokens('A',pendingAttachmentTokens(files,new Set(['new'])))).toBe('A');
});
test('media removal preserves all unrelated source bytes including fenced examples',()=>{
  const token=mediaToken('photo',0.75), before='A\r\n\r\n~~~\r\n'+token+'\r\n~~~\r\n\r\n';
  expect(removeAttachmentToken(before+token+'\r\n\r\nB','photo')).toBe(before+'\r\nB');
});
test('schema V2 preserves legacy attachments, supports retention and cascades on note deletion',()=>{
  const db=new Database(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON;');
    db.exec(SCHEMA_V1_SQL);
    db.exec("INSERT INTO workspaces(id,name,created_at,updated_at) VALUES ('w','W','',''); INSERT INTO notes(id,workspace_id,created_at,updated_at) VALUES ('n','w','',''); INSERT INTO attachments(id,workspace_id,note_id,kind,name,mime,local_uri,created_at) VALUES ('a','w','n','image','A','image/png','a.png','');");
    db.exec(SCHEMA_V2_SQL);
    expect(db.query('SELECT document_state FROM attachments').get()).toEqual({document_state:'pending'});
    db.exec("UPDATE attachments SET document_state='detached'");
    expect(db.query("SELECT COUNT(*) AS count FROM attachments WHERE document_state <> 'detached'").get()).toEqual({count:0});
    expect(db.query('SELECT local_uri FROM attachments').get()).toEqual({local_uri:'a.png'});
    db.exec("DELETE FROM notes WHERE id='n'");
    expect(db.query('SELECT COUNT(*) AS count FROM attachments').get()).toEqual({count:0});
  } finally { db.close(); }
});
