import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describePuzzles } from '../server/services/puzzleService.js';
import { COLLECTIBLE_DEFS } from '../shared/gameData.js';
import { STORY_SCENES, decideEnding } from '../shared/storyRules.js';
import { DIALOGUES, getAftermath, getExitWarning, isSceneAvailable } from '../src/game/dialogues.js';
import { NPC_DIALOGUES, TOTAL_STORY_CLUES, WORLD_NOTICES } from '../src/game/story.js';
import { answersFor, finishData, registerPlayer, saveState, solve, startRun, startTestApp } from './helpers.js';

const choose = (player, runId, sceneId, choiceId) =>
  player.post(`/runs/${runId}/choices`, { sceneId, choiceId });

test('choices decide the ending', () => {
  const cases = [
    // exit, choices, minutes, ending
    ['main_gate', {}, 100, 'morning_light'],
    ['main_gate', { daniel_terminal: 'refuse' }, 100, 'morning_light'],
    ['main_gate', { daniel_terminal: 'promise' }, 100, 'who_was_that'],
    ['back_fence', {}, 200, 'who_was_that'],
    ['back_fence', { aina_call: 'meet_fence' }, 179.9, 'who_was_that'],
    ['back_fence', { aina_call: 'meet_fence' }, 180, 'morning_light'],
    ['back_fence', { aina_call: 'meet_fence', daniel_terminal: 'promise' }, 200, 'who_was_that'],
    ['back_fence', { daniel_terminal: 'forgive' }, 100, 'morning_light'],
    ['clock_tower', { daniel_terminal: 'promise' }, 100, 'the_lost_batch'],
    ['lockdown', { daniel_terminal: 'forgive' }, 360, 'locked_in'],
  ];
  for (const [exit, choices, minutes, ending] of cases) {
    assert.equal(decideEnding(exit, choices, minutes), ending, `${exit} ${JSON.stringify(choices)} ${minutes}`);
  }
});

test('every conversation can be finished with every choice', () => {
  assert.deepEqual(Object.keys(DIALOGUES), Object.keys(STORY_SCENES));
  for (const [sceneId, choiceIds] of Object.entries(STORY_SCENES)) {
    const { nodes } = DIALOGUES[sceneId];
    const reached = new Set();
    const found = new Set();
    const visit = (id) => {
      if (reached.has(id)) return;
      reached.add(id);
      assert.ok(nodes[id], `${sceneId} has no node "${id}"`);
      for (const option of nodes[id].options ?? []) {
        if (option.choice) found.add(option.choice);
        visit(option.choice ?? option.next);
      }
    };
    visit('start');
    assert.deepEqual([...found].sort(), [...choiceIds].sort());
    assert.deepEqual([...reached].sort(), Object.keys(nodes).sort(), `${sceneId} has unreachable text`);
    for (const id of choiceIds) assert.ok(nodes[id].effect && !nodes[id].options);
  }
});

test('conversations open only at the right moment', () => {
  const state = {
    mode: 'story', choices: {}, minutesElapsed: 10, labDoorUnlocked: true, serverDoorUnlocked: false, hasKeycard: false,
  };
  assert.equal(isSceneAvailable('aina_call', state), true);
  assert.equal(isSceneAvailable('aina_call', { ...state, labDoorUnlocked: false }), false);
  assert.equal(isSceneAvailable('aina_call', { ...state, minutesElapsed: 150 }), false);
  assert.equal(isSceneAvailable('aina_call', { ...state, choices: { aina_call: 'alone' } }), false);
  assert.equal(isSceneAvailable('pak_mat', { ...state, mode: 'freeroam' }), false);
  assert.equal(isSceneAvailable('daniel_terminal', state), false);
  assert.equal(isSceneAvailable('daniel_terminal', { ...state, serverDoorUnlocked: true, hasKeycard: true }), true);
});

test('the player is warned before breaking a promise or leaving without Aina', () => {
  assert.match(getExitWarning('main_gate', { daniel_terminal: 'promise' }, 100), /promised Daniel/);
  assert.match(getExitWarning('back_fence', { aina_call: 'meet_fence' }, 100), /3:00 AM/);
  assert.equal(getExitWarning('back_fence', { aina_call: 'meet_fence' }, 200), null);
  assert.equal(getExitWarning('main_gate', { aina_call: 'meet_fence' }, 100), null);
});

test('the ending screen has a line for every combination of choices', () => {
  const withNone = (ids) => [undefined, ...ids];
  for (const aina_call of withNone(STORY_SCENES.aina_call)) {
    for (const pak_mat of withNone(STORY_SCENES.pak_mat)) {
      for (const daniel_terminal of withNone(STORY_SCENES.daniel_terminal)) {
        for (const exit of ['main_gate', 'back_fence', 'clock_tower', 'lockdown']) {
          const choices = { aina_call, pak_mat, daniel_terminal };
          const lines = getAftermath({
            choices, exit, minutesElapsed: 200, activeEnding: decideEnding(exit, choices, 200),
            endingVariant: exit === 'clock_tower' ? 'submit' : null,
          });
          assert.ok(lines.length === 3 && lines.every((line) => line.text));
        }
      }
    }
  }
});

test('the server records each choice once and returns it with the saved game', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const runId = await startRun(app, player);
  await solve(player, runId, 'lab_pc');

  assert.deepEqual((await choose(player, runId, 'aina_call', 'research')).body, { choiceId: 'research' });
  // A second answer does not replace the first one.
  assert.deepEqual((await choose(player, runId, 'aina_call', 'alone')).body, { choiceId: 'research' });

  await player.put(`/runs/${runId}/save`, saveState());
  assert.deepEqual((await player.get('/save')).body.save.choices, { aina_call: 'research' });
});

test('impossible choices are rejected', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');
  const other = await registerPlayer(app, 'other');
  const runId = await startRun(app, player);

  assert.equal((await choose(player, runId, 'aina_call', 'alone')).status, 422); // still locked in the lab
  await solve(player, runId, 'lab_pc');
  assert.equal((await choose(player, runId, 'daniel_terminal', 'promise')).status, 422); // keypad not solved
  await solve(player, runId, 'server_keypad');
  assert.equal((await choose(player, runId, 'daniel_terminal', 'forgive')).status, 422); // never asked Pak Mat
  assert.equal((await choose(player, runId, 'pak_mat', 'promise')).status, 400);
  assert.equal((await choose(player, runId, 'stranger', 'truth')).status, 400);
  assert.equal((await choose(other, runId, 'pak_mat', 'truth')).status, 404);
  assert.equal((await choose(app.client(), runId, 'pak_mat', 'truth')).status, 401);

  await choose(player, runId, 'pak_mat', 'ask_1998');
  assert.equal((await choose(player, runId, 'daniel_terminal', 'forgive')).status, 200);
});

test('the server decides the ending from its own record of the choices', async (t) => {
  const app = await startTestApp(t);
  const player = await registerPlayer(app, 'aiman');

  const first = await startRun(app, player);
  await solve(player, first, 'lab_pc', 'server_keypad');
  await choose(player, first, 'daniel_terminal', 'promise');
  // Claiming a different ending in the request changes nothing.
  const broken = await player.post(`/runs/${first}/finish`, finishData({ endingId: 'morning_light' }));
  assert.equal(broken.body.endingId, 'who_was_that');

  const second = await startRun(app, player);
  await solve(player, second, 'lab_pc');
  await choose(player, second, 'aina_call', 'meet_fence');
  const rescued = await player.post(`/runs/${second}/finish`, finishData({ exit: 'back_fence', escapeMinutes: 185 }));
  assert.equal(rescued.body.endingId, 'morning_light');
});

test("Dr. Faizal's keypad hint matches the puzzle of every game", () => {
  const hint = NPC_DIALOGUES.lecturer.topics.find((topic) => topic.id === 'lec_binary');
  for (let seed = 1; seed <= 50; seed++) {
    const puzzles = describePuzzles(seed);
    const code = answersFor(puzzles).server_keypad;
    assert.ok(hint.reply(puzzles).includes([...code].join('-')), `seed ${seed}`);
  }
});

test('the clue total counts everything the player can find', () => {
  const topics = Object.values(NPC_DIALOGUES).flatMap((npc) => npc.topics).filter((topic) => topic.clueId);
  assert.equal(TOTAL_STORY_CLUES, COLLECTIBLE_DEFS.length + Object.keys(WORLD_NOTICES).length + topics.length);
});
