import { createApp } from '../server/app.js';
import { cloneDatabase, closeDatabase, openDatabase } from '../server/db/database.js';

const TEST_CONFIG = {
  sessionIdleMs: 30 * 60_000,
  sessionMaxMs: 8 * 3_600_000,
  bcryptRounds: 4, // fast hashing, for tests only
  limits: { failedLogins: 100, registrations: 100, puzzleAttempts: 100, requests: 1000 },
};

// One migrated in-memory PostgreSQL (PGlite) per test file. Each test gets its own empty copy,
// which is much faster than running the migrations again.
let template;

/** Starts the real app on a free port with an empty in-memory database. */
export async function startTestApp(t, overrides = {}) {
  const config = { ...TEST_CONFIG, ...overrides, limits: { ...TEST_CONFIG.limits, ...overrides.limits } };
  template ??= openDatabase();
  const orm = await cloneDatabase(await template);
  const server = createApp({ db: orm, config }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await closeDatabase(orm);
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  // Plain SQL, so tests can check rows directly: await app.one('SELECT ... WHERE id = $1', id)
  const sql = async (query, ...params) => (await orm.$client.query(query, params)).rows;
  return { orm, sql, one: async (query, ...params) => (await sql(query, ...params))[0], base, client: () => createClient(base) };
}

/** A tiny browser: it remembers the session cookie between requests. */
function createClient(base) {
  const client = {
    puzzles: {}, // { runId: the clues the server sent }
    cookie: null,
    setCookie: null,
    async request(method, path, body, headers = {}) {
      const res = await fetch(base + path, {
        method,
        headers: {
          'X-Requested-With': 'campus-escape',
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(client.cookie && { Cookie: client.cookie }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        client.setCookie = setCookie;
        client.cookie = setCookie.split(';')[0];
      }
      const text = await res.text();
      return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
    },
    get: (path) => client.request('GET', path),
    post: (path, body) => client.request('POST', path, body),
    put: (path, body) => client.request('PUT', path, body),
    patch: (path, body) => client.request('PATCH', path, body),
    del: (path) => client.request('DELETE', path),
  };
  return client;
}

export const PASSWORD = 'test-Password1';

export async function registerPlayer(app, username) {
  const client = app.client();
  const res = await client.post('/auth/register', {
    username,
    email: `${username}@example.test`,
    password: PASSWORD,
  });
  if (res.status !== 201) throw new Error(`Register failed: ${JSON.stringify(res.body)}`);
  client.user = res.body.user;
  return client;
}

/** Starts a run and pretends it began `seconds` ago, so tests need not wait. */
export async function startRun(app, player, seconds = 400) {
  const { body } = await player.post('/runs');
  await app.sql('UPDATE runs SET started_at = $1 WHERE id = $2', Date.now() - seconds * 1000, body.runId);
  player.puzzles[body.runId] = body.puzzles;
  return body.runId;
}

/** Works out the answers from the clues, as a player would. */
export const answersFor = ({ labCode, lockNumber, racks, wires }) => ({
  lab_pc: `${labCode.toLowerCase()} ${lockNumber}`,
  fuse_box: wires.map((id) => ({ wire: id, socket: id })),
  server_keypad: racks.map((n) => n.toString(2).padStart(4, '0')).join(''),
});

export async function solve(player, runId, ...puzzleIds) {
  const answers = answersFor(player.puzzles[runId]);
  for (const id of puzzleIds) {
    const res = await player.post(`/puzzles/${id}/attempts`, { runId, answer: answers[id] });
    if (!res.body.correct) throw new Error(`Could not solve ${id}: ${JSON.stringify(res.body)}`);
  }
}

export const saveState = (changes = {}) => ({
  minutesElapsed: 60,
  battery: 7.5,
  torchOn: true,
  powerBankCollected: false,
  hasKeycard: false,
  voiceEventTriggered: false,
  collectibles: [],
  position: [-42, 0, -45],
  checkpoint: [-42, 0, -45],
  triggeredSmsIds: [],
  triggeredZoneIds: [],
  triggeredPaIds: [],
  discoveredClues: [],
  usedChargerIds: [],
  ...changes,
});

export const finishData = (changes = {}) => ({
  exit: 'main_gate',
  escapeMinutes: 100,
  batteryLeft: 6,
  collectibles: [],
  ...changes,
});
