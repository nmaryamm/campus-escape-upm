import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PASSWORD, registerPlayer, startTestApp } from './helpers.js';

test('register, log out and log in again', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  assert.equal((await player.get('/auth/me')).body.user.username, 'aiman');

  assert.equal((await player.post('/auth/logout')).status, 204);
  assert.equal((await player.get('/auth/me')).body.user, null);

  const login = await player.post('/auth/login', { email: 'AIMAN@example.test', password: PASSWORD });
  assert.equal(login.status, 200);
  assert.equal((await player.get('/auth/me')).body.user.username, 'aiman');
});

test('passwords are stored as bcrypt hashes and never returned', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const row = await app.one('SELECT password_hash FROM users');
  assert.match(row.password_hash, /^\$2[aby]\$/);
  assert.deepEqual(Object.keys(player.user).sort(), ['email', 'id', 'role', 'username']);
});

test('wrong password and unknown email give the same answer', async (t) => {
  const app = await startTestApp(t);
  await registerPlayer(app, 'aiman');
  const guest = app.client();
  const wrong = await guest.post('/auth/login', { email: 'aiman@example.test', password: 'nope-nope1' });
  const unknown = await guest.post('/auth/login', { email: 'nobody@example.test', password: 'nope-nope1' });
  assert.equal(wrong.status, 401);
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
});

test('bad registration details are rejected', async (t) => {
  const app = await startTestApp(t);
  await registerPlayer(app, 'aiman');
  const good = { username: 'nurul', email: 'nurul@example.test', password: PASSWORD };
  const cases = [
    [{ username: 'ab' }, 400],
    [{ username: '<script>' }, 400],
    [{ email: 'not-an-email' }, 400],
    [{ password: 'short1' }, 400],
    [{ password: 'onlyletters' }, 400],
    [{ password: `a1${'x'.repeat(80)}` }, 400],
    [{ username: { $ne: null } }, 400],
    [{ username: 'AIMAN' }, 409],
    [{ email: 'Aiman@Example.test' }, 409],
  ];
  for (const [change, status] of cases) {
    const res = await app.client().post('/auth/register', { ...good, ...change });
    assert.equal(res.status, status, JSON.stringify(change));
    assert.equal(typeof res.body.error, 'string');
  }
  assert.equal((await app.client().post('/auth/register')).status, 400);
});

test('a player cannot register themselves as admin', async (t) => {
  const app = await startTestApp(t);
  const res = await app.client().post('/auth/register', {
    username: 'sneaky', email: 'sneaky@example.test', password: PASSWORD, role: 'admin',
  });
  assert.equal(res.body.user.role, 'player');
});

test('SQL injection text is treated as plain text', async (t) => {
  const app = await startTestApp(t);
  await registerPlayer(app, 'aiman');
  const res = await app.client().post('/auth/login', {
    email: `x'or'1'='1'--@example.test`, password: `' OR '1'='1`,
  });
  assert.equal(res.status, 401);
  assert.equal((await app.one('SELECT COUNT(*)::int AS n FROM users')).n, 1);
});

test('session cookie is protected and only its hash is stored', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  assert.match(player.setCookie, /HttpOnly/);
  assert.match(player.setCookie, /SameSite=Strict/);
  const token = player.cookie.split('=')[1];
  assert.notEqual((await app.one('SELECT token_hash FROM sessions')).token_hash, token);
});

test('sessions end after inactivity and after the maximum age', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  await app.sql('UPDATE sessions SET last_seen_at = $1', Date.now() - 31 * 60_000);
  assert.equal((await player.get('/progress')).status, 401);
  assert.equal((await app.one('SELECT COUNT(*)::int AS n FROM sessions')).n, 0);

  await player.post('/auth/login', { email: 'aiman@example.test', password: PASSWORD });
  assert.equal((await player.get('/progress')).status, 200);
  await app.sql('UPDATE sessions SET created_at = $1', Date.now() - 9 * 3_600_000);
  assert.equal((await player.get('/progress')).status, 401);
});

test('a logged-out cookie cannot be reused', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const stolen = player.cookie;
  await player.post('/auth/logout');
  player.cookie = stolen;
  assert.equal((await player.get('/progress')).status, 401);
});

test('repeated failed logins are blocked', async (t) => {
  const app = await startTestApp(t, { limits: { failedLogins: 3 } });
  await registerPlayer(app, 'aiman');
  const guest = app.client();
  const attempt = (password) => guest.post('/auth/login', { email: 'aiman@example.test', password });
  for (let i = 0; i < 3; i++) assert.equal((await attempt('wrong-pass1')).status, 401);
  assert.equal((await attempt(PASSWORD)).status, 429);
});

test('requests without the game header are blocked (CSRF)', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const res = await player.request('POST', '/runs', undefined, { 'X-Requested-With': 'other-site' });
  assert.equal(res.status, 403);
});

test('security headers, bad JSON and unknown routes', async (t) => {
  const app = await startTestApp(t);
  const guest = app.client();
  const me = await guest.get('/auth/me');
  const csp = me.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.equal(me.headers.get('x-powered-by'), null);
  assert.equal((await guest.get('/nothing-here')).status, 404);

  const bad = await fetch(`${app.base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'campus-escape' },
    body: '{oops',
  });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'Request is not valid JSON.' });
});

test('behind a hosting proxy (TRUST_PROXY) the session cookie is HTTPS-only', async (t) => {
  const hosted = await startTestApp(t, { trustProxy: 1 });
  const player = hosted.client();
  await player.request('POST', '/auth/register', { username: 'aiman', email: 'aiman@example.test', password: PASSWORD }, { 'X-Forwarded-Proto': 'https' });
  assert.match(player.setCookie, /; Secure/);

  const local = await startTestApp(t); // without the setting, the header is ignored
  const other = local.client();
  await other.request('POST', '/auth/register', { username: 'siti', email: 'siti@example.test', password: PASSWORD }, { 'X-Forwarded-Proto': 'https' });
  assert.doesNotMatch(other.setCookie, /; Secure/);
});
