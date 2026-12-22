import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PASSWORD, finishData, registerPlayer, solve, startRun, startTestApp } from './helpers.js';

async function registerAdmin(app) {
  const admin = await registerPlayer(app, 'boss');
  app.db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(admin.user.id);
  return admin;
}

test('only admins can use the admin API', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  const player = await registerPlayer(app, 'aiman');
  assert.equal((await app.client().get('/admin/users')).status, 401);
  assert.equal((await player.get('/admin/users')).status, 403);
  assert.equal((await player.patch(`/admin/users/${player.user.id}`, { role: 'admin' })).status, 403);

  const { users } = (await admin.get('/admin/users')).body;
  assert.deepEqual(users.map((u) => u.username), ['boss', 'aiman']);
  assert.equal('password_hash' in users[0], false);
});

test('disabling a player logs them out and blocks login', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  const player = await registerPlayer(app, 'aiman');
  assert.equal((await admin.patch(`/admin/users/${player.user.id}`, { isActive: false })).status, 204);
  assert.equal((await player.get('/progress')).status, 401);
  const login = await player.post('/auth/login', { email: 'aiman@example.test', password: PASSWORD });
  assert.equal(login.status, 403);
});

test('admin updates are validated', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  assert.equal((await admin.patch(`/admin/users/${admin.user.id}`, { role: 'player' })).status, 400);
  assert.equal((await admin.patch('/admin/users/999', { role: 'admin' })).status, 404);
  assert.equal((await admin.patch('/admin/users/abc', { role: 'admin' })).status, 400);
  const player = await registerPlayer(app, 'aiman');
  assert.equal((await admin.patch(`/admin/users/${player.user.id}`, { role: 'king' })).status, 400);
  assert.equal((await admin.patch(`/admin/users/${player.user.id}`, {})).status, 400);
});

test('admin can remove a leaderboard score', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player);
  await solve(player, runId, 'lab_pc', 'server_keypad');
  await player.post(`/runs/${runId}/finish`, finishData());
  assert.equal((await admin.get('/leaderboard')).body.entries.length, 1);
  assert.equal((await admin.del(`/admin/runs/${runId}`)).status, 204);
  assert.equal((await admin.get('/leaderboard')).body.entries.length, 0);
  assert.equal((await admin.del(`/admin/runs/${runId}`)).status, 404);
});
