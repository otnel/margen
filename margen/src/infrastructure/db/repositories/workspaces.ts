import { getDb, hasFtsTable, runWrite, withWriteTransaction } from '../database';
import { newId } from '@/domain/ids';
import type { CameraState, Workspace } from '@/domain/types';
import { nowIso, mapWorkspace, type WorkspaceRow } from './internal';

function cleanWorkspaceName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!clean) throw new Error('Escribe un nombre para el espacio.');
  return clean;
}

export async function listWorkspaces(): Promise<Workspace[]> {
  const rows = await getDb().getAllAsync<WorkspaceRow>('SELECT * FROM workspaces ORDER BY created_at ASC, name ASC');
  return rows.map(mapWorkspace);
}

export async function getWorkspace(id: string): Promise<Workspace | null> {
  const row = await getDb().getFirstAsync<WorkspaceRow>('SELECT * FROM workspaces WHERE id = ?', [id]);
  return row ? mapWorkspace(row) : null;
}

export async function createWorkspace(name: string): Promise<Workspace> {
  const clean = cleanWorkspaceName(name);
  const now = nowIso();
  const workspace: Workspace = { id: newId('ws'), name: clean, createdAt: now, updatedAt: now };
  await runWrite((db) => db.runAsync('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
    workspace.id,
    workspace.name,
    workspace.createdAt,
    workspace.updatedAt,
  ]));
  return workspace;
}

export async function ensureDefaultWorkspace(): Promise<Workspace> {
  return withWriteTransaction(async (txn) => {
    const existing = await txn.getFirstAsync<WorkspaceRow>(
      'SELECT * FROM workspaces ORDER BY created_at ASC, name ASC LIMIT 1',
    );
    if (existing) return mapWorkspace(existing);
    const now = nowIso();
    const workspace: Workspace = { id: newId('ws'), name: 'Personal', createdAt: now, updatedAt: now };
    await txn.runAsync('INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      workspace.id,
      workspace.name,
      workspace.createdAt,
      workspace.updatedAt,
    ]);
    return workspace;
  });
}

export async function renameWorkspace(id: string, name: string): Promise<void> {
  const clean = cleanWorkspaceName(name);
  const result = await runWrite((db) => db.runAsync('UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ?', [clean, nowIso(), id]));
  if (result.changes === 0) throw new Error('El espacio ya no existe.');
}

export async function deleteWorkspace(id: string): Promise<{ localUris: string[] }> {
  const uris: string[] = [];
  await withWriteTransaction(async (txn) => {
    const total = await txn.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM workspaces');
    if ((total?.count ?? 0) <= 1) throw new Error('Debe existir al menos un espacio.');
    const atts = await txn.getAllAsync<{ local_uri: string }>('SELECT local_uri FROM attachments WHERE workspace_id = ?', [id]);
    uris.push(...atts.map((a) => a.local_uri));
    const sketches = await txn.getAllAsync<{ source_uri: string; preview_uri: string | null }>(
      'SELECT s.source_uri, s.preview_uri FROM sketches s JOIN attachments a ON a.id = s.attachment_id WHERE a.workspace_id = ?',
      [id],
    );
    for (const s of sketches) {
      uris.push(s.source_uri);
      if (s.preview_uri) uris.push(s.preview_uri);
    }
    if (hasFtsTable()) {
      await txn.runAsync(
        'DELETE FROM notes_fts WHERE workspace_id = ? OR note_id IN (SELECT id FROM notes WHERE workspace_id = ?)',
        [id, id],
      );
      await txn.runAsync(
        'DELETE FROM notes_fts_map WHERE workspace_id = ? OR note_id IN (SELECT id FROM notes WHERE workspace_id = ?)',
        [id, id],
      );
    }
    await txn.runAsync(
      'DELETE FROM note_tags WHERE workspace_id = ? OR note_id IN (SELECT id FROM notes WHERE workspace_id = ?)',
      [id, id],
    );
    await txn.runAsync(
      'DELETE FROM geometry_elements WHERE sketch_id IN (SELECT a.id FROM attachments a WHERE a.workspace_id = ?)',
      [id],
    );
    await txn.runAsync(
      'DELETE FROM sketches WHERE attachment_id IN (SELECT id FROM attachments WHERE workspace_id = ?)',
      [id],
    );
    await txn.runAsync('DELETE FROM attachments WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM placements WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM suggestions WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM edges WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM notes WHERE workspace_id = ?', [id]);
    await txn.runAsync('DELETE FROM workspaces WHERE id = ?', [id]);
  });
  return { localUris: [...new Set(uris)] };
}

export async function getCamera(workspaceId: string): Promise<CameraState> {
  const row = await getDb().getFirstAsync<{ camera_x: number; camera_y: number; camera_z: number }>(
    'SELECT camera_x, camera_y, camera_z FROM workspaces WHERE id = ?',
    [workspaceId],
  );
  if (!row) return { x: 0, y: 0, z: 1 };
  const z = Number.isFinite(row.camera_z) && row.camera_z > 0 ? row.camera_z : 1;
  return {
    x: Number.isFinite(row.camera_x) ? row.camera_x : 0,
    y: Number.isFinite(row.camera_y) ? row.camera_y : 0,
    z,
  };
}

export async function saveCamera(workspaceId: string, camera: CameraState): Promise<void> {
  if (!Number.isFinite(camera.x) || !Number.isFinite(camera.y) || !Number.isFinite(camera.z) || camera.z <= 0) return;
  await runWrite((db) => db.runAsync('UPDATE workspaces SET camera_x = ?, camera_y = ?, camera_z = ? WHERE id = ?', [
    camera.x,
    camera.y,
    camera.z,
    workspaceId,
  ]));
}
