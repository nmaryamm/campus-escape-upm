import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLLECTIBLE_DEFS } from '../shared/gameData.js';
import { checkPuzzle, createClues } from '../server/services/puzzleService.js';
import { answersFor, finishData, registerPlayer, saveState, solve, startRun, startTestApp } from './helpers.js';

const ALL_ITEMS = COLLECTIBLE_DEFS.map((c) => c.id);

test('puzzles: right, wrong and unknown answers', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player);
  await solve(player, runId, 'lab_pc', 'fuse_box', 'server_keypad');

  const wrong = [
    ['lab_pc', 'UPM1998'],
    ['lab_pc', []],
    ['fuse_box', []],
    ['fuse_box', Array(4).fill({ wire: 'LIVE-A', socket: 'LIVE-A' })],
    ['server_keypad', '00000000'],
  ];
  for (const [id, answer] of wrong) {
    assert.equal((await player.post(`/puzzles/${id}/attempts`, { runId, answer })).body.correct, false);
  }
  assert.equal((await player.post('/puzzles/nope/attempts', { runId, answer: 'x' })).status, 400);
  assert.equal((await app.one('SELECT COUNT(*)::int AS n FROM puzzle_attempts')).n, 8);
});

test('every seed gives puzzles that can be solved, and they differ between games', () => {
  const ids = ['AUX-B', 'EXIT-D', 'HALL-C', 'LIVE-A'];
  const seen = { password: new Set(), keypad: new Set(), wiring: new Set() };
  for (let seed = 0; seed < 500; seed++) {
    const clues = createClues(seed);
    assert.deepEqual(createClues(seed), clues); // a saved game keeps its puzzles
    assert.match(clues.labCode + clues.lockNumber, /^[A-Z]{3}\d{4}$/);
    assert.ok(clues.racks.every((n) => n >= 1 && n <= 15));
    assert.deepEqual([...clues.wires].sort(), ids);
    assert.deepEqual([...clues.terminals].sort(), ids);
    assert.notDeepEqual(clues.wires, clues.terminals);
    const answers = answersFor(clues);
    for (const [id, answer] of Object.entries(answers)) assert.equal(checkPuzzle(id, answer, seed).correct, true);
    seen.password.add(answers.lab_pc);
    seen.keypad.add(answers.server_keypad);
    seen.wiring.add(`${clues.wires}|${clues.terminals}`);
  }
  assert.ok(seen.password.size > 490);
  assert.ok(seen.keypad.size > 150); // 225 are possible
  assert.ok(seen.wiring.size > 250); // 552 are possible
});

test('a new run gets new puzzles, and the old answers stop working', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const first = await startRun(app, player);
  const second = await startRun(app, player);
  assert.notEqual(player.puzzles[first].seed, player.puzzles[second].seed);

  await player.put(`/runs/${second}/save`, saveState());
  const { save } = (await player.get('/save')).body;
  assert.deepEqual(save.puzzles, player.puzzles[second]); // the same puzzles when continuing

  // The seed stored with the run counts, not one the browser sends.
  const other = { seed: 7, ...createClues(7) };
  const cheat = await player.post('/puzzles/lab_pc/attempts', {
    runId: second, seed: other.seed, answer: answersFor(other).lab_pc,
  });
  assert.equal(cheat.body.correct, false);
});

test('guests can play puzzles but cannot save anything', async (t) => {
  const app = await startTestApp(t);
  const guest = app.client();
  const { seed, ...clues } = (await guest.post('/puzzles')).body.puzzles;
  for (const [id, answer] of Object.entries(answersFor(clues))) {
    assert.equal((await guest.post(`/puzzles/${id}/attempts`, { seed, answer })).body.correct, true);
  }
  assert.equal((await guest.post('/puzzles/lab_pc/attempts', { answer: 'UPM1998' })).status, 400); // no game
  assert.equal((await guest.post('/puzzles/lab_pc/attempts', { seed: -1, answer: 'UPM1998' })).status, 400);
  assert.equal((await app.one('SELECT COUNT(*)::int AS n FROM puzzle_attempts')).n, 0);
  assert.equal((await guest.post('/puzzles/lab_pc/attempts', { answer: 'UPM1998', runId: 1 })).status, 401);
  assert.equal((await guest.post('/runs')).status, 401);
  assert.equal((await guest.get('/save')).status, 401);
});

test('keypad guessing is rate limited', async (t) => {
  const app = await startTestApp(t, { limits: { puzzleAttempts: 2 } });
  const guest = app.client();
  const guess = () => guest.post('/puzzles/server_keypad/attempts', { seed: 1, answer: '00000000' });
  await guess();
  await guess();
  assert.equal((await guess()).status, 429);
});

test('saved game: create, read, update and delete', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player);
  assert.equal((await player.get('/save')).body.save, null);

  await solve(player, runId, 'lab_pc');
  assert.equal((await player.put(`/runs/${runId}/save`, saveState())).status, 204);
  const { save } = (await player.get('/save')).body;
  assert.equal(save.runId, runId);
  assert.deepEqual(save.solvedPuzzles, ['lab_pc']);
  assert.deepEqual(save.state, saveState());

  const later = saveState({ minutesElapsed: 90, collectibles: ['col_floppy_disk'] });
  assert.equal((await player.put(`/runs/${runId}/save`, later)).status, 204);
  assert.deepEqual((await player.get('/save')).body.save.state, later);

  assert.equal((await player.del('/save')).status, 204);
  assert.equal((await player.get('/save')).body.save, null);
  assert.equal((await player.put(`/runs/${runId}/save`, later)).status, 404);
});

test('a save keeps the floor, the used chargers and a battery charged above the start', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'nadia');
  const runId = await startRun(app, player, 100);
  await solve(player, runId, 'lab_pc');
  const upstairs = saveState({ position: [60, 4.6, -40], battery: 15, usedChargerIds: ['lib_gf', 'cafe_wall'] });

  assert.equal((await player.put(`/runs/${runId}/save`, upstairs)).status, 204);
  assert.deepEqual((await player.get('/save')).body.save.state, upstairs);
  for (const bad of [{ battery: 15.1 }, { position: [60, 50, -40] }, { position: [60, -1, -40] }]) {
    assert.equal((await player.put(`/runs/${runId}/save`, saveState(bad))).status, 400);
  }
});

test('impossible or malformed saves are rejected', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player, 100);
  const save = (changes) => player.put(`/runs/${runId}/save`, saveState(changes));

  assert.equal((await save({ minutesElapsed: 200 })).status, 422); // more time than has passed
  assert.equal((await save({ hasKeycard: true })).status, 422); // keypad not solved
  assert.equal((await save({ collectibles: ['col_floppy_disk'] })).status, 422); // still locked in
  assert.equal((await save({ battery: 999 })).status, 400);
  assert.equal((await save({ triggeredSmsIds: ['<img src=x>'] })).status, 400);

  await save({ minutesElapsed: 60, isAdmin: true });
  assert.equal('isAdmin' in (await player.get('/save')).body.save.state, false);
  assert.equal((await save({ minutesElapsed: 10 })).status, 422); // clock going backwards
});

test("a player cannot touch another player's run", async (t) => {
  const app = await startTestApp(t);
  const [owner, other] = [await registerPlayer(app, 'owner'), await registerPlayer(app, 'other')];
  const runId = await startRun(app, owner);
  assert.equal((await other.put(`/runs/${runId}/save`, saveState())).status, 404);
  assert.equal((await other.post(`/runs/${runId}/finish`, finishData({ exit: 'lockdown' }))).status, 404);
  assert.equal((await other.post('/puzzles/lab_pc/attempts', { runId, answer: 'UPM1998' })).status, 404);
});

test('finishing a run stores the result and unlocks achievements once', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player);
  await solve(player, runId, 'lab_pc', 'server_keypad');
  await player.put(`/runs/${runId}/save`, saveState());

  const done = await player.post(`/runs/${runId}/finish`, finishData({ collectibles: ['col_floppy_disk'] }));
  assert.equal(done.status, 200);
  assert.deepEqual(done.body.newAchievements, ['night_owl', 'speedrunner', 'battery_saver']);
  assert.deepEqual(done.body.unlockedEndings, ['morning_light']);
  assert.equal((await player.get('/save')).body.save, null);
  assert.equal((await player.post(`/runs/${runId}/finish`, finishData())).status, 404); // only once

  const second = await startRun(app, player);
  await solve(player, second, 'lab_pc');
  const again = await player.post(`/runs/${second}/finish`, finishData({ exit: 'back_fence' }));
  assert.deepEqual(again.body.newAchievements, []);
  assert.deepEqual((await player.get('/progress')).body.unlockedEndings.sort(), ['morning_light', 'who_was_that']);
});

test('all four endings unlock Ending Hunter and record the final choice', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  let last;
  const endings = { lockdown: 'locked_in', back_fence: 'who_was_that', main_gate: 'morning_light', clock_tower: 'the_lost_batch' };
  for (const [exit, endingId] of Object.entries(endings)) {
    const runId = await startRun(app, player);
    await solve(player, runId, 'lab_pc', 'server_keypad');
    const secret = exit === 'clock_tower';
    last = await player.post(`/runs/${runId}/finish`, finishData({
      exit, collectibles: secret ? ALL_ITEMS : [], finalChoice: secret ? 'purge' : null,
    }));
    assert.equal(last.status, 200);
    assert.equal(last.body.endingId, endingId);
  }
  assert.deepEqual(last.body.newAchievements, ['collector', 'ending_hunter']);
  assert.equal((await app.one('SELECT choice_id FROM story_choices')).choice_id, 'purge');
});

test('made-up results are rejected', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'cheater');
  const runId = await startRun(app, player, 100);
  const finish = (changes) => player.post(`/runs/${runId}/finish`, finishData({ escapeMinutes: 50, ...changes }));

  assert.equal((await finish()).status, 422); // no puzzles solved
  await solve(player, runId, 'lab_pc', 'server_keypad');
  assert.equal((await finish({ exit: 'clock_tower' })).status, 422); // items missing
  assert.equal((await finish({ escapeMinutes: 300 })).status, 422);
  assert.equal((await finish({ escapeMinutes: -5 })).status, 400);
  assert.equal((await finish({ exit: 'free_win' })).status, 400);
  await player.put(`/runs/${runId}/save`, saveState({ minutesElapsed: 60 }));
  assert.equal((await finish({ escapeMinutes: 5 })).status, 422); // earlier than the last save
  assert.deepEqual((await player.get('/leaderboard')).body.entries, []);
});

test("leaderboard shows each player's best escape, fastest first", async (t) => {
  const app = await startTestApp(t);
  const finishRun = async (player, changes) => {
    const runId = await startRun(app, player);
    await solve(player, runId, 'lab_pc', 'server_keypad');
    assert.equal((await player.post(`/runs/${runId}/finish`, finishData(changes))).status, 200);
  };
  const [a, b, c] = [await registerPlayer(app, 'aiman'), await registerPlayer(app, 'nurul'), await registerPlayer(app, 'daniel')];
  await finishRun(a, { escapeMinutes: 200 });
  await finishRun(a, { escapeMinutes: 120 });
  await finishRun(b, { escapeMinutes: 90 });
  await finishRun(c, { exit: 'lockdown', escapeMinutes: 10 }); // not an escape

  const { entries } = (await app.client().get('/leaderboard')).body;
  assert.deepEqual(entries.map((e) => [e.playerName, e.escapeMinutes]), [['nurul', 90], ['aiman', 120]]);
  assert.equal('email' in entries[0], false);
});

test('the database itself enforces its rules', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player);
  const refused = async (query, ...params) => {
    const err = await app.sql(query, ...params).then(() => null, (e) => e);
    assert.ok(err, `PostgreSQL accepted: ${query}`);
    return err.code;
  };
  // CHECK: the battery can never go above 15
  assert.equal(await refused('UPDATE runs SET battery_left = 16 WHERE id = $1', runId), '23514');
  // Partial UNIQUE index: only one unfinished run per player
  assert.equal(await refused("INSERT INTO runs (user_id, started_at) VALUES ($1, 0)", player.user.id), '23505');
  // citext UNIQUE: the same name with other capitals is still taken
  assert.equal(await refused("INSERT INTO users (username, email, password_hash, created_at) VALUES ('AIMAN', 'x@example.test', 'x', 0)"), '23505');
  // FOREIGN KEY: a run must belong to a real player
  assert.equal(await refused('INSERT INTO runs (user_id, started_at) VALUES (999, 0)'), '23503');
  // Row Level Security is on for all 12 tables, so Supabase's web API cannot read them
  const rls = await app.one("SELECT COUNT(*)::int AS n FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relrowsecurity");
  assert.equal(rls.n, 12);
});

test('an ending with a battery charged above the start is recorded', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'nadia');
  const runId = await startRun(app, player, 200);
  await solve(player, runId, 'lab_pc', 'fuse_box', 'server_keypad');
  const res = await player.post(`/runs/${runId}/finish`, finishData({ batteryLeft: 15 }));
  assert.equal(res.status, 200);
  assert.equal((await app.one('SELECT battery_left FROM runs WHERE id = $1', runId)).battery_left, 15);
});

test('starting a new run replaces the old one', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const first = await startRun(app, player);
  await player.put(`/runs/${first}/save`, saveState());
  await startRun(app, player);
  assert.equal((await player.get('/save')).body.save, null);
  assert.equal((await app.one('SELECT status FROM runs WHERE id = $1', first)).status, 'abandoned');
});
