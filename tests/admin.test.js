import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PASSWORD, finishData, registerPlayer, saveState, solve, startRun, startTestApp } from './helpers.js';

async function registerAdmin(app) {
  const admin = await registerPlayer(app, 'boss');
  await app.sql(`UPDATE users SET role = 'admin' WHERE id = $1`, admin.user.id);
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

test('admin creates an account with a hashed password, and players cannot', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  const player = await registerPlayer(app, 'aiman');
  const details = { username: 'siti', email: 'siti@example.test', password: PASSWORD, role: 'admin' };

  assert.equal((await player.post('/admin/users', details)).status, 403);
  const res = await admin.post('/admin/users', details);
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'admin');
  assert.equal('password_hash' in res.body.user, false);

  const row = await app.one('SELECT password_hash FROM users WHERE username = $1', 'siti');
  assert.match(row.password_hash, /^\$2[aby]\$/); // a bcrypt hash, never the plain password
  const login = await app.client().post('/auth/login', { email: 'siti@example.test', password: PASSWORD });
  assert.equal(login.status, 200);

  // Same rules as registration
  assert.equal((await admin.post('/admin/users', { ...details, username: 'SITI' })).status, 409);
  assert.equal((await admin.post('/admin/users', { ...details, username: 'x' })).status, 400);
  assert.equal((await admin.post('/admin/users', { ...details, username: 'new1', password: 'short' })).status, 400);
  assert.equal((await admin.post('/admin/users', { ...details, username: 'new2', role: 'king' })).status, 400);
  const noRole = await admin.post('/admin/users', { username: 'new3', email: 'new3@example.test', password: PASSWORD });
  assert.equal(noRole.body.user.role, 'player');
});

test('admin edits a username and email', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  const player = await registerPlayer(app, 'aiman');
  await registerPlayer(app, 'siti');

  const path = `/admin/users/${player.user.id}`;
  assert.equal((await admin.patch(path, { username: 'aiman2', email: 'AIMAN2@example.test' })).status, 204);
  const { users } = (await admin.get('/admin/users')).body;
  const edited = users.find((u) => u.id === player.user.id);
  assert.equal(edited.username, 'aiman2');
  assert.equal(edited.email, 'aiman2@example.test');

  assert.equal((await admin.patch(path, { username: 'siti' })).status, 409);
  assert.equal((await admin.patch(path, { email: 'siti@example.test' })).status, 409);
  assert.equal((await admin.patch(path, { username: '<b>x</b>' })).status, 400);
  // An admin may rename themselves, but not change their own role.
  assert.equal((await admin.patch(`/admin/users/${admin.user.id}`, { username: 'boss2' })).status, 204);
  assert.equal((await admin.patch(`/admin/users/${admin.user.id}`, { username: 'boss3', role: 'player' })).status, 400);
});

test('deleting an account also deletes its runs, saves and badges', async (t) => {
  const app = await startTestApp(t);
  const admin = await registerAdmin(app);
  const player = await registerPlayer(app, 'aiman');
  const finished = await startRun(app, player);
  await solve(player, finished, 'lab_pc', 'server_keypad');
  await player.post(`/runs/${finished}/finish`, finishData());
  const active = await startRun(app, player);
  await player.put(`/runs/${active}/save`, saveState());

  const count = async (table) =>
    (await app.one(`SELECT COUNT(*)::int AS n FROM ${table} WHERE ${table === 'users' ? 'id' : 'user_id'} = $1`, player.user.id)).n;
  assert.ok((await count('runs')) > 0);
  assert.ok((await count('user_achievements')) > 0);

  assert.equal((await player.del(`/admin/users/${admin.user.id}`)).status, 403);
  assert.equal((await admin.del(`/admin/users/${admin.user.id}`)).status, 400);
  assert.equal((await admin.del(`/admin/users/${player.user.id}`)).status, 204);

  for (const table of ['users', 'runs', 'sessions', 'user_achievements']) assert.equal(await count(table), 0, table);
  for (const table of ['saved_games', 'puzzle_attempts', 'story_choices', 'run_collectibles']) {
    assert.equal((await app.one(`SELECT COUNT(*)::int AS n FROM ${table}`)).n, 0, table);
  }
  assert.equal((await player.get('/progress')).status, 401); // logged out
  assert.equal((await admin.get('/leaderboard')).body.entries.length, 0);
  assert.equal((await admin.del(`/admin/users/${player.user.id}`)).status, 404);
});
